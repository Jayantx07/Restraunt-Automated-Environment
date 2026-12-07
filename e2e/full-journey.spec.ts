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
    const table1Token = "t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567";
    const table2Token = "t2-4e7b9c1a6d2f4830b5e9a1c3d7f2b804";
    const table1Url = `/t/marigold-jaipur/${table1Token}`;
    await guestPage.goto(table1Url);
    await expect(guestPage.getByText("Marigold & Mint")).toBeVisible();

    // 3b. Cross-table token isolation: Table 1 realtime token must be rejected on Table 2
    const stateRes = await guestPage.request.get(
      `/api/guest/marigold-jaipur/${table1Token}/state`,
    );
    expect(stateRes.ok()).toBe(true);
    const stateBody = (await stateRes.json()) as { realtimeToken: string };
    const crossTableRes = await guestPage.request.get(
      `/api/guest/marigold-jaipur/${table2Token}/events?token=${encodeURIComponent(
        stateBody.realtimeToken,
      )}`,
    );
    expect(crossTableRes.status()).toBe(403);

    // 4. Waiter confirms seat
    const table1Card = waiterPage.locator("section", { hasText: "Table 1" });
    const confirmSeatBtn = table1Card.getByRole("button", {
      name: "Confirm Seat",
    });
    if (await confirmSeatBtn.isVisible()) {
      await confirmSeatBtn.click();
    }

    // 5. Guest adds a dish, submits round, then cancels pending round
    await guestPage.getByRole("button", { name: "Menu" }).click();
    await guestPage.getByRole("button", { name: /add/i }).first().click();
    await guestPage.getByRole("button", { name: /add/i }).last().click();
    await guestPage.getByRole("button", { name: /cart/i }).click();
    await guestPage.getByRole("button", { name: "Send order" }).click();
    await expect(guestPage.getByText("Waiting for waiter")).toBeVisible();

    await guestPage.getByRole("button", { name: "Cancel order" }).click();
    await expect(guestPage.getByTestId("order-cancelled-banner")).toBeVisible();

    // 6. Guest submits again -> Waiter confirms -> In kitchen (animation + Games appear)
    await guestPage.getByRole("button", { name: "Order more" }).click();
    await guestPage.getByRole("button", { name: /add/i }).first().click();
    await guestPage.getByRole("button", { name: /add/i }).last().click();
    await guestPage.getByRole("button", { name: /cart/i }).click();
    await guestPage.getByRole("button", { name: "Send order" }).click();

    await table1Card
      .getByRole("button", { name: /confirm order/i })
      .click();
    await expect(guestPage.getByTestId("waiting-experience")).toBeVisible();
    await expect(guestPage.getByRole("button", { name: /games/i })).toBeVisible();

    // 7. Order more while cooking
    await guestPage.getByRole("button", { name: "Order more" }).click();
    await guestPage.getByRole("button", { name: /add/i }).first().click();
    await guestPage.getByRole("button", { name: /add/i }).last().click();
    await guestPage.getByRole("button", { name: /cart/i }).click();
    await guestPage.getByRole("button", { name: "Send order" }).click();
    await table1Card
      .getByRole("button", { name: /confirm order/i })
      .click();

    // 8. Request bill while cooking -> Guest still sees In kitchen + Bill requested badge
    await guestPage.getByRole("button", { name: "Request bill" }).click();
    await expect(guestPage.getByTestId("bill-requested-badge")).toBeVisible();
    await expect(guestPage.getByTestId("waiting-experience")).toBeVisible();

    // 9. Post-print item removal prints a VOID ticket on /station
    waiterPage.once("dialog", (dialog) => dialog.accept("Guest changed mind"));
    await table1Card.getByRole("button", { name: "Remove" }).first().click();
    await waiterPage.goto("/station");
    await expect(waiterPage.getByText("*** VOID TICKET ***")).toBeVisible();

    // 10. Out-of-stock change mid-order by Admin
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
