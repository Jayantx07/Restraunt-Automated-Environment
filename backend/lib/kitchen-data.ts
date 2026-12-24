import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildKitchenDishBatches,
  type KitchenDishBatch,
  type KitchenQueueItemInput,
} from "@/backend/domain/kitchen-queue";
import type { KitchenMode, ServiceMode } from "@/backend/domain/schemas";
import { getStaffSyncChannel } from "@/backend/lib/realtime-broadcast";
import { isMissingColumnError } from "@/backend/lib/schema-compat";

export interface KitchenRoundItemDTO {
  id: string;
  menu_item_id: string;
  name_snapshot: string;
  qty: number;
  variant: string | null;
  quick_requests: string[];
  notes: string | null;
  veg: boolean;
  prep_time_minutes: number;
  added_by: "guest" | "waiter";
  guest_name: string | null;
}

export interface KitchenOrderCardDTO {
  round_id: string;
  round_no: number;
  status: "confirmed" | "served";
  session_id: string;
  table_id: string;
  table_number: number;
  table_label: string;
  confirmed_at: string;
  served_at: string | null;
  estimated_minutes: number;
  items: KitchenRoundItemDTO[];
}

export interface KitchenBoardBootstrap {
  restaurant: {
    id: string;
    slug: string;
    name: string;
  };
  actor: {
    name: string;
    role: "waiter" | "admin";
  };
  kitchenMode: KitchenMode;
  serviceMode: ServiceMode;
  kitchenQueueEtaEnabled: boolean;
  activeOrders: KitchenOrderCardDTO[];
  recentlyReadyOrders: KitchenOrderCardDTO[];
  batches: KitchenDishBatch[];
  realtimeStaffChannel: string;
}

export async function loadKitchenBoardData(
  supabase: SupabaseClient,
  params: {
    restaurantId: string;
    restaurantSlug: string;
    restaurantName: string;
    actorName: string;
    actorRole: "waiter" | "admin";
  },
): Promise<KitchenBoardBootstrap> {
  const { restaurantId } = params;
  const now = new Date();

  const [settingsRes, sessionsRes] = await Promise.all([
    supabase
      .from("restaurant_settings")
      .select("kitchen_mode, service_mode, kitchen_queue_eta_enabled")
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    supabase
      .from("table_sessions")
      .select("id, table_id, dining_tables!inner(table_number, label)")
      .eq("restaurant_id", restaurantId)
      .is("closed_at", null),
  ]);

  let settingsData = settingsRes.data as Record<string, unknown> | null;
  if (settingsRes.error && isMissingColumnError(settingsRes.error)) {
    const fb = await supabase
      .from("restaurant_settings")
      .select("kitchen_mode")
      .eq("restaurant_id", restaurantId)
      .maybeSingle();
    settingsData = fb.data as Record<string, unknown> | null;
  }

  const sessionRows = (sessionsRes.data ?? []) as Array<{
    id: string;
    table_id: string;
    dining_tables:
      | { table_number: number; label: string }
      | Array<{ table_number: number; label: string }>;
  }>;

  const sessionMetaById = new Map<
    string,
    { tableId: string; tableNumber: number; tableLabel: string }
  >();
  for (const s of sessionRows) {
    const tbl = Array.isArray(s.dining_tables)
      ? s.dining_tables[0]
      : s.dining_tables;
    if (tbl) {
      sessionMetaById.set(s.id, {
        tableId: s.table_id,
        tableNumber: Number(tbl.table_number),
        tableLabel: String(tbl.label),
      });
    }
  }

  const sessionIds = Array.from(sessionMetaById.keys());
  const activeOrders: KitchenOrderCardDTO[] = [];
  const recentlyReadyOrders: KitchenOrderCardDTO[] = [];
  const queueInputs: KitchenQueueItemInput[] = [];

  if (sessionIds.length > 0) {
    const { data: roundsRaw } = await supabase
      .from("order_rounds")
      .select("id, session_id, round_no, status, created_at, confirmed_at, served_at")
      .eq("restaurant_id", restaurantId)
      .in("session_id", sessionIds)
      .in("status", ["confirmed", "served"])
      .order("confirmed_at", { ascending: true });

    const roundRows = (roundsRaw ?? []) as Array<{
      id: string;
      session_id: string;
      round_no: number;
      status: "confirmed" | "served";
      created_at: string;
      confirmed_at: string | null;
      served_at: string | null;
    }>;

    const roundIds = roundRows.map((r) => r.id);
    const itemsByRound = new Map<string, KitchenRoundItemDTO[]>();

    if (roundIds.length > 0) {
      const { data: initialItemsRaw, error: itemsErr } = await supabase
        .from("order_items")
        .select(
          "id, round_id, menu_item_id, name_snapshot, qty, variant, quick_requests, notes, added_by, guest_name, prep_time_minutes_snapshot, menu_items(veg, prep_time_minutes)",
        )
        .eq("restaurant_id", restaurantId)
        .in("round_id", roundIds)
        .order("created_at", { ascending: true });

      let itemsRaw = initialItemsRaw;
      if (itemsErr && isMissingColumnError(itemsErr)) {
        const fbItems = await supabase
          .from("order_items")
          .select(
            "id, round_id, menu_item_id, name_snapshot, qty, variant, quick_requests, notes, added_by, guest_name, menu_items(veg)",
          )
          .eq("restaurant_id", restaurantId)
          .in("round_id", roundIds)
          .order("created_at", { ascending: true });
        itemsRaw = fbItems.data as typeof itemsRaw;
      }

      for (const row of (itemsRaw ?? []) as Array<Record<string, unknown>>) {
        const menuMeta = Array.isArray(row.menu_items)
          ? (row.menu_items[0] as Record<string, unknown> | undefined)
          : (row.menu_items as Record<string, unknown> | null);

        const prep = Number(
          row.prep_time_minutes_snapshot ??
            menuMeta?.prep_time_minutes ??
            10,
        );
        const list = itemsByRound.get(String(row.round_id)) ?? [];
        list.push({
          id: String(row.id),
          menu_item_id: String(row.menu_item_id),
          name_snapshot: String(row.name_snapshot),
          qty: Number(row.qty ?? 1),
          variant: row.variant ? String(row.variant) : null,
          quick_requests: Array.isArray(row.quick_requests)
            ? (row.quick_requests as string[])
            : [],
          notes: row.notes ? String(row.notes) : null,
          veg: menuMeta?.veg !== false,
          prep_time_minutes: Number.isFinite(prep) && prep >= 1 ? prep : 10,
          added_by: row.added_by === "waiter" ? "waiter" : "guest",
          guest_name: row.guest_name ? String(row.guest_name) : null,
        });
        itemsByRound.set(String(row.round_id), list);
      }
    }

    for (const r of roundRows) {
      const tbl = sessionMetaById.get(r.session_id);
      const items = itemsByRound.get(r.id) ?? [];
      if (!tbl || items.length === 0) continue;

      const confirmedAt = r.confirmed_at ?? r.created_at;
      const card: KitchenOrderCardDTO = {
        round_id: r.id,
        round_no: r.round_no,
        status: r.status,
        session_id: r.session_id,
        table_id: tbl.tableId,
        table_number: tbl.tableNumber,
        table_label: tbl.tableLabel,
        confirmed_at: confirmedAt,
        served_at: r.served_at,
        estimated_minutes: 0,
        items,
      };

      if (r.status === "confirmed") {
        const seenDishesInRound = new Set<string>();
        let roundUniqueMinutes = 0;
        for (const item of items) {
          queueInputs.push({
            menuItemId: item.menu_item_id,
            name: item.name_snapshot,
            qty: item.qty,
            prepTimeMinutes: item.prep_time_minutes,
            confirmedAt,
            roundId: r.id,
            sessionId: r.session_id,
            tableNumber: tbl.tableNumber,
          });
          if (!seenDishesInRound.has(item.menu_item_id)) {
            seenDishesInRound.add(item.menu_item_id);
            const elapsedMin = Math.max(
              0,
              (now.getTime() - new Date(confirmedAt).getTime()) / 60_000,
            );
            roundUniqueMinutes += Math.max(
              1,
              Math.ceil(item.prep_time_minutes - elapsedMin),
            );
          }
        }
        card.estimated_minutes = roundUniqueMinutes;
        activeOrders.push(card);
      } else {
        recentlyReadyOrders.push(card);
      }
    }
  }

  recentlyReadyOrders.sort((a, b) =>
    (b.served_at ?? b.confirmed_at).localeCompare(
      a.served_at ?? a.confirmed_at,
    ),
  );

  return {
    restaurant: {
      id: restaurantId,
      slug: params.restaurantSlug,
      name: params.restaurantName,
    },
    actor: {
      name: params.actorName,
      role: params.actorRole,
    },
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
    activeOrders,
    recentlyReadyOrders: recentlyReadyOrders.slice(0, 12),
    batches: buildKitchenDishBatches(queueInputs, now),
    realtimeStaffChannel: getStaffSyncChannel(restaurantId),
  };
}
