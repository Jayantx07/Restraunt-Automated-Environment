import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { transitionTableState, type TableState } from "@/backend/domain/table-state";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { createPrintJobForRound } from "@/backend/lib/printing/kot-service";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { isMissingColumnError } from "@/backend/lib/schema-compat";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";

const waiterOrderSchema = z.object({
  source: z.enum(["waiter_direct_order", "quick_refill"]).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        qty: z.number().int().min(1).max(20),
        variant: z.string().trim().min(1).max(40).nullable().optional(),
        notes: z.string().trim().max(200).nullable().optional(),
      }),
    )
    .min(1)
    .max(30),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tableId: string }> },
) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;
  const { tableId } = await context.params;

  const body = await request.json().catch(() => null);
  const parsed = waiterOrderSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid waiter order payload.",
      400,
    );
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

  const { data: existingSession } = await auth.supabase
    .from("table_sessions")
    .select("id, state")
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("table_id", tableId)
    .is("closed_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const currentState: TableState =
    (existingSession?.state as TableState) ?? "empty";

  if (currentState === "paid" || currentState === "bill_requested") {
    return jsonError(
      "Cannot add a new round after the bill has been requested or paid.",
      409,
    );
  }

  const nowIso = new Date().toISOString();
  let sessionId = existingSession?.id ?? null;

  // Validate transition to in_kitchen via the state machine
  if (currentState === "empty" || currentState === "scanned") {
    const seatCheck = transitionTableState(currentState, "seated", "waiter");
    if (!seatCheck.ok) return jsonError(seatCheck.reason, 409);
    const kitchenCheck = transitionTableState("seated", "in_kitchen", "waiter");
    if (!kitchenCheck.ok) return jsonError(kitchenCheck.reason, 409);

    if (!sessionId) {
      const tablePin = String(Math.floor(1000 + Math.random() * 9000));
      const { data: created, error } = await auth.supabase
        .from("table_sessions")
        .insert({
          restaurant_id: auth.session.restaurantId,
          table_id: tableId,
          state: "in_kitchen",
          table_pin: tablePin,
          seated_by: auth.session.staffId,
          started_at: nowIso,
        })
        .select("id")
        .single();

      if (error || !created) {
        return jsonError(error?.message ?? "Could not start table session.", 500);
      }
      sessionId = created.id;
    } else {
      await auth.supabase
        .from("table_sessions")
        .update({ state: "in_kitchen", seated_by: auth.session.staffId })
        .eq("id", sessionId)
        .eq("restaurant_id", auth.session.restaurantId);
    }
  } else if (currentState === "in_kitchen") {
    const step1 = transitionTableState("in_kitchen", "order_pending", "waiter");
    const step2 = transitionTableState("order_pending", "in_kitchen", "waiter");
    if (!step1.ok || !step2.ok) {
      return jsonError("Cannot add round while in kitchen.", 409);
    }
  } else {
    const kitchenCheck = transitionTableState(
      currentState,
      "in_kitchen",
      "waiter",
    );
    if (!kitchenCheck.ok) return jsonError(kitchenCheck.reason, 409);
    await auth.supabase
      .from("table_sessions")
      .update({ state: "in_kitchen" })
      .eq("id", sessionId!)
      .eq("restaurant_id", auth.session.restaurantId);
  }

  // Fetch menu items to verify availability and snapshot prices
  const menuItemIds = [...new Set(parsed.data.items.map((i) => i.menuItemId))];
  const { data: initialMenuRows, error: menuErr } = await auth.supabase
    .from("menu_items")
    .select("id, name_en, price_paise, prep_time_minutes, available, variants")
    .eq("restaurant_id", auth.session.restaurantId)
    .in("id", menuItemIds);

  let menuRows = initialMenuRows;
  if (menuErr && isMissingColumnError(menuErr)) {
    const fb = await auth.supabase
      .from("menu_items")
      .select("id, name_en, price_paise, available, variants")
      .eq("restaurant_id", auth.session.restaurantId)
      .in("id", menuItemIds);
    menuRows = fb.data as typeof menuRows;
  }

  const menuById = new Map(
    (menuRows ?? []).map((m) => [String(m.id), m]),
  );

  for (const reqItem of parsed.data.items) {
    const m = menuById.get(reqItem.menuItemId);
    if (!m || m.available === false) {
      return jsonError("Selected dish is unavailable.", 409);
    }
  }

  const { data: maxRoundRow } = await auth.supabase
    .from("order_rounds")
    .select("round_no")
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("session_id", sessionId!)
    .order("round_no", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextRoundNo = Number(maxRoundRow?.round_no ?? 0) + 1;

  const { data: newRound, error: roundErr } = await auth.supabase
    .from("order_rounds")
    .insert({
      restaurant_id: auth.session.restaurantId,
      session_id: sessionId!,
      round_no: nextRoundNo,
      status: "confirmed",
      confirmed_at: nowIso,
    })
    .select("id")
    .single();

  if (roundErr || !newRound) {
    return jsonError(roundErr?.message ?? "Could not create round.", 500);
  }

  const orderItemsToInsert = parsed.data.items.map((reqItem) => {
    const m = menuById.get(reqItem.menuItemId)!;
    const variants = Array.isArray(m.variants)
      ? (m.variants as Array<{ name_en: string; price_paise: number }>)
      : [];
    const matchedVariant = reqItem.variant
      ? variants.find((v) => v.name_en === reqItem.variant)
      : undefined;
    const unitPricePaise = matchedVariant
      ? Number(matchedVariant.price_paise)
      : Number(m.price_paise);

    return {
      restaurant_id: auth.session.restaurantId,
      round_id: newRound.id,
      menu_item_id: reqItem.menuItemId,
      name_snapshot: String(m.name_en),
      price_paise_snapshot: unitPricePaise,
      addons_paise_snapshot: 0,
      addons_snapshot: [],
      prep_time_minutes_snapshot: Number(
        (m as { prep_time_minutes?: number }).prep_time_minutes ?? 10,
      ),
      qty: reqItem.qty,
      variant: reqItem.variant ?? null,
      quick_requests: [],
      notes: reqItem.notes?.trim() || null,
      added_by: "waiter",
      staff_id: auth.session.staffId,
    };
  });

  let { error: itemsErr } = await auth.supabase
    .from("order_items")
    .insert(orderItemsToInsert);

  if (itemsErr && isMissingColumnError(itemsErr)) {
    const legacyRows = orderItemsToInsert.map(
      ({ prep_time_minutes_snapshot: _omit, ...rest }) => {
        void _omit;
        return rest;
      },
    );
    const fbItems = await auth.supabase.from("order_items").insert(legacyRows);
    itemsErr = fbItems.error;
  }

  if (itemsErr) {
    return jsonError(itemsErr.message, 500);
  }

  await Promise.all([
    createPrintJobForRound(auth.supabase, {
      restaurantId: auth.session.restaurantId,
      restaurantName: auth.session.restaurantName,
      sessionId: sessionId!,
      roundId: newRound.id,
      tableNumber: table.table_number,
      tableLabel: table.label,
      roundNo: nextRoundNo,
      isReprint: false,
      waiterName: auth.session.name,
    }),
    supabaseResolveScanAlerts(
      auth.supabase,
      auth.session.restaurantId,
      sessionId!,
      nowIso,
    ),
  ]);

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: sessionId!,
        actorType: "waiter",
        actorId: auth.session.staffId,
        action: "round_confirmed",
        details: {
          tableNumber: table.table_number,
          roundNo: nextRoundNo,
          itemCount: orderItemsToInsert.length,
          source: parsed.data.source ?? "waiter_direct_order",
          added_by: "waiter",
          staff_id: auth.session.staffId,
        },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        sessionId: sessionId!,
        scope: "kitchen",
      }),
    ]);
  });

  return NextResponse.json({ ok: true, roundNo: nextRoundNo }, { status: 201 });
}

async function supabaseResolveScanAlerts(
  supabase: NonNullable<Awaited<ReturnType<typeof requireStaffApiContext>>["ok"] extends true ? never : never> | Parameters<typeof createPrintJobForRound>[0],
  restaurantId: string,
  sessionId: string,
  nowIso: string,
) {
  await supabase
    .from("staff_alerts")
    .update({ resolved_at: nowIso })
    .eq("restaurant_id", restaurantId)
    .eq("session_id", sessionId)
    .in("type", ["scan"])
    .is("resolved_at", null);
}
