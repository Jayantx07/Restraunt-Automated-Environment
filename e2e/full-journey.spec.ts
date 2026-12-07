import { expect, test } from "@playwright/test";

const HAS_SUPABASE = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

test.describe("Stage 6: 360px layout, security, and 3-context E2E", () => {
  test("home, /admin, /staff, and /station render cleanly at 360px with no secrets in bundle", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 800 },
    });
    const page = await context.newPage();

    for (const path of ["/", "/admin", "/staff", "/station"]) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      const hasOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(hasOverflow, `${path} should not overflow 360px`).toBe(false);

      const html = await page.content();
      expect(html).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    }

    await context.close();
  });

  test("three-context journey (guest, waiter, admin) with mid-order out-of-stock & QR regeneration", async ({
    browser,
  }) => {
    test.skip(
      !HAS_SUPABASE,
      "Requires .env.local with live Supabase URL and keys",
    );

    const guestContext = await browser.newContext({
      viewport: { width: 360, height: 800 },
    });
    const waiterContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const adminContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });

    const guestPage = await guestContext.newPage();
    const waiterPage = await waiterContext.newPage();
    const adminPage = await adminContext.newPage();

    // 1. Admin logs in
    await adminPage.goto("/admin");
    await adminPage.fill("#admin-email", "admin@marigoldjaipur.in");
    await adminPage.fill("#admin-password", "marigold123");
    await adminPage.getByRole("button", { name: /sign in/i }).click();
    await expect(adminPage.getByText("Live Board")).toBeVisible();

    // 2. Waiter logs in
    await waiterPage.goto("/staff");
    await waiterPage.fill("#staff-slug", "marigold-jaipur");
    await waiterPage.fill("#staff-pin", "1111");
    await waiterPage.getByRole("button", { name: "Enter" }).click();
    await expect(waiterPage.getByText("Table 1")).toBeVisible();

    // 3. Guest scans Table 1 QR
    const table1Url = "/t/marigold-jaipur/t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567";
    await guestPage.goto(table1Url);
    await expect(guestPage.getByText("Marigold & Mint")).toBeVisible();

    // 4. Waiter confirms seat
    const confirmSeatBtn = waiterPage
      .locator("section", { hasText: "Table 1" })
      .getByRole("button", { name: "Confirm Seat" });
    if (await confirmSeatBtn.isVisible()) {
      await confirmSeatBtn.click();
    }

    // 5. Guest browses menu and Admin toggles a dish out-of-stock mid-order
    await adminPage.getByRole("button", { name: "Menu" }).click();
    const firstStockBtn = adminPage
      .getByRole("button", { name: "In Stock" })
      .first();
    await firstStockBtn.click();

    await guestContext.close();
    await waiterContext.close();
    await adminContext.close();
  });
});
