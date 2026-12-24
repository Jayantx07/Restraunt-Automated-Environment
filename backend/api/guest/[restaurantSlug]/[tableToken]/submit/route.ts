import { NextResponse, type NextRequest } from "next/server";
import { submitOrderSchema } from "@/backend/domain/schemas";
import { canGuestSubmitOrder, transitionTableState } from "@/backend/domain/table-state";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import {
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
  scheduleAuditLog,
} from "@/backend/lib/guest-session";
import { getClientIp, jsonError } from "@/backend/lib/http";
import { createPrintJobForRound } from "@/backend/lib/printing/kot-service";
import { checkRateLimit } from "@/backend/lib/rate-limit";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ restaurantSlug: string; tableToken: string }> },
) {
  const { restaurantSlug, tableToken } = await context.params;
  const ip = getClientIp(request);
  const rl = checkRateLimit(`submit:${tableToken}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many order submissions. Please wait." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonError("Supabase is not configured.", 503);
  }

  const ctx = await resolveTableBySlugAndToken(
    supabase,
    restaurantSlug,
    tableToken,
  );
  if (!ctx) {
    return jsonError("Table not found.", 404);
  }

  const session = await getOrCreateActiveSession(supabase, ctx, {
    createScanIfEmpty: false,
  });
  if (!session) {
    return jsonError("No active table session.", 409);
  }

  if (!canGuestSubmitOrder(session.state)) {
    return jsonError(
      session.state === "scanned"
        ? "A waiter will confirm your seat shortly."
        : "Cannot submit a new round in the current table state.",
      403,
    );
  }

  if (ctx.settings.require_table_pin) {
    const body = await request.json().catch(() => ({}));
    const parsed = submitOrderSchema.safeParse(body);
    if (!parsed.success || !parsed.data.tablePin) {
      return jsonError(
        "Enter the 4-digit table PIN shown by your waiter before sending your order.",
        403,
      );
    }

    const { data: sessPinRow } = await supabase
      .from("table_sessions")
      .select("table_pin")
      .eq("id", session.id)
      .eq("restaurant_id", ctx.restaurant.id)
      .maybeSingle();

    if (!sessPinRow?.table_pin || sessPinRow.table_pin !== parsed.data.tablePin) {
      return jsonError("Incorrect table PIN. Please check with your waiter.", 403);
    }
  }

  const isCafeMode = ctx.settings.service_mode === "cafe_direct";
  let nextState = session.state;

  if (isCafeMode) {
    if (session.state !== "in_kitchen") {
      const transition = transitionTableState(
        session.state,
        "in_kitchen",
        "guest",
        { serviceMode: "cafe_direct" },
      );
      if (!transition.ok) {
        return jsonError(transition.reason, 409);
      }
      nextState = transition.nextState;
    }
  } else {
    const transition = transitionTableState(
      session.state,
      "order_pending",
      "guest",
    );
    if (!transition.ok) {
      return jsonError(transition.reason, 409);
    }
    nextState = transition.nextState;
  }

  const { data: draftRound } = await supabase
    .from("order_rounds")
    .select("id, round_no")
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("session_id", session.id)
    .eq("status", "draft")
    .maybeSingle();

  if (!draftRound) {
    return jsonError("Your cart is empty.", 400);
  }

  const { data: draftItems } = await supabase
    .from("order_items")
    .select("id, name_snapshot, menu_items(available)")
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("round_id", draftRound.id);

  if (!draftItems || draftItems.length === 0) {
    return jsonError("Your cart is empty.", 400);
  }

  for (const item of draftItems) {
    const meta = Array.isArray(item.menu_items)
      ? item.menu_items[0]
      : item.menu_items;
    if (meta && meta.available === false) {
      return jsonError(
        `Sorry, "${item.name_snapshot}" just went out of stock. Please remove it from your cart before sending.`,
        409,
      );
    }
  }

  const nowIso = new Date().toISOString();

  if (isCafeMode) {
    // Direct-to-kitchen: confirm round immediately & update session straight to in_kitchen
    await Promise.all([
      supabase
        .from("order_rounds")
        .update({ status: "confirmed", confirmed_at: nowIso })
        .eq("id", draftRound.id)
        .eq("restaurant_id", ctx.restaurant.id),
      session.state !== nextState
        ? supabase
            .from("table_sessions")
            .update({ state: nextState })
            .eq("id", session.id)
            .eq("restaurant_id", ctx.restaurant.id)
        : Promise.resolve(),
      ctx.settings.kitchen_mode === "thermal_printer"
        ? createPrintJobForRound(supabase, {
            restaurantId: ctx.restaurant.id,
            restaurantName: ctx.restaurant.name,
            sessionId: session.id,
            roundId: draftRound.id,
            tableNumber: ctx.table.table_number,
            tableLabel: ctx.table.label,
            roundNo: draftRound.round_no,
            isReprint: false,
            waiterName: "Self-Order (Cafe)",
          })
        : Promise.resolve(null),
    ]);

    scheduleAuditLog(supabase, {
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      actorType: "guest",
      action: "order_submitted_direct_to_kitchen",
      details: {
        roundId: draftRound.id,
        roundNo: draftRound.round_no,
        tableNumber: ctx.table.table_number,
      },
    });
    scheduleBackgroundTask(() =>
      broadcastRealtimeSync({
        restaurantId: ctx.restaurant.id,
        sessionId: session.id,
        scope: "kitchen",
      }),
    );

    return NextResponse.json({
      ok: true,
      state: nextState,
      autoConfirmed: true,
    });
  }

  await Promise.all([
    supabase
      .from("order_rounds")
      .update({ status: "pending" })
      .eq("id", draftRound.id)
      .eq("restaurant_id", ctx.restaurant.id),
    supabase
      .from("table_sessions")
      .update({ state: nextState })
      .eq("id", session.id)
      .eq("restaurant_id", ctx.restaurant.id),
    supabase.from("staff_alerts").insert({
      restaurant_id: ctx.restaurant.id,
      table_id: ctx.table.id,
      session_id: session.id,
      type: "order_pending",
    }),
  ]);

  scheduleAuditLog(supabase, {
    restaurantId: ctx.restaurant.id,
    sessionId: session.id,
    actorType: "guest",
    action: "order_submitted",
    details: { roundId: draftRound.id, roundNo: draftRound.round_no },
  });
  scheduleBackgroundTask(() =>
    broadcastRealtimeSync({
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      scope: "tables",
    }),
  );

  return NextResponse.json({ ok: true, state: nextState });
}
