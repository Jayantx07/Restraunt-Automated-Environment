import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isRemovalAuditAction } from "@/backend/lib/admin-data";

describe("Admin Live Board, Today, and Tables checks (Item 8)", () => {
  it("classifies removal, reduction, delete, and void audit actions for the removals filter", () => {
    expect(isRemovalAuditAction("item_removed")).toBe(true);
    expect(isRemovalAuditAction("item_reduced")).toBe(true);
    expect(isRemovalAuditAction("table_removed")).toBe(true);
    expect(isRemovalAuditAction("kot_void")).toBe(true);
    expect(isRemovalAuditAction("menu_item_deleted")).toBe(true);

    expect(isRemovalAuditAction("order_confirmed")).toBe(false);
    expect(isRemovalAuditAction("table_seated")).toBe(false);
  });

  it("includes serving waiter & removals filter on LiveBoardTab, metrics on TodayTab, and add/remove on TablesQrTab", () => {
    const liveBoard = fs.readFileSync(
      path.join(process.cwd(), "frontend/components/admin/LiveBoardTab.tsx"),
      "utf8",
    );
    expect(liveBoard).toContain("serving_waiter_name");
    expect(liveBoard).toContain("is_removal");

    const todayTab = fs.readFileSync(
      path.join(process.cwd(), "frontend/components/admin/TodayTab.tsx"),
      "utf8",
    );
    expect(todayTab).toContain("topDishes");
    expect(todayTab).toContain("offersUsed");
    expect(todayTab).toContain("averageRating");

    const tablesTab = fs.readFileSync(
      path.join(process.cwd(), "frontend/components/admin/TablesQrTab.tsx"),
      "utf8",
    );
    expect(tablesTab).toContain("/api/admin/tables");
    expect(tablesTab).toContain('method: "DELETE"');
  });

  it("defaults require_table_pin to false in guest-session and admin-data", () => {
    const guestSession = fs.readFileSync(
      path.join(process.cwd(), "backend/lib/guest-session.ts"),
      "utf8",
    );
    expect(guestSession).toContain("settings?.require_table_pin ?? false");

    const adminData = fs.readFileSync(
      path.join(process.cwd(), "backend/lib/admin-data.ts"),
      "utf8",
    );
    expect(adminData).toContain("settingsRes.data?.require_table_pin ?? false");
  });
});
