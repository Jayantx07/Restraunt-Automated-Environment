import type {
  KotTicketItem,
  KotTicketPayload,
} from "@/backend/lib/printing/printer-driver";

export interface RawOrderItemForKot {
  name_snapshot: string;
  qty: number;
  variant: string | null;
  addons_snapshot?: Array<{ name?: string }> | null;
  quick_requests?: string[] | null;
  notes?: string | null;
  menu_items?:
    | { veg?: boolean; name_hi?: string | null }
    | Array<{ veg?: boolean; name_hi?: string | null }>
    | null;
}

/**
 * Builds a kitchen ticket payload from round order items.
 * Intentionally omits all prices — kitchen tickets never show money.
 */
export function buildKotPayload(params: {
  restaurantName: string;
  tableNumber: number;
  tableLabel: string;
  roundNo: number;
  isReprint: boolean;
  waiterName?: string | null;
  createdAt?: string;
  items: RawOrderItemForKot[];
}): KotTicketPayload {
  const mappedItems: KotTicketItem[] = params.items.map((item) => {
    const menuMeta = Array.isArray(item.menu_items)
      ? item.menu_items[0]
      : item.menu_items;
    const addons = Array.isArray(item.addons_snapshot)
      ? item.addons_snapshot
          .map((a) => (typeof a?.name === "string" ? a.name : ""))
          .filter(Boolean)
      : [];

    return {
      name: item.name_snapshot,
      nameHi: menuMeta?.name_hi ?? null,
      qty: Number(item.qty),
      variant: item.variant ?? null,
      veg: menuMeta?.veg !== false,
      addons,
      quickRequests: Array.isArray(item.quick_requests)
        ? item.quick_requests
        : [],
      notes: item.notes ?? null,
    };
  });

  return {
    jobType: "kot",
    restaurantName: params.restaurantName,
    tableNumber: params.tableNumber,
    tableLabel: params.tableLabel,
    roundNo: params.roundNo,
    createdAt: params.createdAt ?? new Date().toISOString(),
    isReprint: params.isReprint,
    waiterName: params.waiterName ?? null,
    items: mappedItems,
  };
}

/**
 * Builds a VOID kitchen ticket payload when an item is removed or reduced
 * after its round was already confirmed/printed.
 */
export function buildVoidKotPayload(params: {
  restaurantName: string;
  tableNumber: number;
  tableLabel: string;
  roundNo: number;
  isReprint: boolean;
  waiterName?: string | null;
  reason: string;
  createdAt?: string;
  item: {
    name: string;
    nameHi?: string | null;
    qtyRemoved: number;
    variant: string | null;
    veg: boolean;
  };
}): KotTicketPayload {
  return {
    jobType: "void",
    voidReason: params.reason,
    restaurantName: params.restaurantName,
    tableNumber: params.tableNumber,
    tableLabel: params.tableLabel,
    roundNo: params.roundNo,
    createdAt: params.createdAt ?? new Date().toISOString(),
    isReprint: params.isReprint,
    waiterName: params.waiterName ?? null,
    items: [
      {
        name: params.item.name,
        nameHi: params.item.nameHi ?? null,
        qty: params.item.qtyRemoved,
        variant: params.item.variant,
        veg: params.item.veg,
        addons: [],
        quickRequests: [],
        notes: null,
      },
    ],
  };
}

export const STATION_OFFLINE_THRESHOLD_MS = 45_000;

export function isStationOffline(
  stationLastSeenAt: string | null,
  now: Date = new Date(),
): boolean {
  if (!stationLastSeenAt) return true;
  const seenMs = new Date(stationLastSeenAt).getTime();
  if (Number.isNaN(seenMs)) return true;
  return now.getTime() - seenMs > STATION_OFFLINE_THRESHOLD_MS;
}
