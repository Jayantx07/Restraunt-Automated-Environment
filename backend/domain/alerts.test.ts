import { describe, expect, it } from "vitest";
import {
  claimAlert,
  shouldEscalateAlert,
  shouldExpireScan,
  type StaffAlertRecord,
} from "@/backend/domain/alerts";

const baseTime = new Date("2026-12-07T13:00:00Z");

function makeAlert(overrides: Partial<StaffAlertRecord> = {}): StaffAlertRecord {
  return {
    id: "alert-1",
    type: "ring",
    createdAt: baseTime,
    claimedByStaffId: null,
    claimedAt: null,
    resolvedAt: null,
    ...overrides,
  };
}

describe("claimAlert", () => {
  it("allows claiming an unclaimed alert and is idempotent for same waiter", () => {
    const alert = makeAlert();
    const first = claimAlert(alert, "waiter-1", baseTime);
    expect(first.ok).toBe(true);

    const claimed = makeAlert({ claimedByStaffId: "waiter-1", claimedAt: baseTime });
    expect(claimAlert(claimed, "waiter-1", baseTime).ok).toBe(true);
    expect(claimAlert(claimed, "waiter-2", baseTime).ok).toBe(false);
  });

  it("rejects claiming a resolved alert", () => {
    const resolved = makeAlert({ resolvedAt: baseTime });
    expect(claimAlert(resolved, "waiter-1", baseTime).ok).toBe(false);
  });
});

describe("shouldEscalateAlert", () => {
  it("escalates unclaimed unresolved alert at or past 2 minutes", () => {
    const alert = makeAlert();
    expect(
      shouldEscalateAlert(alert, new Date(baseTime.getTime() + 119_000), 2),
    ).toBe(false);
    expect(
      shouldEscalateAlert(alert, new Date(baseTime.getTime() + 120_000), 2),
    ).toBe(true);
  });

  it("does not escalate claimed or resolved alerts", () => {
    const claimed = makeAlert({ claimedByStaffId: "waiter-1", claimedAt: baseTime });
    expect(
      shouldEscalateAlert(claimed, new Date(baseTime.getTime() + 300_000), 2),
    ).toBe(false);
  });
});

describe("shouldExpireScan", () => {
  it("expires scan at or past 10 minutes by default", () => {
    expect(
      shouldExpireScan(baseTime, new Date(baseTime.getTime() + 9 * 60_000)),
    ).toBe(false);
    expect(
      shouldExpireScan(baseTime, new Date(baseTime.getTime() + 10 * 60_000)),
    ).toBe(true);
  });
});
