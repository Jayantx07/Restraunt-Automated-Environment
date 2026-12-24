import type { SupabaseClient } from "@supabase/supabase-js";
import { shouldExpireScan } from "@/backend/domain/alerts";
import {
  calculateCartWithOffers,
  isOfferActive,
  type CartOfferItem,
  type Offer,
} from "@/backend/domain/offers";
import {
  deriveTableStatus,
  transitionTableState,
  type TableState,
} from "@/backend/domain/table-state";
import { mintGuestRealtimeToken } from "@/backend/lib/guest-realtime-token";
import type {
  AddonOptionDTO,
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
  };
  table: { id: string; table_number: number; label: string; qr_token: string };
}

export async function resolveTableBySlugAndToken(
  supabase: SupabaseClient,
  restaurantSlug: string,
  tableToken: string,
): Promise<ResolvedTableContext | null> {
  const { data: restaurant, error: restErr } = await supabase
    .from("restaurants")
    .select("id, slug, name, city")
    .eq("slug", restaurantSlug)
    .maybeSingle();

  if (restErr || !restaurant) {
    return null;
  }

  const [tableRes, settingsRes] = await Promise.all([
    supabase
      .from("dining_tables")
      .select("id, table_number, label, qr_token, active")
      .eq("restaurant_id", restaurant.id)
      .eq("qr_token", tableToken)
      .eq("active", true)
      .maybeSingle(),
    supabase
      .from("restaurant_settings")
      .select(
        "google_review_url, scan_timeout_minutes, alert_escalation_minutes, require_table_pin",
      )
      .eq("restaurant_id", restaurant.id)
      .maybeSingle(),
  ]);

  if (tableRes.error || !tableRes.data) {
    return null;
  }

  const table = tableRes.data;
  const settings = settingsRes.data;

  return {
    restaurant,
    settings: {
      google_review_url: settings?.google_review_url ?? "",
      scan_timeout_minutes: settings?.scan_timeout_minutes ?? 10,
      alert_escalation_minutes: settings?.alert_escalation_minutes ?? 2,
      require_table_pin: Boolean(settings?.require_table_pin ?? false),
    },
    table: {
      id: table.id,
      table_number: table.table_number,
      label: table.label,
      qr_token: table.qr_token,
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

export async function getOrCreateActiveSession(
  supabase: SupabaseClient,
  ctx: ResolvedTableContext,
  options: { createScanIfEmpty?: boolean } = {},
): Promise<{ id: string; state: TableState; started_at: string } | null> {
  const { createScanIfEmpty = true } = options;
  const now = new Date();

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
        await supabase
          .from("table_sessions")
          .update({ state: "empty", closed_at: now.toISOString() })
          .eq("id", existing.id)
          .eq("restaurant_id", ctx.restaurant.id);

        await supabase
          .from("staff_alerts")
          .update({ resolved_at: now.toISOString() })
          .eq("session_id", existing.id)
          .eq("restaurant_id", ctx.restaurant.id)
          .is("resolved_at", null);

        await appendAuditLog(supabase, {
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

  const transition = transitionTableState("empty", "scanned", "guest");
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

  await supabase.from("staff_alerts").insert({
    restaurant_id: ctx.restaurant.id,
    table_id: ctx.table.id,
    session_id: created.id,
    type: "scan",
  });

  await appendAuditLog(supabase, {
    restaurantId: ctx.restaurant.id,
    sessionId: created.id,
    actorType: "guest",
    action: "table_scanned",
    details: { tableNumber: ctx.table.table_number },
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

export async function loadGuestBootstrap(
  supabase: SupabaseClient,
  restaurantSlug: string,
  tableToken: string,
): Promise<GuestTableBootstrap | null> {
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
    supabase
      .from("menu_categories")
      .select("id, name_en, name_hi, sort_order")
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("menu_items")
      .select(
        "id, category_id, veg, name_en, name_hi, subtitle_en, subtitle_hi, description, photo_url, tags, spice_level, serves, is_signature, variants, price_paise, sort_order",
      )
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("available", true)
      .order("is_signature", { ascending: false })
      .order("sort_order", { ascending: true }),
    supabase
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
  if (roundIds.length > 0) {
    const { data: fetchedItems } = await supabase
      .from("order_items")
      .select(
        "id, round_id, menu_item_id, name_snapshot, price_paise_snapshot, addons_paise_snapshot, addons_snapshot, qty, variant, quick_requests, notes, added_by, guest_name, created_at, staff:staff_id(name)",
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

  const menuItems = (itemsRes.data ?? []) as MenuItemDTO[];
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
    categoryId: categoryByMenuItemId.get(item.menu_item_id) ?? "",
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

  return {
    restaurant: ctx.restaurant,
    settings: ctx.settings,
    table: {
      id: ctx.table.id,
      table_number: ctx.table.table_number,
      label: ctx.table.label,
    },
    session,
    guestStatus: derivedStatus.guestStatus,
    derivedStatus,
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
  };
}
