import type { SupabaseClient } from "@supabase/supabase-js";
import { shouldEscalateAlert, type AlertType } from "@/backend/domain/alerts";
import {
  buildKitchenDishBatches,
  type KitchenQueueItemInput,
} from "@/backend/domain/kitchen-queue";
import {
  calculateCartWithOffers,
  type CartOfferItem,
  type Offer,
} from "@/backend/domain/offers";
import type { TableState } from "@/backend/domain/table-state";
import type { AdminSession } from "@/backend/lib/admin-auth";
import { getStaffSyncChannel } from "@/backend/lib/realtime-broadcast";
import { isMissingColumnError } from "@/backend/lib/schema-compat";
import type {
  AdminAddonDTO,
  AdminAuditLogDTO,
  AdminCategoryDTO,
  AdminDashboardBootstrap,
  AdminKitchenItemDTO,
  AdminKitchenRoundDTO,
  AdminKitchenTableDTO,
  AdminMenuItemDTO,
  AdminOfferDTO,
  AdminOpenAlertDTO,
  AdminStaffDTO,
  AdminTableBoardDTO,
} from "@/backend/lib/admin-types";
import type { DishVariant } from "@/frontend/lib/guest-types";

function getStartOfTodayIso(): string {
  // Use Asia/Kolkata (IST, UTC+05:30) day boundary for Jaipur-first restaurant metrics
  const now = new Date();
  const istOffsetMs = 330 * 60_000;
  const istNow = new Date(now.getTime() + istOffsetMs);
  const istMidnight = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate(),
    0,
    0,
    0,
    0,
  );
  return new Date(istMidnight - istOffsetMs).toISOString();
}

function mapOffersToDomain(rows: AdminOfferDTO[]): Offer[] {
  return rows.map((row) => {
    if (row.type === "free_item_when_buy_x") {
      return {
        id: row.id,
        name: row.name,
        type: "free_item_when_buy_x",
        active: row.active,
        startAt: new Date(row.start_at),
        endAt: new Date(row.end_at),
        triggerMenuItemId: row.trigger_menu_item_id,
        triggerCategoryId: row.trigger_category_id,
        buyQty: Number(row.buy_qty ?? 0),
        freeMenuItemId: row.free_menu_item_id ?? "",
        freeQty: Number(row.free_qty ?? 0),
      };
    }
    return {
      id: row.id,
      name: row.name,
      type: "percent_off_item_or_category",
      active: row.active,
      startAt: new Date(row.start_at),
      endAt: new Date(row.end_at),
      targetMenuItemId: row.target_menu_item_id,
      targetCategoryId: row.target_category_id,
      percentOff: Number(row.percent_off ?? 0),
    };
  });
}

const REMOVAL_ACTION_KEYWORDS = ["remove", "reduce", "delete", "void"];

export function isRemovalAuditAction(action: string): boolean {
  const lower = action.toLowerCase();
  return REMOVAL_ACTION_KEYWORDS.some((kw) => lower.includes(kw));
}

export async function loadAdminDashboardData(
  supabase: SupabaseClient,
  session: AdminSession,
  options: { lite?: boolean } = {},
): Promise<AdminDashboardBootstrap | null> {
  const restaurantId = session.restaurantId;
  const lite = options.lite === true;
  const startOfTodayIso = getStartOfTodayIso();
  const now = new Date();

  const [
    restaurantRes,
    settingsRes,
    categoriesRes,
    menuItemsRes,
    addonsRes,
    offersRes,
    tablesRes,
    activeSessionsRes,
    openAlertsRes,
    staffRes,
    auditLogsRes,
    todayPaidSessionsRes,
    todayConfirmedRoundsRes,
    todayRatingsRes,
  ] = await Promise.all([
    supabase
      .from("restaurants")
      .select("id, slug, name, city, logo_url")
      .eq("id", restaurantId)
      .maybeSingle(),
    supabase
      .from("restaurant_settings")
      .select(
        "scan_timeout_minutes, alert_escalation_minutes, google_review_url, require_table_pin, kitchen_mode, service_mode, kitchen_queue_eta_enabled",
      )
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    lite
      ? Promise.resolve({ data: null })
      : supabase
          .from("menu_categories")
          .select("id, name_en, name_hi, sort_order, active")
          .eq("restaurant_id", restaurantId)
          .order("sort_order", { ascending: true }),
    lite
      ? supabase
          .from("menu_items")
          .select("id, category_id, veg, prep_time_minutes")
          .eq("restaurant_id", restaurantId)
      : supabase
          .from("menu_items")
          .select(
            "id, category_id, veg, name_en, name_hi, subtitle_en, subtitle_hi, description, photo_url, tags, spice_level, serves, is_signature, variants, price_paise, prep_time_minutes, available, sort_order",
          )
          .eq("restaurant_id", restaurantId)
          .order("is_signature", { ascending: false })
          .order("sort_order", { ascending: true })
          .order("name_en", { ascending: true }),
    lite
      ? Promise.resolve({ data: null })
      : supabase
          .from("addon_options")
          .select("id, category_id, name_en, name_hi, price_paise, active")
          .eq("restaurant_id", restaurantId)
          .order("name_en", { ascending: true }),
    supabase
      .from("offers")
      .select("*")
      .eq("restaurant_id", restaurantId)
      .order("start_at", { ascending: false }),
    supabase
      .from("dining_tables")
      .select("id, table_number, label, qr_token, active")
      .eq("restaurant_id", restaurantId)
      .eq("active", true)
      .order("table_number", { ascending: true }),
    supabase
      .from("table_sessions")
      .select("id, table_id, state, seated_by, started_at, closed_at")
      .eq("restaurant_id", restaurantId)
      .is("closed_at", null),
    supabase
      .from("staff_alerts")
      .select(
        "id, table_id, session_id, type, claimed_by_staff_id, claimed_at, resolved_at, created_at",
      )
      .eq("restaurant_id", restaurantId)
      .is("resolved_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("staff")
      .select("id, name, role, email, active, pin_hash, created_at")
      .eq("restaurant_id", restaurantId)
      .order("role", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("audit_log")
      .select(
        "id, session_id, actor_type, actor_id, action, details, created_at",
      )
      .eq("restaurant_id", restaurantId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("table_sessions")
      .select("id, state, started_at, closed_at")
      .eq("restaurant_id", restaurantId)
      .eq("state", "paid")
      .gte("started_at", startOfTodayIso),
    supabase
      .from("order_rounds")
      .select("id, session_id, status, created_at")
      .eq("restaurant_id", restaurantId)
      .in("status", ["confirmed", "served"])
      .gte("created_at", startOfTodayIso),
    supabase
      .from("ratings")
      .select("stars, created_at")
      .eq("restaurant_id", restaurantId)
      .gte("created_at", startOfTodayIso),
  ]);

  let settingsRow = settingsRes.data as Record<string, unknown> | null;
  if (settingsRes.error && isMissingColumnError(settingsRes.error)) {
    const fbSettings = await supabase
      .from("restaurant_settings")
      .select(
        "scan_timeout_minutes, alert_escalation_minutes, google_review_url, require_table_pin, kitchen_mode",
      )
      .eq("restaurant_id", restaurantId)
      .maybeSingle();
    settingsRow = fbSettings.data as Record<string, unknown> | null;
  }

  let menuItemRows = menuItemsRes.data as Array<Record<string, unknown>> | null;
  if (menuItemsRes.error && isMissingColumnError(menuItemsRes.error)) {
    const fbMenu = lite
      ? await supabase
          .from("menu_items")
          .select("id, category_id, veg")
          .eq("restaurant_id", restaurantId)
      : await supabase
          .from("menu_items")
          .select(
            "id, category_id, veg, name_en, name_hi, subtitle_en, subtitle_hi, description, photo_url, tags, spice_level, serves, is_signature, variants, price_paise, available, sort_order",
          )
          .eq("restaurant_id", restaurantId)
          .order("is_signature", { ascending: false })
          .order("sort_order", { ascending: true })
          .order("name_en", { ascending: true });
    menuItemRows = fbMenu.data as Array<Record<string, unknown>> | null;
  }

  if (!restaurantRes.data) {
    return null;
  }

  const escalationMinutes = Number(
    settingsRow?.alert_escalation_minutes ?? 2,
  );

  const staffRows = (staffRes.data ?? []) as Array<{
    id: string;
    name: string;
    role: "waiter" | "admin";
    email: string | null;
    active: boolean;
    pin_hash: string | null;
    created_at: string;
  }>;
  const staffNameById = new Map<string, string>(
    staffRows.map((s) => [s.id, s.name]),
  );

  const staff: AdminStaffDTO[] = staffRows.map((s) => ({
    id: s.id,
    name: s.name,
    role: s.role,
    email: s.email,
    active: s.active,
    has_pin: Boolean(s.pin_hash),
    created_at: s.created_at,
  }));

  const categories = (categoriesRes.data ?? []) as AdminCategoryDTO[];
  const menuItems: AdminMenuItemDTO[] = (menuItemRows ?? []).map((row) => ({
    id: String(row.id),
    category_id: String(row.category_id),
    veg: Boolean(row.veg),
    name_en: String(row.name_en ?? ""),
    name_hi: (row.name_hi as string | null) ?? null,
    subtitle_en: (row.subtitle_en as string | null) ?? null,
    subtitle_hi: (row.subtitle_hi as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    photo_url: (row.photo_url as string | null) ?? null,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    spice_level: (row.spice_level as AdminMenuItemDTO["spice_level"]) ?? null,
    serves: (row.serves as number | null) ?? null,
    is_signature: Boolean(row.is_signature),
    variants: Array.isArray(row.variants)
      ? (row.variants as DishVariant[])
      : [],
    price_paise: Number(row.price_paise ?? 0),
    prep_time_minutes: Number(row.prep_time_minutes ?? 10),
    available: Boolean(row.available ?? true),
    sort_order: Number(row.sort_order ?? 0),
  }));

  const categoryByItemId = new Map<string, string>(
    menuItems.map((m) => [m.id, m.category_id]),
  );

  const addons = (addonsRes.data ?? []) as AdminAddonDTO[];
  const offers = (offersRes.data ?? []) as AdminOfferDTO[];
  const domainOffers = mapOffersToDomain(offers);

  const activeSessions = (activeSessionsRes.data ?? []) as Array<{
    id: string;
    table_id: string;
    state: TableState;
    seated_by: string | null;
    started_at: string;
    closed_at: string | null;
  }>;
  const sessionByTableId = new Map(activeSessions.map((s) => [s.table_id, s]));

  // Determine the waiter who last confirmed or served for each active session
  const activeSessionIds = activeSessions.map((s) => s.id);
  const lastWaiterBySessionId = new Map<string, string>();
  if (activeSessionIds.length > 0) {
    const { data: sessionAuditRows } = await supabase
      .from("audit_log")
      .select("session_id, actor_id, action, created_at")
      .eq("restaurant_id", restaurantId)
      .in("session_id", activeSessionIds)
      .eq("actor_type", "waiter")
      .in("action", [
        "order_confirmed",
        "round_confirmed",
        "order_served",
        "round_served",
        "table_seated",
        "alert_claimed",
      ])
      .order("created_at", { ascending: false });

    for (const row of sessionAuditRows ?? []) {
      if (
        row.session_id &&
        row.actor_id &&
        !lastWaiterBySessionId.has(row.session_id)
      ) {
        const name = staffNameById.get(String(row.actor_id));
        if (name) {
          lastWaiterBySessionId.set(row.session_id, name);
        }
      }
    }
  }

  const rawAlerts = (openAlertsRes.data ?? []) as Array<{
    id: string;
    table_id: string;
    session_id: string | null;
    type: AlertType;
    claimed_by_staff_id: string | null;
    claimed_at: string | null;
    resolved_at: string | null;
    created_at: string;
  }>;

  const tablesRaw = (tablesRes.data ?? []) as Array<{
    id: string;
    table_number: number;
    label: string;
    qr_token: string;
    active: boolean;
  }>;
  const tableById = new Map(tablesRaw.map((t) => [t.id, t]));

  const openAlerts: AdminOpenAlertDTO[] = rawAlerts.map((a) => {
    const tbl = tableById.get(a.table_id);
    const escalated = shouldEscalateAlert(
      {
        id: a.id,
        type: a.type,
        createdAt: new Date(a.created_at),
        claimedByStaffId: a.claimed_by_staff_id,
        claimedAt: a.claimed_at ? new Date(a.claimed_at) : null,
        resolvedAt: null,
      },
      now,
      escalationMinutes,
    );
    return {
      id: a.id,
      table_id: a.table_id,
      table_number: tbl?.table_number ?? 0,
      table_label: tbl?.label ?? "Table",
      type: a.type,
      claimed_by_name: a.claimed_by_staff_id
        ? (staffNameById.get(a.claimed_by_staff_id) ?? null)
        : null,
      escalated,
      created_at: a.created_at,
    };
  });

  const tables: AdminTableBoardDTO[] = tablesRaw.map((t) => {
    const sess = sessionByTableId.get(t.id);
    const tableAlerts = openAlerts.filter((a) => a.table_id === t.id);
    const seatedByName =
      sess?.seated_by ? (staffNameById.get(sess.seated_by) ?? null) : null;
    const claimedAlertWaiter =
      tableAlerts.find((a) => a.claimed_by_name)?.claimed_by_name ?? null;
    const servingWaiterName =
      (sess ? lastWaiterBySessionId.get(sess.id) : null) ??
      seatedByName ??
      claimedAlertWaiter;

    return {
      id: t.id,
      table_number: t.table_number,
      label: t.label,
      qr_token: t.qr_token,
      active: t.active,
      session_id: sess?.id ?? null,
      state: sess?.state ?? "empty",
      serving_waiter_name: servingWaiterName ?? null,
      started_at: sess?.started_at ?? null,
      open_alert_count: tableAlerts.length,
      has_escalated_alert: tableAlerts.some((a) => a.escalated),
    };
  });

  const kitchenOrders: AdminKitchenTableDTO[] = [];
  const activeKitchenQueueInputs: KitchenQueueItemInput[] = [];
  if (activeSessionIds.length > 0) {
    const { data: kitchenRoundsRaw } = await supabase
      .from("order_rounds")
      .select("id, session_id, round_no, status, created_at, confirmed_at")
      .eq("restaurant_id", restaurantId)
      .in("session_id", activeSessionIds)
      .neq("status", "draft")
      .neq("status", "cancelled")
      .order("round_no", { ascending: true });

    const kitchenRoundRows = (kitchenRoundsRaw ?? []) as Array<{
      id: string;
      session_id: string;
      round_no: number;
      status: "pending" | "confirmed" | "served" | "cancelled";
      created_at: string;
      confirmed_at: string | null;
    }>;

    const kitchenRoundIds = kitchenRoundRows.map((r) => r.id);
    const itemsByKitchenRound = new Map<string, AdminKitchenItemDTO[]>();
    const rawItemsByKitchenRound = new Map<
      string,
      Array<{ menu_item_id: string; name_snapshot: string; qty: number; prep: number }>
    >();

    if (kitchenRoundIds.length > 0) {
      const { data: initialKitchenItems, error: kitchenItemsErr } =
        await supabase
          .from("order_items")
          .select(
            "id, round_id, menu_item_id, name_snapshot, qty, variant, notes, added_by, staff_id, prep_time_minutes_snapshot",
          )
          .eq("restaurant_id", restaurantId)
          .in("round_id", kitchenRoundIds)
          .order("created_at", { ascending: true });

      let kitchenItemsRaw = initialKitchenItems;
      if (kitchenItemsErr && isMissingColumnError(kitchenItemsErr)) {
        const fbKitchenItems = await supabase
          .from("order_items")
          .select(
            "id, round_id, menu_item_id, name_snapshot, qty, variant, notes, added_by, staff_id",
          )
          .eq("restaurant_id", restaurantId)
          .in("round_id", kitchenRoundIds)
          .order("created_at", { ascending: true });
        kitchenItemsRaw = fbKitchenItems.data as typeof kitchenItemsRaw;
      }

      const vegByMenuId = new Map(menuItems.map((m) => [m.id, m.veg]));
      const prepByMenuId = new Map(
        menuItems.map((m) => [m.id, m.prep_time_minutes]),
      );

      for (const item of kitchenItemsRaw ?? []) {
        const list = itemsByKitchenRound.get(item.round_id) ?? [];
        const staffName = item.staff_id
          ? (staffNameById.get(String(item.staff_id)) ?? null)
          : null;
        list.push({
          id: item.id,
          name_snapshot: item.name_snapshot,
          qty: Number(item.qty),
          variant: item.variant ?? null,
          notes: item.notes ?? null,
          veg: vegByMenuId.get(String(item.menu_item_id)) ?? true,
          added_by: item.added_by === "waiter" ? "waiter" : "guest",
          staff_name: staffName,
        });
        itemsByKitchenRound.set(item.round_id, list);

        const rawList = rawItemsByKitchenRound.get(item.round_id) ?? [];
        rawList.push({
          menu_item_id: String(item.menu_item_id),
          name_snapshot: item.name_snapshot,
          qty: Number(item.qty),
          prep: Number(
            item.prep_time_minutes_snapshot ??
              prepByMenuId.get(String(item.menu_item_id)) ??
              10,
          ),
        });
        rawItemsByKitchenRound.set(item.round_id, rawList);
      }
    }

    const roundsByKitchenSession = new Map<string, AdminKitchenRoundDTO[]>();
    const tableNumBySessionId = new Map(
      tables
        .filter((t) => t.session_id)
        .map((t) => [t.session_id!, t.table_number]),
    );
    for (const r of kitchenRoundRows) {
      const items = itemsByKitchenRound.get(r.id) ?? [];
      if (items.length === 0) continue;
      if (r.status === "confirmed") {
        const tNum = tableNumBySessionId.get(r.session_id) ?? 0;
        const confirmedAt = r.confirmed_at ?? r.created_at;
        for (const ri of rawItemsByKitchenRound.get(r.id) ?? []) {
          activeKitchenQueueInputs.push({
            menuItemId: ri.menu_item_id,
            name: ri.name_snapshot,
            qty: ri.qty,
            prepTimeMinutes: ri.prep,
            confirmedAt,
            roundId: r.id,
            sessionId: r.session_id,
            tableNumber: tNum,
          });
        }
      }
      const roundWaiter =
        items.find((i) => i.staff_name)?.staff_name ??
        lastWaiterBySessionId.get(r.session_id) ??
        null;
      const list = roundsByKitchenSession.get(r.session_id) ?? [];
      list.push({
        id: r.id,
        round_no: r.round_no,
        status: r.status,
        created_at: r.created_at,
        confirmed_at: r.confirmed_at,
        waiter_name: roundWaiter,
        items,
      });
      roundsByKitchenSession.set(r.session_id, list);
    }

    for (const tbl of tables) {
      if (!tbl.session_id) continue;
      const rounds = roundsByKitchenSession.get(tbl.session_id) ?? [];
      if (rounds.length === 0) continue;
      kitchenOrders.push({
        table_id: tbl.id,
        table_number: tbl.table_number,
        table_label: tbl.label,
        session_id: tbl.session_id,
        table_state: tbl.state,
        waiter_name: tbl.serving_waiter_name,
        rounds,
      });
    }
  }
  const kitchenBatches = buildKitchenDishBatches(activeKitchenQueueInputs, now);

  const auditLogs: AdminAuditLogDTO[] = (auditLogsRes.data ?? []).map((row) => {
    const action = String(row.action);
    const lower = action.toLowerCase();
    const isRemoval = REMOVAL_ACTION_KEYWORDS.some((kw) => lower.includes(kw));
    return {
      id: row.id,
      session_id: row.session_id,
      actor_type: row.actor_type,
      actor_id: row.actor_id,
      actor_name: row.actor_id
        ? (staffNameById.get(String(row.actor_id)) ?? null)
        : null,
      action,
      details:
        row.details && typeof row.details === "object"
          ? (row.details as Record<string, unknown>)
          : {},
      created_at: row.created_at,
      is_removal: isRemoval,
    };
  });

  // Today's metrics
  const paidSessionIds = (todayPaidSessionsRes.data ?? []).map(
    (s) => s.id as string,
  );
  const confirmedRounds = (todayConfirmedRoundsRes.data ?? []) as Array<{
    id: string;
    session_id: string;
    created_at: string;
  }>;
  const confirmedRoundIds = confirmedRounds.map((r) => r.id);

  let totalSalesPaise = 0;
  const offersUsedMap = new Map<
    string,
    { offerId: string; offerName: string; timesApplied: number; totalDiscountPaise: number }
  >();
  const dishStatsMap = new Map<
    string,
    { menuItemId: string; name: string; qty: number; revenuePaise: number }
  >();

  // Load items for today's confirmed rounds (for top dishes) and paid sessions (for sales & offers)
  const relevantRoundIds = new Set(confirmedRoundIds);
  const paidRoundIdsBySession = new Map<string, string[]>();

  if (paidSessionIds.length > 0) {
    const { data: paidRounds } = await supabase
      .from("order_rounds")
      .select("id, session_id")
      .eq("restaurant_id", restaurantId)
      .in("session_id", paidSessionIds)
      .in("status", ["confirmed", "served"]);

    for (const r of paidRounds ?? []) {
      relevantRoundIds.add(r.id);
      const list = paidRoundIdsBySession.get(r.session_id) ?? [];
      list.push(r.id);
      paidRoundIdsBySession.set(r.session_id, list);
    }
  }

  if (relevantRoundIds.size > 0) {
    const { data: orderItems } = await supabase
      .from("order_items")
      .select(
        "id, round_id, menu_item_id, name_snapshot, price_paise_snapshot, addons_paise_snapshot, qty",
      )
      .eq("restaurant_id", restaurantId)
      .in("round_id", Array.from(relevantRoundIds));

    const itemsByRoundId = new Map<string, CartOfferItem[]>();

    for (const item of orderItems ?? []) {
      const unitPrice = Number(item.price_paise_snapshot);
      const addonsPrice = Number(item.addons_paise_snapshot ?? 0);
      const qty = Number(item.qty);
      const lineTotal = (unitPrice + addonsPrice) * qty;

      if (confirmedRoundIds.includes(item.round_id)) {
        const prev = dishStatsMap.get(item.menu_item_id) ?? {
          menuItemId: item.menu_item_id,
          name: item.name_snapshot,
          qty: 0,
          revenuePaise: 0,
        };
        prev.qty += qty;
        prev.revenuePaise += lineTotal;
        dishStatsMap.set(item.menu_item_id, prev);
      }

      const list = itemsByRoundId.get(item.round_id) ?? [];
      list.push({
        lineId: item.id,
        menuItemId: item.menu_item_id,
        categoryId: categoryByItemId.get(item.menu_item_id) ?? "",
        name: item.name_snapshot,
        unitPricePaise: unitPrice,
        addonsTotalPaise: addonsPrice,
        qty,
      });
      itemsByRoundId.set(item.round_id, list);
    }

    // Calculate sales & offers for each paid session
    for (const sess of todayPaidSessionsRes.data ?? []) {
      const roundIds = paidRoundIdsBySession.get(sess.id) ?? [];
      const sessionItems = roundIds.flatMap(
        (rid) => itemsByRoundId.get(rid) ?? [],
      );
      if (sessionItems.length === 0) continue;
      const pricing = calculateCartWithOffers(
        sessionItems,
        domainOffers,
        new Date(sess.started_at),
      );
      totalSalesPaise += pricing.totalPaise;

      for (const disc of pricing.appliedDiscounts) {
        const prev = offersUsedMap.get(disc.offerId) ?? {
          offerId: disc.offerId,
          offerName: disc.offerName,
          timesApplied: 0,
          totalDiscountPaise: 0,
        };
        prev.timesApplied += 1;
        prev.totalDiscountPaise += disc.discountPaise;
        offersUsedMap.set(disc.offerId, prev);
      }
    }
  }

  const topDishes = Array.from(dishStatsMap.values())
    .sort((a, b) => b.qty - a.qty || b.revenuePaise - a.revenuePaise)
    .slice(0, 5);

  const ratingRows = (todayRatingsRes.data ?? []) as Array<{ stars: number }>;
  const ratingCount = ratingRows.length;
  const averageRating =
    ratingCount > 0
      ? Math.round(
          (ratingRows.reduce((acc, r) => acc + Number(r.stars), 0) /
            ratingCount) *
            10,
        ) / 10
      : null;

  return {
    admin: {
      staffId: session.staffId,
      name: session.name,
      email: session.email,
    },
    restaurant: {
      id: restaurantRes.data.id,
      slug: restaurantRes.data.slug,
      name: restaurantRes.data.name,
      city: restaurantRes.data.city,
      logo_url: restaurantRes.data.logo_url ?? null,
    },
    settings: {
      scan_timeout_minutes: Number(settingsRow?.scan_timeout_minutes ?? 10),
      alert_escalation_minutes: Number(settingsRow?.alert_escalation_minutes ?? 2),
      google_review_url: String(settingsRow?.google_review_url ?? ""),
      require_table_pin: Boolean(
        settingsRow?.require_table_pin ?? settingsRes.data?.require_table_pin ?? false,
      ),
      kitchen_mode:
        settingsRow?.kitchen_mode === "thermal_printer"
          ? "thermal_printer"
          : "screen_only",
      service_mode:
        settingsRow?.service_mode === "cafe_direct"
          ? "cafe_direct"
          : "waiter",
      kitchen_queue_eta_enabled: Boolean(
        settingsRow?.kitchen_queue_eta_enabled ?? false,
      ),
    },
    categories,
    menuItems: lite ? [] : menuItems,
    addons,
    offers: lite ? [] : offers,
    tables,
    kitchenOrders,
    kitchenBatches,
    openAlerts,
    auditLogs,
    staff,
    today: {
      totalSalesPaise,
      paidTablesCount: paidSessionIds.length,
      totalOrders: confirmedRounds.length,
      topDishes,
      offersUsed: Array.from(offersUsedMap.values()),
      averageRating,
      ratingCount,
    },
    realtimeStaffChannel: getStaffSyncChannel(restaurantId),
    ...(lite ? { lite: true } : {}),
  };
}
