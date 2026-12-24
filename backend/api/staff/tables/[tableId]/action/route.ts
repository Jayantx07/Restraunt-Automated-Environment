import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  deriveTableStateBeforePending,
  deriveTableStatus,
  transitionTableState,
  type OrderRoundStatus,
  type TableState,
} from "@/backend/domain/table-state";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { createPrintJobForRound } from "@/backend/lib/printing/kot-service";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";

const actionSchema = z.object({
  action: z.enum([
    "seat_confirm",
    "confirm_order",
    "cancel_pending",
    "mark_served",
    "mark_paid",
    "clear_table",
  ]),
  reason: z.string().trim().max(200).optional(),
  confirmUnservedPaid: z.boolean().optional(),
  closeAfterPaid: z.boolean().optional(),
});

const ACTION_TARGET_STATE: Record<
  Exclude<z.infer<typeof actionSchema>["action"], "cancel_pending">,
  TableState
> = {
  seat_confirm: "seated",
  confirm_order: "in_kitchen",
  mark_served: "served",
  mark_paid: "paid",
  clear_table: "empty",
};

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tableId: string }> },
) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;
  const { tableId } = await context.params;

  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid waiter action.", 400);
  }

  const { data: table } = await auth.supabase
    .from("dining_tables")
    .select("id, table_number, label")
    .eq("id", tableId)
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("active", true)
    .maybeSingle();

  if (!table) {
    return jsonError("Table not found.", 404);
  }

  const { data: session } = await auth.supabase
    .from("table_sessions")
    .select("id, state")
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("table_id", tableId)
    .is("closed_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const currentState: TableState = (session?.state as TableState) ?? "empty";
  const nowIso = new Date().toISOString();
  let activeSessionId = session?.id ?? null;

  if (parsed.data.action === "cancel_pending") {
    const reason = parsed.data.reason?.trim() ?? "";
    if (reason.length < 2) {
      return jsonError(
        "A cancellation reason is required to cancel a pending round.",
        400,
      );
    }
    if (!activeSessionId) {
      return jsonError("No active table session.", 409);
    }

    const { data: roundRows } = await auth.supabase
      .from("order_rounds")
      .select("id, round_no, status")
      .eq("restaurant_id", auth.session.restaurantId)
      .eq("session_id", activeSessionId);

    const allRounds = (roundRows ?? []) as Array<{
      id: string;
      round_no: number;
      status: OrderRoundStatus;
    }>;
    const pendingRounds = allRounds.filter((r) => r.status === "pending");
    if (pendingRounds.length === 0) {
      return jsonError("No pending order to cancel.", 409);
    }

    const remainingRounds = allRounds.filter((r) => r.status !== "pending");
    const restoredState = deriveTableStateBeforePending(remainingRounds);
    const transition = transitionTableState(
      currentState,
      restoredState,
      "waiter",
    );
    if (!transition.ok) {
      return jsonError(transition.reason, 409);
    }

    await auth.supabase
      .from("order_rounds")
      .update({
        status: "cancelled",
        cancelled_at: nowIso,
        cancel_reason: reason,
        cancelled_by: `waiter:${auth.session.name}`,
      })
      .eq("restaurant_id", auth.session.restaurantId)
      .eq("session_id", activeSessionId)
      .eq("status", "pending");

    await auth.supabase
      .from("table_sessions")
      .update({ state: transition.nextState })
      .eq("id", activeSessionId)
      .eq("restaurant_id", auth.session.restaurantId);

    await auth.supabase
      .from("staff_alerts")
      .update({ resolved_at: nowIso })
      .eq("restaurant_id", auth.session.restaurantId)
      .eq("session_id", activeSessionId)
      .eq("type", "order_pending")
      .is("resolved_at", null);

    await appendAuditLog(auth.supabase, {
      restaurantId: auth.session.restaurantId,
      sessionId: activeSessionId,
      actorType: "waiter",
      actorId: auth.session.staffId,
      action: "order_cancelled",
      details: {
        tableNumber: table.table_number,
        reason,
        roundNos: pendingRounds.map((r) => r.round_no),
        restoredState: transition.nextState,
      },
    });

    return NextResponse.json({ ok: true, state: transition.nextState });
  }

  let unservedRoundsAtPayment = false;
  if (parsed.data.action === "mark_paid" && activeSessionId) {
    const { data: roundRows } = await auth.supabase
      .from("order_rounds")
      .select("id, status")
      .eq("restaurant_id", auth.session.restaurantId)
      .eq("session_id", activeSessionId);
    const derived = deriveTableStatus(
      { state: currentState },
      (roundRows ?? []) as Array<{ status: OrderRoundStatus }>,
    );
    if (derived.hasUnservedRounds) {
      if (!parsed.data.confirmUnservedPaid) {
        return NextResponse.json(
          {
            error:
              "This table still has unserved rounds. Confirm explicitly to mark as paid.",
            requiresConfirmation: true,
          },
          { status: 409 },
        );
      }
      unservedRoundsAtPayment = true;
    }
  }

  const targetState = ACTION_TARGET_STATE[parsed.data.action];
  const transition = transitionTableState(currentState, targetState, "waiter");
  if (!transition.ok) {
    return jsonError(transition.reason, 409);
  }

  if (!activeSessionId && targetState === "seated") {
    const tablePin = String(Math.floor(1000 + Math.random() * 9000));
    const { data: created, error } = await auth.supabase
      .from("table_sessions")
      .insert({
        restaurant_id: auth.session.restaurantId,
        table_id: tableId,
        state: "seated",
        table_pin: tablePin,
        seated_by: auth.session.staffId,
        started_at: nowIso,
      })
      .select("id")
      .single();

    if (error || !created) {
      return jsonError(error?.message ?? "Could not seat table.", 500);
    }
    activeSessionId = created.id;
  } else if (activeSessionId) {
    const shouldCloseNow =
      targetState === "empty" ||
      (parsed.data.action === "mark_paid" && parsed.data.closeAfterPaid === true);
    // Preserve state='paid' when closing a paid session so Today's Sales continues to count it.
    const nextDbState =
      targetState === "empty" && currentState === "paid"
        ? "paid"
        : transition.nextState;

    await auth.supabase
      .from("table_sessions")
      .update({
        state: nextDbState,
        ...(targetState === "seated" ? { seated_by: auth.session.staffId } : {}),
        ...(shouldCloseNow ? { closed_at: nowIso } : {}),
      })
      .eq("id", activeSessionId)
      .eq("restaurant_id", auth.session.restaurantId);

    if (shouldCloseNow) {
      // Close any other dangling open sessions on this table so a fresh QR scan starts clean.
      await auth.supabase
        .from("table_sessions")
        .update({ closed_at: nowIso })
        .eq("restaurant_id", auth.session.restaurantId)
        .eq("table_id", tableId)
        .is("closed_at", null)
        .neq("id", activeSessionId);
    }
  }

  if (parsed.data.action === "confirm_order" && activeSessionId) {
    const { data: pendingRounds } = await auth.supabase
      .from("order_rounds")
      .select("id, round_no")
      .eq("restaurant_id", auth.session.restaurantId)
      .eq("session_id", activeSessionId)
      .eq("status", "pending");

    for (const round of pendingRounds ?? []) {
      await auth.supabase
        .from("order_rounds")
        .update({ status: "confirmed", confirmed_at: nowIso })
        .eq("id", round.id)
        .eq("restaurant_id", auth.session.restaurantId);

      await createPrintJobForRound(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        restaurantName: auth.session.restaurantName,
        sessionId: activeSessionId,
        roundId: round.id,
        tableNumber: table.table_number,
        tableLabel: table.label,
        roundNo: round.round_no,
        isReprint: false,
        waiterName: auth.session.name,
      });
    }
  }

  if (parsed.data.action === "mark_served" && activeSessionId) {
    await auth.supabase
      .from("order_rounds")
      .update({ status: "served", served_at: nowIso })
      .eq("restaurant_id", auth.session.restaurantId)
      .eq("session_id", activeSessionId)
      .eq("status", "confirmed");
  }

  // Resolve open alerts when relevant action is taken
  if (activeSessionId) {
    const shouldCloseTableAlerts =
      parsed.data.action === "mark_paid" || parsed.data.action === "clear_table";

    if (shouldCloseTableAlerts) {
      await auth.supabase
        .from("staff_alerts")
        .update({ resolved_at: nowIso })
        .eq("restaurant_id", auth.session.restaurantId)
        .eq("table_id", tableId)
        .in("type", ["scan", "order_pending", "ring", "bill_requested"])
        .is("resolved_at", null);
    } else {
      const resolveTypes =
        parsed.data.action === "seat_confirm"
          ? ["scan"]
          : parsed.data.action === "confirm_order"
            ? ["order_pending"]
            : [];

      if (resolveTypes.length > 0) {
        await auth.supabase
          .from("staff_alerts")
          .update({ resolved_at: nowIso })
          .eq("restaurant_id", auth.session.restaurantId)
          .eq("session_id", activeSessionId)
          .in("type", resolveTypes)
          .is("resolved_at", null);
      }
    }
  }

  await appendAuditLog(auth.supabase, {
    restaurantId: auth.session.restaurantId,
    sessionId: activeSessionId,
    actorType: "waiter",
    actorId: auth.session.staffId,
    action:
      parsed.data.action === "confirm_order"
        ? "order_confirmed"
        : parsed.data.action === "mark_served"
          ? "order_served"
          : parsed.data.action === "seat_confirm"
            ? "table_seated"
            : parsed.data.action,
    details: {
      tableNumber: table.table_number,
      fromState: currentState,
      toState: transition.nextState,
      ...(unservedRoundsAtPayment ? { unservedRoundsAtPayment: true } : {}),
      ...(parsed.data.action === "mark_paid" && parsed.data.closeAfterPaid
        ? { closedAfterPaid: true }
        : {}),
    },
  });

  const closedSession =
    targetState === "empty" ||
    (parsed.data.action === "mark_paid" && parsed.data.closeAfterPaid === true);

  return NextResponse.json({
    ok: true,
    state: closedSession ? "empty" : transition.nextState,
    closed: closedSession,
  });
}
