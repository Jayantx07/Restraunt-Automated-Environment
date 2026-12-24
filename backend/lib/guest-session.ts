import type { SupabaseClient } from "@supabase/supabase-js";
import { shouldExpireScan } from "@/backend/domain/alerts";
import {
  calculateGuestQueueEta,
  type KitchenQueueItemInput,
} from "@/backend/domain/kitchen-queue";
import {
  calculateCartWithOffers,
  isOfferActive,
  type CartOfferItem,
  type Offer,
} from "@/backend/domain/offers";
import type { KitchenMode, ServiceMode } from "@/backend/domain/schemas";
import {
  deriveTableStatus,
  transitionTableState,
  type TableState,
} from "@/backend/domain/table-state";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { mintGuestRealtimeToken } from "@/backend/lib/guest-realtime-token";
import {
  broadcastRealtimeSync,
  getGuestSyncChannel,
} from "@/backend/lib/realtime-broadcast";
import { isMissingColumnError } from "@/backend/lib/schema-compat";
import type {
  AddonOptionDTO,
  GuestKitchenQueueDTO,
  GuestTableBootstrap,
  MenuCategoryDTO,
  MenuItemDTO,
  OfferBannerDTO,
  OrderItemDTO,
  OrderRoundDTO,
} from "@/frontend/lib/guest-types";

export interface ResolvedTableContext {
  restaurant: { id: string; slug: string; name: string; city: string };
  settings: {
    google_review_url: string;
    scan_timeout_minutes: number;
    alert_escalation_minutes: number;
    require_table_pin: boolean;
    kitchen_mode: KitchenMode;
    service_mode: ServiceMode;
    kitchen_queue_eta_enabled: boolean;
  };
  table: { id: string; table_number: number; label: string; qr_token: string };
}

export async function resolveTableBySlugAndToken(
  supabase: SupabaseClient,
  restaurantSlug: string,
  tableToken: string,
): Promise<ResolvedTableContext | null> {
  let { data: tableRow, error } = await supabase
    .from("dining_tables")
    .select(
      "id, table_number, label, qr_token, active, restaurants!inner(id, slug, name, city, restaurant_settings(google_review_url, scan_timeout_minutes, alert_escalation_minutes, require_table_pin, kitchen_mode, service_mode, kitchen_queue_eta_enabled))",
    )
    .eq("qr_token", tableToken)
    .eq("active", true)
    .eq("restaurants.slug", restaurantSlug)
    .maybeSingle();

  if (error && isMissingColumnError(error)) {
    const fallback = await supabase
      .from("dining_tables")
      .select(
        "id, table_number, label, qr_token, active, restaurants!inner(id, slug, name, city, restaurant_settings(google_review_url, scan_timeout_minutes, alert_escalation_minutes, require_table_pin, kitchen_mode))",
      )
      .eq("qr_token", tableToken)
      .eq("active", true)
      .eq("restaurants.slug", restaurantSlug)
      .maybeSingle();
    tableRow = fallback.data as typeof tableRow;
    error = fallback.error;
  }

  if (error || !tableRow) {
    return null;
  }

  const rawRest = (tableRow as Record<string, unknown>).restaurants;
  const restaurant = (Array.isArray(rawRest) ? rawRest[0] : rawRest) as
    | {
        id: string;
        slug: string;
        name: string;
        city: string;
        restaurant_settings?:
          | Record<string, unknown>
          | Array<Record<string, unknown>>
          | null;
      }
    | undefined;

  if (!restaurant) {
    return null;
  }

  const rawSettings = restaurant.restaurant_settings;
  const settings = (
    Array.isArray(rawSettings) ? rawSettings[0] : rawSettings
  ) as Record<string, unknown> | null | undefined;

  return {
    restaurant: {
      id: restaurant.id,
      slug: restaurant.slug,
      name: restaurant.name,
      city: restaurant.city,
    },
    settings: {
      google_review_url: String(settings?.google_review_url ?? ""),
      scan_timeout_minutes: Number(settings?.scan_timeout_minutes ?? 10),
      alert_escalation_minutes: Number(settings?.alert_escalation_minutes ?? 2),
      require_table_pin: Boolean(settings?.require_table_pin ?? false),
      kitchen_mode:
        settings?.kitchen_mode === "thermal_printer"
          ? "thermal_printer"
          : "screen_only",
      service_mode:
        settings?.service_mode === "cafe_direct" ? "cafe_direct" : "waiter",
      kitchen_queue_eta_enabled: Boolean(
        settings?.kitchen_queue_eta_enabled ?? false,
      ),
    },
    table: {
      id: String(tableRow.id),
      table_number: Number(tableRow.table_number),
      label: String(tableRow.label),
      qr_token: String(tableRow.qr_token),
    },
  };
}

export async function appendAuditLog(
  supabase: SupabaseClient,
  params: {
    restaurantId: string;
    sessionId: string | null;
    actorType: "guest" | "waiter" | "admin" | "system";
    actorId?: string | null;
    action: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await supabase.from("audit_log").insert({
    restaurant_id: params.restaurantId,
    session_id: params.sessionId,
    actor_type: params.actorType,
    actor_id: params.actorId ?? null,
    action: params.action,
    details: params.details ?? {},
  });
}

export function scheduleAuditLog(
  supabase: SupabaseClient,
  params: Parameters<typeof appendAuditLog>[1],
): void {
  scheduleBackgroundTask(() => appendAuditLog(supabase, params));
}

export async function getOrCreateActiveSession(
  supabase: SupabaseClient,
  ctx: ResolvedTableContext,
  options: { createScanIfEmpty?: boolean } = {},
): Promise<{ id: string; state: TableState; started_at: string } | null> {
  const { createScanIfEmpty = true } = options;
  const now = new Date();
  const isCafeMode = ctx.settings.service_mode === "cafe_direct";

  const { data: existing } = await supabase
    .from("table_sessions")
    .select("id, state, scanned_at, started_at")
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("table_id", ctx.table.id)
    .is("closed_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const currentState = existing.state as TableState;
    if (currentState === "scanned" && isCafeMode) {
      const autoSeat = transitionTableState("scanned", "seated", "guest", {
        serviceMode: "cafe_direct",
      });
      if (autoSeat.ok) {
        await Promise.all([
          supabase
            .from("table_sessions")
            .update({ state: "seated" })
            .eq("id", existing.id)
            .eq("restaurant_id", ctx.restaurant.id),
          supabase
            .from("staff_alerts")
            .update({ resolved_at: now.toISOString() })
            .eq("session_id", existing.id)
            .eq("restaurant_id", ctx.restaurant.id)
            .eq("type", "scan")
            .is("resolved_at", null),
        ]);
        scheduleBackgroundTask(() =>
          broadcastRealtimeSync({
            restaurantId: ctx.restaurant.id,
            sessionId: existing.id,
            scope: "tables",
          }),
        );
        return {
          id: existing.id,
          state: "seated",
          started_at: existing.started_at,
        };
      }
    }

    if (
      currentState === "scanned" &&
      shouldExpireScan(
        new Date(existing.scanned_at),
        now,
        ctx.settings.scan_timeout_minutes,
      )
    ) {
      const expired = transitionTableState("scanned", "empty", "system");
      if (expired.ok) {
        await Promise.all([
          supabase
            .from("table_sessions")
            .update({ state: "empty", closed_at: now.toISOString() })
            .eq("id", existing.id)
            .eq("restaurant_id", ctx.restaurant.id),
          supabase
            .from("staff_alerts")
            .update({ resolved_at: now.toISOString() })
            .eq("session_id", existing.id)
            .eq("restaurant_id", ctx.restaurant.id)
            .is("resolved_at", null),
        ]);

        scheduleAuditLog(supabase, {
          restaurantId: ctx.restaurant.id,
          sessionId: existing.id,
          actorType: "system",
          action: "scan_expired",
          details: { tableId: ctx.table.id },
        });
      }
    } else {
      return {
        id: existing.id,
        state: currentState,
        started_at: existing.started_at,
      };
    }
  }

  if (!createScanIfEmpty) {
    return null;
  }

  const targetState: TableState = isCafeMode ? "seated" : "scanned";
  const transition = transitionTableState("empty", targetState, "guest", {
    serviceMode: ctx.settings.service_mode,
  });
  if (!transition.ok) {
    return null;
  }

  const tablePin = String(Math.floor(1000 + Math.random() * 9000));

  const { data: created, error: createErr } = await supabase
    .from("table_sessions")
    .insert({
      restaurant_id: ctx.restaurant.id,
      table_id: ctx.table.id,
      state: transition.nextState,
      table_pin: tablePin,
      scanned_at: now.toISOString(),
      started_at: now.toISOString(),
    })
    .select("id, state, started_at")
    .single();

  if (createErr || !created) {
    return null;
  }

  if (!isCafeMode) {
    await supabase.from("staff_alerts").insert({
      restaurant_id: ctx.restaurant.id,
      table_id: ctx.table.id,
      session_id: created.id,
      type: "scan",
    });
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(supabase, {
        restaurantId: ctx.restaurant.id,
        sessionId: created.id,
        actorType: "guest",
        action: isCafeMode ? "table_auto_seated_cafe" : "table_scanned",
        details: { tableNumber: ctx.table.table_number },
      }),
      broadcastRealtimeSync({
        restaurantId: ctx.restaurant.id,
        sessionId: created.id,
        scope: "tables",
      }),
    ]);
  });

  return {
    id: created.id,
    state: created.state as TableState,
    started_at: created.started_at,
  };
}

function mapOfferRowsToDomain(
  rows: Array<Record<string, unknown>>,
): Offer[] {
  return rows.map((row) => {
    const type = row.type as Offer["type"];
    if (type === "free_item_when_buy_x") {
      return {
        id: String(row.id),
        name: String(row.name),
        type: "free_item_when_buy_x",
        active: Boolean(row.active),
        startAt: new Date(String(row.start_at)),
        endAt: new Date(String(row.end_at)),
        triggerMenuItemId: row.trigger_menu_item_id
          ? String(row.trigger_menu_item_id)
          : null,
        triggerCategoryId: row.trigger_category_id
          ? String(row.trigger_category_id)
          : null,
        buyQty: Number(row.buy_qty ?? 0),
        freeMenuItemId: String(row.free_menu_item_id ?? ""),
        freeQty: Number(row.free_qty ?? 0),
      };
    }
    return {
      id: String(row.id),
      name: String(row.name),
      type: "percent_off_item_or_category",
      active: Boolean(row.active),
      startAt: new Date(String(row.start_at)),
      endAt: new Date(String(row.end_at)),
      targetMenuItemId: row.target_menu_item_id
        ? String(row.target_menu_item_id)
        : null,
      targetCategoryId: row.target_category_id
        ? String(row.target_category_id)
        : null,
      percentOff: Number(row.percent_off ?? 0),
    };
  });
}

async function computeGuestQueueSnapshot(
  supabase: SupabaseClient,
  restaurantId: string,
  sessionId: string,
  now: Date,
): Promise<GuestKitchenQueueDTO | null> {
  const { data: confirmedRounds } = await supabase
    .from("order_rounds")
    .select(
      "id, session_id, confirmed_at, created_at, table_sessions!inner(closed_at, dining_tables(table_number))",
    )
    .eq("restaurant_id", restaurantId)
    .eq("status", "confirmed")
    .is("table_sessions.closed_at", null);

  const rounds = (confirmedRounds ?? []) as Array<Record<string, unknown>>;
  if (rounds.length === 0) return null;

  const roundIds = rounds.map((r) => String(r.id));
  const roundMetaById = new Map<
    string,
    { sessionId: string; confirmedAt: string; tableNumber: number }
  >();

  for (const r of rounds) {
    const rawSess = Array.isArray(r.table_sessions)
      ? r.table_sessions[0]
      : r.table_sessions;
    const rawTable = (rawSess as Record<string, unknown> | null)?.dining_tables;
    const tbl = Array.isArray(rawTable) ? rawTable[0] : rawTable;
    roundMetaById.set(String(r.id), {
      sessionId: String(r.session_id),
      confirmedAt: String(r.confirmed_at ?? r.created_at),
      tableNumber: Number((tbl as Record<string, unknown> | null)?.table_number ?? 0),
    });
  }

  const { data: activeOrderItems } = await supabase
    .from("order_items")
    .select(
      "round_id, menu_item_id, name_snapshot, qty, prep_time_minutes_snapshot, menu_items(prep_time_minutes)",
    )
    .eq("restaurant_id", restaurantId)
    .in("round_id", roundIds);

  const inputs: KitchenQueueItemInput[] = [];
  for (const row of (activeOrderItems ?? []) as Array<Record<string, unknown>>) {
    const meta = roundMetaById.get(String(row.round_id));
    if (!meta) continue;
    const menuMeta = Array.isArray(row.menu_items)
      ? (row.menu_items[0] as Record<string, unknown> | undefined)
      : (row.menu_items as Record<string, unknown> | null);
    const prep = Number(
      row.prep_time_minutes_snapshot ?? menuMeta?.prep_time_minutes ?? 10,
    );
    inputs.push({
      menuItemId: String(row.menu_item_id),
      name: String(row.name_snapshot),
      qty: Number(row.qty ?? 1),
      prepTimeMinutes: Number.isFinite(prep) && prep >= 1 ? prep : 10,
      confirmedAt: meta.confirmedAt,
      roundId: String(row.round_id),
      sessionId: meta.sessionId,
      tableNumber: meta.tableNumber,
    });
  }

  const eta = calculateGuestQueueEta(inputs, sessionId, now);
  if (eta.estimatedMinutes === null) return null;
  return {
    estimatedMinutes: eta.estimatedMinutes,
    aheadOrdersCount: eta.aheadOrdersCount,
    uniqueDishesCount: eta.uniqueDishesCount,
  };
}

export async function loadGuestBootstrap(
  supabase: SupabaseClient,
  restaurantSlug: string,
  tableToken: string,
  options: { lite?: boolean } = {},
): Promise<GuestTableBootstrap | null> {
  const lite = options.lite === true;
  const ctx = await resolveTableBySlugAndToken(
    supabase,
    restaurantSlug,
    tableToken,
  );
  if (!ctx) {
    return null;
  }

  const session = await getOrCreateActiveSession(supabase, ctx, {
    createScanIfEmpty: true,
  });
  if (!session) {
    return null;
  }

  const [
    categoriesRes,
    itemsRes,
    addonsRes,
    offersRes,
    roundsRes,
    ratingRes,
  ] = await Promise.all([
    lite
      ? Promise.resolve({ data: null })
      : supabase
          .from("menu_categories")
          .select("id, name_en, name_hi, sort_order")
          .eq("restaurant_id", ctx.restaurant.id)
          .eq("active", true)
          .order("sort_order", { ascending: true }),
    lite
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from("menu_items")
          .select(
            "id, category_id, veg, name_en, name_hi, subtitle_en, subtitle_hi, description, photo_url, tags, spice_level, serves, is_signature, variants, price_paise, prep_time_minutes, sort_order",
          )
          .eq("restaurant_id", ctx.restaurant.id)
          .eq("available", true)
          .order("is_signature", { ascending: false })
          .order("sort_order", { ascending: true }),
    lite
      ? Promise.resolve({ data: null })
      : supabase
          .from("addon_options")
          .select("id, category_id, name_en, name_hi, price_paise")
          .eq("restaurant_id", ctx.restaurant.id)
          .eq("active", true),
    supabase
      .from("offers")
      .select("*")
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("active", true),
    supabase
      .from("order_rounds")
      .select(
        "id, round_no, status, created_at, confirmed_at, served_at, cancelled_at, cancel_reason, cancelled_by",
      )
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("session_id", session.id)
      .order("round_no", { ascending: true }),
    supabase
      .from("ratings")
      .select("id")
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("session_id", session.id)
      .maybeSingle(),
  ]);

  const roundRows = (roundsRes.data ?? []) as Array<{
    id: string;
    round_no: number;
    status: OrderRoundDTO["status"];
    created_at: string;
    confirmed_at: string | null;
    served_at: string | null;
    cancelled_at: string | null;
    cancel_reason: string | null;
    cancelled_by: string | null;
  }>;

  const roundIds = roundRows.map((r) => r.id);
  let itemRows: OrderItemDTO[] = [];
  const categoryByItemFromJoin = new Map<string, string>();

  if (roundIds.length > 0) {
    const { data: fetchedItems } = await supabase
      .from("order_items")
      .select(
        "id, round_id, menu_item_id, name_snapshot, price_paise_snapshot, addons_paise_snapshot, addons_snapshot, qty, variant, quick_requests, notes, added_by, guest_name, created_at, staff:staff_id(name), menu_items(category_id)",
      )
      .eq("restaurant_id", ctx.restaurant.id)
      .in("round_id", roundIds)
      .order("created_at", { ascending: true });

    itemRows = ((fetchedItems ?? []) as Array<Record<string, unknown>>).map(
      (row) => {
        const staffMeta = Array.isArray(row.staff) ? row.staff[0] : row.staff;
        const staffName =
          staffMeta && typeof (staffMeta as { name?: unknown }).name === "string"
            ? String((staffMeta as { name: string }).name)
            : null;
        const menuMeta = Array.isArray(row.menu_items)
          ? (row.menu_items[0] as Record<string, unknown> | undefined)
          : (row.menu_items as Record<string, unknown> | null);
        if (menuMeta?.category_id) {
          categoryByItemFromJoin.set(
            String(row.menu_item_id),
            String(menuMeta.category_id),
          );
        }

        return {
          id: String(row.id),
          round_id: String(row.round_id),
          menu_item_id: String(row.menu_item_id),
          name_snapshot: String(row.name_snapshot),
          price_paise_snapshot: Number(row.price_paise_snapshot ?? 0),
          addons_paise_snapshot: Number(row.addons_paise_snapshot ?? 0),
          addons_snapshot: Array.isArray(row.addons_snapshot)
            ? (row.addons_snapshot as OrderItemDTO["addons_snapshot"])
            : [],
          qty: Number(row.qty ?? 1),
          variant: row.variant ? String(row.variant) : null,
          quick_requests: Array.isArray(row.quick_requests)
            ? (row.quick_requests as string[])
            : [],
          notes: row.notes ? String(row.notes) : null,
          added_by: row.added_by === "waiter" ? "waiter" : "guest",
          added_by_name: staffName,
          guest_name: row.guest_name ? String(row.guest_name) : null,
          created_at: String(row.created_at),
        };
      },
    );
  }

  const rounds: OrderRoundDTO[] = roundRows.map((r) => ({
    ...r,
    items: itemRows.filter((item) => item.round_id === r.id),
  }));

  let menuItemRows = itemsRes.data as Array<Record<string, unknown>> | null;
  if (
    !lite &&
    "error" in itemsRes &&
    isMissingColumnError(
      (itemsRes as { error?: { code?: string; message?: string } | null }).error,
    )
  ) {
    const fallbackItems = await supabase
      .from("menu_items")
      .select(
        "id, category_id, veg, name_en, name_hi, subtitle_en, subtitle_hi, description, photo_url, tags, spice_level, serves, is_signature, variants, price_paise, sort_order",
      )
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("available", true)
      .order("is_signature", { ascending: false })
      .order("sort_order", { ascending: true });
    menuItemRows = fallbackItems.data as Array<Record<string, unknown>> | null;
  }

  const menuItems = (menuItemRows ?? []).map((m) => ({
    ...(m as unknown as MenuItemDTO),
    prep_time_minutes: Number(m.prep_time_minutes ?? 10),
  }));
  const categoryByMenuItemId = new Map(
    menuItems.map((m) => [m.id, m.category_id]),
  );

  const now = new Date();
  const domainOffers = mapOfferRowsToDomain(
    (offersRes.data ?? []) as Array<Record<string, unknown>>,
  );
  const activeOffers = domainOffers.filter((o) => isOfferActive(o, now));

  const billableItems = rounds
    .filter((r) => r.status !== "cancelled")
    .flatMap((r) => r.items);

  const cartItemsForOffers: CartOfferItem[] = billableItems.map((item) => ({
    lineId: item.id,
    menuItemId: item.menu_item_id,
    categoryId:
      categoryByMenuItemId.get(item.menu_item_id) ??
      categoryByItemFromJoin.get(item.menu_item_id) ??
      "",
    name: item.name_snapshot,
    unitPricePaise: item.price_paise_snapshot,
    addonsTotalPaise: item.addons_paise_snapshot,
    qty: item.qty,
  }));

  const pricing = calculateCartWithOffers(
    cartItemsForOffers,
    activeOffers,
    now,
  );

  const offerBanners: OfferBannerDTO[] = ((offersRes.data ?? []) as Array<
    Record<string, unknown>
  >)
    .filter((row) =>
      activeOffers.some((active) => active.id === String(row.id)),
    )
    .map((row) => ({
      id: String(row.id),
      name: String(row.name),
      type: row.type as OfferBannerDTO["type"],
      trigger_menu_item_id: row.trigger_menu_item_id
        ? String(row.trigger_menu_item_id)
        : null,
      trigger_category_id: row.trigger_category_id
        ? String(row.trigger_category_id)
        : null,
      buy_qty: row.buy_qty ? Number(row.buy_qty) : null,
      free_menu_item_id: row.free_menu_item_id
        ? String(row.free_menu_item_id)
        : null,
      free_qty: row.free_qty ? Number(row.free_qty) : null,
      target_menu_item_id: row.target_menu_item_id
        ? String(row.target_menu_item_id)
        : null,
      target_category_id: row.target_category_id
        ? String(row.target_category_id)
        : null,
      percent_off: row.percent_off ? Number(row.percent_off) : null,
    }));

  const derivedStatus = deriveTableStatus(session, rounds);
  const cancelledRounds = rounds.filter((r) => r.status === "cancelled");
  const lastCancelled = cancelledRounds[cancelledRounds.length - 1] ?? null;

  const kitchenQueue =
    ctx.settings.kitchen_queue_eta_enabled &&
    derivedStatus.guestStatus === "in_kitchen"
      ? await computeGuestQueueSnapshot(
          supabase,
          ctx.restaurant.id,
          session.id,
          now,
        )
      : null;

  return {
    restaurant: ctx.restaurant,
    settings: {
      google_review_url: ctx.settings.google_review_url,
      scan_timeout_minutes: ctx.settings.scan_timeout_minutes,
      alert_escalation_minutes: ctx.settings.alert_escalation_minutes,
      require_table_pin: ctx.settings.require_table_pin,
      service_mode: ctx.settings.service_mode,
      kitchen_queue_eta_enabled: ctx.settings.kitchen_queue_eta_enabled,
    },
    table: {
      id: ctx.table.id,
      table_number: ctx.table.table_number,
      label: ctx.table.label,
    },
    session,
    guestStatus: derivedStatus.guestStatus,
    derivedStatus,
    kitchenQueue,
    latestCancelledRound: lastCancelled
      ? {
          round_no: lastCancelled.round_no,
          cancel_reason: lastCancelled.cancel_reason ?? null,
          cancelled_by: lastCancelled.cancelled_by ?? null,
          cancelled_at: lastCancelled.cancelled_at ?? null,
        }
      : null,
    categories: (categoriesRes.data ?? []) as MenuCategoryDTO[],
    menuItems,
    addons: (addonsRes.data ?? []) as AddonOptionDTO[],
    offers: offerBanners,
    rounds,
    pricing,
    hasRated: Boolean(ratingRes.data),
    realtimeToken: mintGuestRealtimeToken({
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
    }),
    realtimeGuestChannel: getGuestSyncChannel(ctx.restaurant.id, session.id),
  };
}
