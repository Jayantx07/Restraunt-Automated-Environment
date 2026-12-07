/**
 * Staff alert claiming, manager escalation, and scan timeout rules.
 */

export const ALERT_TYPES = [
  "scan",
  "order_pending",
  "ring",
  "bill_requested",
] as const;

export type AlertType = (typeof ALERT_TYPES)[number];

export interface StaffAlertRecord {
  id: string;
  type: AlertType;
  createdAt: Date;
  claimedByStaffId: string | null;
  claimedAt: Date | null;
  resolvedAt: Date | null;
}

export type ClaimAlertResult =
  | { ok: true; claimedByStaffId: string; claimedAt: Date }
  | { ok: false; reason: string };

export function claimAlert(
  alert: StaffAlertRecord,
  staffId: string,
  now: Date = new Date(),
): ClaimAlertResult {
  if (alert.resolvedAt !== null) {
    return { ok: false, reason: "Alert is already resolved." };
  }
  if (alert.claimedByStaffId !== null && alert.claimedByStaffId !== staffId) {
    return {
      ok: false,
      reason: "Alert is already claimed by another staff member.",
    };
  }
  return {
    ok: true,
    claimedByStaffId: staffId,
    claimedAt: alert.claimedAt ?? now,
  };
}

/**
 * Unclaimed alerts escalate to manager after restaurant setting (default 2 minutes).
 */
export function shouldEscalateAlert(
  alert: StaffAlertRecord,
  now: Date,
  escalationMinutes = 2,
): boolean {
  if (alert.resolvedAt !== null || alert.claimedByStaffId !== null) {
    return false;
  }
  const elapsedMs = now.getTime() - alert.createdAt.getTime();
  return elapsedMs >= escalationMinutes * 60_000;
}

/**
 * A scanned table with no waiter action returns to empty after restaurant setting (default 10 minutes).
 */
export function shouldExpireScan(
  scannedAt: Date,
  now: Date,
  scanTimeoutMinutes = 10,
): boolean {
  const elapsedMs = now.getTime() - scannedAt.getTime();
  return elapsedMs >= scanTimeoutMinutes * 60_000;
}
