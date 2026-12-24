/**
 * Pure kitchen batch queue & deduplicated ETA calculation.
 *
 * Single-container rule:
 * If multiple tables or quantities order the exact same dish (`menuItemId`) while it
 * is active (`confirmed`) in the kitchen queue, that dish's prep time is counted
 * ONCE (cooked together in one batch/container), not multiplied per order or qty.
 *
 * Live countdown rule:
 * Each unique active dish batch tracks the earliest `confirmedAt` timestamp among
 * unready rounds in the relevant queue slice, subtracting elapsed cooking time so
 * the guest's estimated wait time updates live as dishes cook.
 */

export interface KitchenQueueItemInput {
  menuItemId: string;
  name: string;
  qty: number;
  prepTimeMinutes: number;
  confirmedAt: string | Date;
  roundId: string;
  sessionId: string;
  tableNumber: number;
}

export interface KitchenDishBatch {
  menuItemId: string;
  name: string;
  totalQty: number;
  prepTimeMinutes: number;
  remainingMinutes: number;
  earliestConfirmedAt: string;
  tableNumbers: number[];
}

export interface GuestQueueEtaResult {
  estimatedMinutes: number | null;
  aheadOrdersCount: number;
  uniqueDishesCount: number;
  batches: KitchenDishBatch[];
}

function toValidMs(value: string | Date): number {
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function sanitizePrepMinutes(val: number): number {
  if (!Number.isFinite(val) || val < 1) return 10;
  return Math.min(180, Math.round(val));
}

/**
 * Computes grouped unique dish batches across a list of active kitchen items.
 */
export function buildKitchenDishBatches(
  activeItems: ReadonlyArray<KitchenQueueItemInput>,
  now: Date = new Date(),
): KitchenDishBatch[] {
  const nowMs = now.getTime();
  const byDish = new Map<
    string,
    {
      menuItemId: string;
      name: string;
      totalQty: number;
      prepTimeMinutes: number;
      earliestMs: number;
      earliestIso: string;
      tableSet: Set<number>;
    }
  >();

  for (const item of activeItems) {
    const confirmedMs = toValidMs(item.confirmedAt) || nowMs;
    const confirmedIso = new Date(confirmedMs).toISOString();
    const prep = sanitizePrepMinutes(item.prepTimeMinutes);
    const existing = byDish.get(item.menuItemId);

    if (!existing) {
      byDish.set(item.menuItemId, {
        menuItemId: item.menuItemId,
        name: item.name,
        totalQty: Math.max(1, Math.round(item.qty)),
        prepTimeMinutes: prep,
        earliestMs: confirmedMs,
        earliestIso: confirmedIso,
        tableSet: new Set([item.tableNumber]),
      });
    } else {
      existing.totalQty += Math.max(1, Math.round(item.qty));
      if (prep > existing.prepTimeMinutes) {
        existing.prepTimeMinutes = prep;
      }
      if (confirmedMs < existing.earliestMs) {
        existing.earliestMs = confirmedMs;
        existing.earliestIso = confirmedIso;
      }
      existing.tableSet.add(item.tableNumber);
    }
  }

  return Array.from(byDish.values())
    .map((entry) => {
      const elapsedMinutes = Math.max(0, (nowMs - entry.earliestMs) / 60_000);
      const remainingMinutes = Math.max(
        1,
        Math.ceil(entry.prepTimeMinutes - elapsedMinutes),
      );
      return {
        menuItemId: entry.menuItemId,
        name: entry.name,
        totalQty: entry.totalQty,
        prepTimeMinutes: entry.prepTimeMinutes,
        remainingMinutes,
        earliestConfirmedAt: entry.earliestIso,
        tableNumbers: Array.from(entry.tableSet).sort((a, b) => a - b),
      };
    })
    .sort((a, b) =>
      a.earliestConfirmedAt.localeCompare(b.earliestConfirmedAt),
    );
}

/**
 * Calculates the estimated preparation time for a specific guest table session.
 * Only counts active `confirmed` items that entered the kitchen up to and including
 * the guest's latest confirmed round (so future orders from later tables never inflate
 * an earlier customer's estimate).
 */
export function calculateGuestQueueEta(
  allActiveItems: ReadonlyArray<KitchenQueueItemInput>,
  targetSessionId: string,
  now: Date = new Date(),
): GuestQueueEtaResult {
  const sessionItems = allActiveItems.filter(
    (item) => item.sessionId === targetSessionId,
  );
  if (sessionItems.length === 0) {
    return {
      estimatedMinutes: null,
      aheadOrdersCount: 0,
      uniqueDishesCount: 0,
      batches: [],
    };
  }

  let cutoffMs = 0;
  for (const item of sessionItems) {
    const ms = toValidMs(item.confirmedAt);
    if (ms > cutoffMs) cutoffMs = ms;
  }

  const queueSlice = allActiveItems.filter(
    (item) =>
      item.sessionId === targetSessionId ||
      toValidMs(item.confirmedAt) <= cutoffMs,
  );

  const aheadRounds = new Set<string>();
  for (const item of queueSlice) {
    if (item.sessionId !== targetSessionId) {
      aheadRounds.add(item.roundId);
    }
  }

  const batches = buildKitchenDishBatches(queueSlice, now);
  const estimatedMinutes = batches.reduce(
    (sum, batch) => sum + batch.remainingMinutes,
    0,
  );

  return {
    estimatedMinutes,
    aheadOrdersCount: aheadRounds.size,
    uniqueDishesCount: batches.length,
    batches,
  };
}
