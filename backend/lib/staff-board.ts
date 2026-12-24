import type { SupabaseClient } from "@supabase/supabase-js";
import type { KitchenMode, ServiceMode } from "@/backend/domain/schemas";
import {
  deriveTableStatus,
  type DerivedTableStatusResult,
  type OrderRoundStatus,
  type TableState,
} from "@/backend/domain/table-state";
import { isStationOffline } from "@/backend/lib/printing/kot-payload";
import type { KotTicketPayload } from "@/backend/lib/printing/printer-driver";
import { getStaffSyncChannel } from "@/backend/lib/realtime-broadcast";
import { isMissingColumnError } from "@/backend/lib/schema-compat";
import type { StaffSession } from "@/backend/lib/staff-auth";

export type PrintJobStatus = "queued" | "printed" | "failed" | "manual_sent";

export interface PrintJobDTO {
  id: string;
  session_id: string;
  round_id: string;
  status: PrintJobStatus;
  is_reprint: boolean;
  error_message: string | null;
  payload: KotTicketPayload;
  created_at: string;
  printed_at: string | null;
  manual_sent_at: string | null;
}

export interface StaffRoundDTO {
  id: string;
  round_no: number;
  status: OrderRoundStatus;
  created_at: string;
  confirmed_at: string | null;
  items: Array<{
    id: string;
    menu_item_id: string;
    name_snapshot: string;
    qty: number;
    variant: string | null;
    notes: string | null;
  }>;
  latest_print_job: PrintJobDTO | null;
}

export interface StaffTableDTO {
  id: string;
  table_number: number;
  label: string;
  session_id: string | null;
  state: TableState;
  derivedStatus: DerivedTableStatusResult;
  table_pin: string | null;
  started_at: string | null;
  rounds: StaffRoundDTO[];
}

export interface StaffOpenAlertDTO {
  id: string;
  table_id: string;
  table_number: number;
  type: string;
  claimed_by_staff_id: string | null;
  created_at: string;
}

export interface StaffMenuCategoryDTO {
  id: string;
  name_en: string;
}

export interface StaffMenuItemDTO {
  id: string;
  category_id: string;
  veg: boolean;
  name_en: string;
  price_paise: number;
  variants: Array<{ name_en: string; price_paise: number }>;
}

export interface StaffBoardBootstrap {
  staff: {
    staffId: string;
    name: string;
    role: "waiter" | "admin";
    restaurantId: string;
    restaurantSlug: string;
    restaurantName: string;
  };
  requireTablePin: boolean;
  kitchenMode: KitchenMode;
  serviceMode: ServiceMode;
  kitchenQueueEtaEnabled: boolean;
  stationOffline: boolean;
  stationLastSeenAt: string | null;
  openAlerts: StaffOpenAlertDTO[];
  tables: StaffTableDTO[];
  menuCategories: StaffMenuCategoryDTO[];
  menuItems: StaffMenuItemDTO[];
  realtimeStaffChannel: string;
  lite?: boolean;
}

export async function loadStaffBoardData(
  supabase: SupabaseClient,
  session: StaffSession,
  options: { lite?: boolean } = {},
): Promise<StaffBoardBootstrap> {
  const restaurantId = session.restaurantId;
  const lite = options.lite === true;

  const [
    settingsRes,
    tablesRes,
    activeSessionsRes,
    openAlertsRes,
    categoriesRes,
    menuItemsRes,
  ] = await Promise.all([
    supabase
      .from("restaurant_settings")
      .select(
        "station_last_seen_at, require_table_pin, kitchen_mode, service_mode, kitchen_queue_eta_enabled",
      )
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    supabase
      .from("dining_tables")
      .select("id, table_number, label")
      .eq("restaurant_id", restaurantId)
      .eq("active", true)
      .order("table_number", { ascending: true }),
    supabase
      .from("table_sessions")
      .select("id, table_id, state, table_pin, started_at")
      .eq("restaurant_id", restaurantId)
      .is("closed_at", null)
      .order("started_at", { ascending: true }),
    supabase
      .from("staff_alerts")
      .select("id, table_id, type, claimed_by_staff_id, created_at")
      .eq("restaurant_id", restaurantId)
      .is("resolved_at", null)
      .order("created_at", { ascending: false }),
    lite
      ? Promise.resolve({ data: null })
      : supabase
          .from("menu_categories")
          .select("id, name_en")
          .eq("restaurant_id", restaurantId)
          .eq("active", true)
          .order("sort_order", { ascending: true }),
    lite
      ? Promise.resolve({ data: null })
      : supabase
          .from("menu_items")
          .select("id, category_id, veg, name_en, price_paise, variants")
          .eq("restaurant_id", restaurantId)
          .eq("available", true)
          .order("name_en", { ascending: true }),
  ]);

  let settingsData = settingsRes.data as Record<string, unknown> | null;
  if (settingsRes.error && isMissingColumnError(settingsRes.error)) {
    const fallbackSettings = await supabase
      .from("restaurant_settings")
      .select("station_last_seen_at, require_table_pin, kitchen_mode")
      .eq("restaurant_id", restaurantId)
      .maybeSingle();
    settingsData = fallbackSettings.data as Record<string, unknown> | null;
  }

  const activeSessions = (activeSessionsRes.data ?? []) as Array<{
    id: string;
    table_id: string;
    state: TableState;
    table_pin: string | null;
    started_at: string;
  }>;
  const sessionByTableId = new Map(activeSessions.map((s) => [s.table_id, s]));
  const sessionIds = activeSessions.map((s) => s.id);

  const roundsBySession = new Map<string, StaffRoundDTO[]>();

  if (sessionIds.length > 0) {
    const [roundsRes, jobsRes] = await Promise.all([
      supabase
        .from("order_rounds")
        .select("id, session_id, round_no, status, created_at, confirmed_at")
        .eq("restaurant_id", restaurantId)
        .in("session_id", sessionIds)
        .neq("status", "draft")
        .order("round_no", { ascending: true }),
      supabase
        .from("print_jobs")
        .select(
          "id, session_id, round_id, status, is_reprint, error_message, payload, created_at, printed_at, manual_sent_at",
        )
        .eq("restaurant_id", restaurantId)
        .in("session_id", sessionIds)
        .order("created_at", { ascending: false }),
    ]);

    const roundRows = (roundsRes.data ?? []) as Array<{
      id: string;
      session_id: string;
      round_no: number;
      status: StaffRoundDTO["status"];
      created_at: string;
      confirmed_at: string | null;
    }>;

    const roundIds = roundRows.map((r) => r.id);
    const itemsByRound = new Map<string, StaffRoundDTO["items"]>();

    if (roundIds.length > 0) {
      const { data: itemRows } = await supabase
        .from("order_items")
        .select("id, round_id, menu_item_id, name_snapshot, qty, variant, notes")
        .eq("restaurant_id", restaurantId)
        .in("round_id", roundIds)
        .order("created_at", { ascending: true });

      for (const item of itemRows ?? []) {
        const list = itemsByRound.get(item.round_id) ?? [];
        list.push({
          id: item.id,
          menu_item_id: String(item.menu_item_id),
          name_snapshot: item.name_snapshot,
          qty: Number(item.qty),
          variant: item.variant ?? null,
          notes: item.notes ?? null,
        });
        itemsByRound.set(item.round_id, list);
      }
    }

    const latestJobByRound = new Map<string, PrintJobDTO>();
    for (const job of (jobsRes.data ?? []) as PrintJobDTO[]) {
      if (!latestJobByRound.has(job.round_id)) {
        latestJobByRound.set(job.round_id, job);
      }
    }

    for (const r of roundRows) {
      const list = roundsBySession.get(r.session_id) ?? [];
      list.push({
        id: r.id,
        round_no: r.round_no,
        status: r.status,
        created_at: r.created_at,
        confirmed_at: r.confirmed_at,
        items: itemsByRound.get(r.id) ?? [],
        latest_print_job: latestJobByRound.get(r.id) ?? null,
      });
      roundsBySession.set(r.session_id, list);
    }
  }

  const tableNumberById = new Map(
    (tablesRes.data ?? []).map((t) => [t.id, t.table_number]),
  );

  const tables: StaffTableDTO[] = (tablesRes.data ?? []).map((t) => {
    const sess = sessionByTableId.get(t.id);
    const rounds = sess ? (roundsBySession.get(sess.id) ?? []) : [];
    const state: TableState = sess?.state ?? "empty";
    return {
      id: t.id,
      table_number: t.table_number,
      label: t.label,
      session_id: sess?.id ?? null,
      state,
      derivedStatus: deriveTableStatus({ state }, rounds),
      table_pin: sess?.table_pin ?? null,
      started_at: sess?.started_at ?? null,
      rounds,
    };
  });

  const openAlerts: StaffOpenAlertDTO[] = (openAlertsRes.data ?? []).map(
    (a) => ({
      id: a.id,
      table_id: a.table_id,
      table_number: tableNumberById.get(a.table_id) ?? 0,
      type: a.type,
      claimed_by_staff_id: a.claimed_by_staff_id,
      created_at: a.created_at,
    }),
  );

  const stationLastSeenAt =
    (settingsData?.station_last_seen_at as string | null) ?? null;

  return {
    staff: {
      staffId: session.staffId,
      name: session.name,
      role: session.role,
      restaurantId: session.restaurantId,
      restaurantSlug: session.restaurantSlug,
      restaurantName: session.restaurantName,
    },
    requireTablePin: Boolean(settingsData?.require_table_pin ?? false),
    kitchenMode:
      settingsData?.kitchen_mode === "thermal_printer"
        ? "thermal_printer"
        : "screen_only",
    serviceMode:
      settingsData?.service_mode === "cafe_direct"
        ? "cafe_direct"
        : "waiter",
    kitchenQueueEtaEnabled: Boolean(
      settingsData?.kitchen_queue_eta_enabled ?? false,
    ),
    stationOffline: isStationOffline(stationLastSeenAt),
    stationLastSeenAt,
    openAlerts,
    tables,
    menuCategories: (categoriesRes.data ?? []) as StaffMenuCategoryDTO[],
    menuItems: ((menuItemsRes.data ?? []) as Array<Record<string, unknown>>).map(
      (m) => ({
        id: String(m.id),
        category_id: String(m.category_id),
        veg: m.veg !== false,
        name_en: String(m.name_en),
        price_paise: Number(m.price_paise ?? 0),
        variants: Array.isArray(m.variants)
          ? (m.variants as Array<{ name_en: string; price_paise: number }>)
          : [],
      }),
    ),
    realtimeStaffChannel: getStaffSyncChannel(restaurantId),
    ...(lite ? { lite: true } : {}),
  };
}
