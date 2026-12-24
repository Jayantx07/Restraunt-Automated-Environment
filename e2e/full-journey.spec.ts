import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import QRCode from "qrcode";

const HAS_SUPABASE = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const TABLE_1_TOKEN = "t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567";
const TABLE_2_TOKEN = "t2-4e7b9c1a6d2f4830b5e9a1c3d7f2b804";

async function ensureMarigoldE2ESeed() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return;

  const sb = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Ensure restaurant + admin exist
  let { data: rest } = await sb
    .from("restaurants")
    .select("id")
    .eq("slug", "marigold-jaipur")
    .maybeSingle();

  if (!rest) {
    const { data: created, error: createErr } = await sb.rpc(
      "create_restaurant_with_admin",
      {
        p_name: "Marigold & Mint",
        p_slug: "marigold-jaipur",
        p_city: "Jaipur",
        p_admin_name: "Rohan Khandelwal",
        p_admin_email: "admin@marigoldjaipur.in",
        p_admin_password: "marigold123",
      },
    );
    if (createErr || !Array.isArray(created) || !created[0]) {
      throw new Error(
        `Failed to seed marigold-jaipur: ${createErr?.message ?? "unknown"}`,
      );
    }
    rest = { id: (created[0] as { restaurant_id: string }).restaurant_id };
  }

  const restaurantId = rest.id as string;

  // 2. Ensure waiter Aarav (or deterministic first waiter) with PIN 1111 exists
  const { data: existingWaiters } = await sb
    .from("staff")
    .select("id, active")
    .eq("restaurant_id", restaurantId)
    .eq("role", "waiter")
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  const candidates = existingWaiters ?? [];
  let pinAssigned = false;
  let lastPinError: string | null = null;

  for (const candidate of candidates) {
    const { error: pinErr } = await sb.rpc("set_staff_pin", {
      p_staff_id: candidate.id,
      p_restaurant_id: restaurantId,
      p_pin: "1111",
    });
    if (!pinErr) {
      if (!candidate.active) {
        await sb.from("staff").update({ active: true }).eq("id", candidate.id);
      }
      pinAssigned = true;
      break;
    }
    lastPinError = pinErr.message;
  }

  if (!pinAssigned && candidates.length === 0) {
    const { data: insertedWaiter, error: waiterErr } = await sb
      .from("staff")
      .insert({
        restaurant_id: restaurantId,
        name: "Aarav Sharma",
        role: "waiter",
        active: true,
      })
      .select("id")
      .single();
    if (waiterErr || !insertedWaiter) {
      throw new Error(`Failed to seed waiter: ${waiterErr?.message ?? "unknown"}`);
    }
    const { error: pinErr } = await sb.rpc("set_staff_pin", {
      p_staff_id: insertedWaiter.id,
      p_restaurant_id: restaurantId,
      p_pin: "1111",
    });
    if (pinErr) {
      lastPinError = pinErr.message;
    } else {
      pinAssigned = true;
    }
  }

  if (!pinAssigned) {
    throw new Error(`Failed to set waiter PIN: ${lastPinError ?? "unknown"}`);
  }

  // 3. Clean transient sessions/alerts/print_jobs for marigold-jaipur
  await sb.from("print_jobs").delete().eq("restaurant_id", restaurantId);
  await sb.from("staff_alerts").delete().eq("restaurant_id", restaurantId);
  await sb.from("table_sessions").delete().eq("restaurant_id", restaurantId);

  // 4. Ensure Table 1 & Table 2 exist with deterministic tokens and empty state
  for (const [num, token] of [
    [1, TABLE_1_TOKEN],
    [2, TABLE_2_TOKEN],
  ] as const) {
    const { data: existingTable } = await sb
      .from("dining_tables")
      .select("id")
      .eq("restaurant_id", restaurantId)
      .eq("table_number", num)
      .maybeSingle();

    if (existingTable) {
      const { error: updErr } = await sb
        .from("dining_tables")
        .update({
          label: `Table ${num}`,
          qr_token: token,
          active: true,
        })
        .eq("id", existingTable.id);
      if (updErr) {
        throw new Error(`Failed to update Table ${num}: ${updErr.message}`);
      }
    } else {
      const { error: insErr } = await sb.from("dining_tables").insert({
        restaurant_id: restaurantId,
        table_number: num,
        label: `Table ${num}`,
        qr_token: token,
        active: true,
      });
      if (insErr) {
        throw new Error(`Failed to insert Table ${num}: ${insErr.message}`);
      }
    }
  }

  // 5. Ensure 1 Starters category and at least 2 available menu items exist
  const { data: existingCats } = await sb
    .from("menu_categories")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .order("sort_order", { ascending: true });

  let catId = existingCats?.[0]?.id as string | undefined;
  if (!catId) {
    const { data: cat, error: catErr } = await sb
      .from("menu_categories")
      .insert({
        restaurant_id: restaurantId,
        name_en: "Starters",
        name_hi: "शुरुआत",
        sort_order: 1,
      })
      .select("id")
      .single();
    if (catErr || !cat) {
      throw new Error(`Failed to seed category: ${catErr?.message ?? "unknown"}`);
    }
    catId = cat.id as string;
  } else if (existingCats && existingCats.length > 1) {
    const extraIds = existingCats.slice(1).map((c) => c.id as string);
    await sb.from("menu_categories").delete().in("id", extraIds);
  }

  const { data: existingItems } = await sb
    .from("menu_items")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .limit(2);

  if (!existingItems || existingItems.length < 2) {
    const { error: itemsErr } = await sb.from("menu_items").insert([
      {
        restaurant_id: restaurantId,
        category_id: catId,
        veg: true,
        name_en: "Paneer Tikka",
        name_hi: "पनीर टिक्का",
        description: "Char-grilled cottage cheese",
        price_paise: 28000,
        available: true,
        sort_order: 1,
      },
      {
        restaurant_id: restaurantId,
        category_id: catId,
        veg: true,
        name_en: "Dal Makhani",
        name_hi: "दाल मखनी",
        description: "Slow-cooked black lentils",
        price_paise: 24000,
        available: true,
        sort_order: 2,
      },
    ]);
    if (itemsErr) {
      throw new Error(`Failed to seed menu items: ${itemsErr.message}`);
    }
  } else {
    const { error: updItemsErr } = await sb
      .from("menu_items")
      .update({ available: true })
      .eq("restaurant_id", restaurantId);
    if (updItemsErr) {
      throw new Error(`Failed to reset menu items: ${updItemsErr.message}`);
    }
  }
}

test.describe("Stage 6: 360px layout, security, and 3-context E2E", () => {
  test("home, /scan, /admin, /staff, and /station render cleanly at 360px with no secrets in bundle", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 800 },
    });
    const page = await context.newPage();

    for (const path of ["/", "/scan", "/admin", "/staff", "/station"]) {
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

    // Verify /scan offers live camera start + native photo capture without manual link entry,
    // reports HTTPS guidance on insecure HTTP, and decodes an uploaded QR photo straight to /t/...
    await page.addInitScript(() => {
      Object.defineProperty(window, "isSecureContext", {
        configurable: true,
        get: () => false,
      });
    });
    await page.goto("/scan", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("button", { name: "Start QR Camera" }),
    ).toBeVisible();
    await expect(page.getByText("Scan via Camera Photo")).toBeVisible();
    await expect(page.locator('#qr-photo-capture[capture="environment"]')).toHaveCount(1);
    await expect(page.getByText("Enter Table QR Link Manually")).toHaveCount(0);
    await expect(page.locator('input[type="text"]')).toHaveCount(0);

    await page.getByRole("button", { name: "Start QR Camera" }).click();
    await expect(
      page.getByText(/Live camera video requires an HTTPS URL/i),
    ).toBeVisible();

    const qrBuffer = await QRCode.toBuffer(
      "http://192.168.5.196:3000/t/marigold-jaipur/t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567",
      {
        width: 480,
        margin: 4,
        errorCorrectionLevel: "M",
        color: { dark: "#000000", light: "#ffffff" },
      },
    );
    await page.locator("#qr-photo-capture").setInputFiles({
      name: "table-1-qr.png",
      mimeType: "image/png",
      buffer: qrBuffer,
    });
    await page.waitForURL(
      /\/t\/marigold-jaipur\/t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567$/,
      { timeout: 20_000 },
    );

    await context.close();
  });

  test("three-context journey (guest, waiter, admin) with mid-order out-of-stock & QR regeneration", async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    test.skip(
      !HAS_SUPABASE,
      "Requires .env.local with live Supabase URL and keys",
    );

    await ensureMarigoldE2ESeed();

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
    await expect(
      adminPage.getByRole("button", { name: "Live Board" }),
    ).toBeVisible({ timeout: 15_000 });

    // 2. Waiter logs in
    await waiterPage.goto("/staff");
    await waiterPage.fill("#staff-slug", "marigold-jaipur");
    await waiterPage.fill("#staff-pin", "1111");
    await waiterPage.getByRole("button", { name: "Enter" }).click();
    await expect(
      waiterPage.getByRole("heading", { name: "Table 1" }),
    ).toBeVisible({ timeout: 15_000 });

    // 3. Guest scans Table 1 QR (with saved localStorage guest profile to verify zero hydration mismatch)
    const guestHydrationErrors: string[] = [];
    guestPage.on("pageerror", (err) => {
      if (/hydration|did not match/i.test(err.message)) {
        guestHydrationErrors.push(err.message);
      }
    });
    guestPage.on("console", (msg) => {
      if (msg.type() === "error" && /hydration|did not match/i.test(msg.text())) {
        guestHydrationErrors.push(msg.text());
      }
    });
    await guestPage.addInitScript(() => {
      window.localStorage.setItem("smart_dining_guest_name", "Jayant Kumar");
      window.localStorage.setItem(
        "smart_dining_recent_searches",
        JSON.stringify(["Kulhad Chai", "Masala Dosa"]),
      );
    });

    const table1Token = "t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567";
    const table2Token = "t2-4e7b9c1a6d2f4830b5e9a1c3d7f2b804";
    const table1Url = `/t/marigold-jaipur/${table1Token}`;
    await guestPage.goto(table1Url);
    await expect(
      guestPage.getByRole("heading", { name: "Marigold & Mint" }).first(),
    ).toBeVisible();
    await expect(guestPage.getByText("Hi, Jayant Kumar")).toBeVisible();
    await expect(guestPage.getByText("JA", { exact: true })).toBeVisible();
    expect(guestHydrationErrors).toEqual([]);

    // 3b. Cross-table token isolation: Table 1 realtime token must be rejected on Table 2
    const stateRes = await guestPage.request.get(
      `/api/guest/marigold-jaipur/${table1Token}/state`,
    );
    expect(stateRes.ok()).toBe(true);
    const stateBody = (await stateRes.json()) as { realtimeToken: string };
    // Ensure Table 2 also has an active session so token verification (403) is exercised
    const table2StateRes = await guestPage.request.get(
      `/api/guest/marigold-jaipur/${table2Token}/state`,
    );
    expect(table2StateRes.ok()).toBe(true);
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
      const seatRes = waiterPage.waitForResponse(
        (res) => res.url().includes("/action") && res.request().method() === "POST",
      );
      await confirmSeatBtn.click();
      expect((await seatRes).ok()).toBe(true);
    }

    // 5. Guest adds a dish, submits round, then cancels pending round
    await guestPage.getByRole("button", { name: "Browse menu" }).click();
    await guestPage.getByRole("button", { name: "+ Add" }).first().click();
    const firstAddDialogBtn = guestPage
      .getByRole("dialog")
      .getByRole("button", { name: /add/i });
    await expect(firstAddDialogBtn).toBeEnabled({ timeout: 25_000 });
    await firstAddDialogBtn.click();
    await guestPage.getByRole("button", { name: "Open cart" }).click();
    await guestPage.getByRole("button", { name: "Send order" }).click();
    await expect(
      guestPage.getByText("Waiting for waiter"),
    ).toBeVisible({ timeout: 20_000 });

    await guestPage.getByRole("button", { name: "Cancel order" }).click();
    await expect(
      guestPage.getByTestId("order-cancelled-banner"),
    ).toBeVisible({ timeout: 30_000 });

    // 6. Guest submits again -> Waiter confirms -> In kitchen (animation + Games appear)
    await guestPage.getByRole("button", { name: "Order more" }).click();
    await guestPage.getByRole("button", { name: "+ Add" }).first().click();
    await guestPage
      .getByRole("dialog")
      .getByRole("button", { name: /add/i })
      .click();
    await guestPage.getByRole("button", { name: "Open cart" }).click();
    await guestPage.getByRole("button", { name: "Send order" }).click();
    await expect(
      guestPage.getByText("Waiting for waiter"),
    ).toBeVisible({ timeout: 20_000 });

    await table1Card
      .getByRole("button", { name: /confirm order/i })
      .click();
    await expect(
      waiterPage.getByText(/confirmed & KOT queued/i),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      guestPage.getByTestId("waiting-experience"),
    ).toBeVisible({ timeout: 25_000 });
    await expect(guestPage.getByTestId("arcade-header-button")).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      guestPage
        .getByTestId("waiting-experience")
        .getByRole("button", { name: /games/i }),
    ).toBeVisible({ timeout: 10_000 });

    // 7. Order more while cooking
    await guestPage.getByRole("button", { name: "Order more" }).click();
    await guestPage.getByRole("button", { name: "+ Add" }).first().click();
    await guestPage
      .getByRole("dialog")
      .getByRole("button", { name: /add/i })
      .click();
    await guestPage.getByRole("button", { name: "Open cart" }).click();
    const submitMoreRes = guestPage.waitForResponse(
      (res) => res.url().includes("/submit") && res.request().method() === "POST",
    );
    await guestPage.getByRole("button", { name: "Send order" }).click();
    expect((await submitMoreRes).ok()).toBe(true);

    const confirmMoreRes = waiterPage.waitForResponse(
      (res) => res.url().includes("/action") && res.request().method() === "POST",
    );
    await table1Card
      .getByRole("button", { name: /confirm order/i })
      .click();
    expect((await confirmMoreRes).ok()).toBe(true);

    // 7b. Waiter-added items (+ Add / Repeat Order)
    await table1Card
      .getByRole("button", { name: "+ Add / Repeat Order" })
      .click();
    await waiterPage
      .getByRole("dialog")
      .getByRole("button", { name: "+ Add", exact: true })
      .first()
      .click();
    await waiterPage
      .getByRole("button", { name: /confirm round/i })
      .click();
    await expect(
      waiterPage.getByText(/round confirmed & KOT queued/i),
    ).toBeVisible({ timeout: 15_000 });

    // 8. Request bill while cooking -> Guest still sees In kitchen + Bill requested badge
    const billResPromise = guestPage.waitForResponse(
      (res) =>
        res.url().includes("/request-bill") && res.request().method() === "POST",
    );
    await guestPage.getByRole("button", { name: "Request bill" }).click();
    expect((await billResPromise).ok()).toBe(true);
    await expect(
      guestPage.getByRole("heading", { name: "Table Bill Summary" }),
    ).toBeVisible({ timeout: 20_000 });
    await guestPage.getByRole("button", { name: "Status" }).click();
    await expect(
      guestPage.getByTestId("bill-requested-badge"),
    ).toBeVisible({ timeout: 15_000 });
    await expect(guestPage.getByTestId("waiting-experience")).toBeVisible();

    // 9. Post-print item removal prints a VOID ticket on /station
    waiterPage.once("dialog", (dialog) => dialog.accept("Guest changed mind"));
    const removeResPromise = waiterPage.waitForResponse(
      (res) =>
        res.url().includes("/api/staff/rounds/") &&
        res.request().method() === "PATCH",
    );
    const confirmedRoundCard = table1Card
      .locator("div.rounded-xl", { hasText: /Round \d+ · confirmed/i })
      .first();
    await confirmedRoundCard
      .getByRole("button", { name: "Remove" })
      .first()
      .click();
    const removeRes = await removeResPromise;
    expect(removeRes.ok()).toBe(true);
    await waiterPage.goto("/station");
    await expect(
      waiterPage.getByText("*** VOID TICKET ***"),
    ).toBeVisible({ timeout: 15_000 });

    // 10. Out-of-stock change mid-order by Admin
    await adminPage.getByRole("button", { name: "Menu", exact: true }).click();
    const firstStockBtn = adminPage
      .getByRole("button", { name: "In Stock" })
      .first();
    await firstStockBtn.click();

    // 11. Regenerated QR rejects the old link
    await adminPage.getByRole("button", { name: "Tables & QR" }).click();
    adminPage.once("dialog", (dialog) => dialog.accept());
    const regenResPromise = adminPage.waitForResponse(
      (res) =>
        res.url().includes("/regenerate-qr") &&
        res.request().method() === "POST",
    );
    await adminPage
      .getByRole("button", { name: "Regenerate QR" })
      .first()
      .click();
    const regenRes = await regenResPromise;
    expect(regenRes.ok()).toBe(true);
    await expect(
      adminPage.getByText(/Old QR link is now invalid/i),
    ).toBeVisible({ timeout: 10_000 });

    await guestPage.goto(table1Url);
    await expect(
      guestPage.getByRole("heading", { name: "Invalid Table QR Code" }),
    ).toBeVisible({ timeout: 10_000 });

    await guestContext.close();
    await waiterContext.close();
    await adminContext.close();
  });

  test("live staff PIN lockout returns 429 after 5 failed attempts", async ({
    request,
  }) => {
    test.setTimeout(120_000);
    test.skip(
      !HAS_SUPABASE,
      "Requires .env.local with live Supabase URL and keys",
    );

    const slug = `lockout-e2e-${Date.now()}`;
    for (let i = 0; i < 5; i += 1) {
      const res = await request.post("/api/staff/login", {
        data: { restaurantSlug: slug, pin: "9999" },
      });
      expect(res.status()).toBe(401);
    }

    const lockedRes = await request.post("/api/staff/login", {
      data: { restaurantSlug: slug, pin: "9999" },
    });
    expect(lockedRes.status()).toBe(429);
  });

  test("no-printer quick refill round updates guest bill and manager kitchen view", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    test.skip(
      !HAS_SUPABASE,
      "Requires .env.local with live Supabase URL and keys",
    );

    await ensureMarigoldE2ESeed();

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

    // 1. Admin logs in and ensures kitchen_mode is screen_only
    await adminPage.goto("/admin");
    await adminPage.fill("#admin-email", "admin@marigoldjaipur.in");
    await adminPage.fill("#admin-password", "marigold123");
    await adminPage.getByRole("button", { name: /sign in/i }).click();
    await expect(
      adminPage.getByRole("button", { name: "Kitchen", exact: true }),
    ).toBeVisible({ timeout: 15_000 });

    await adminPage.getByRole("button", { name: "Settings", exact: true }).click();
    await adminPage
      .getByRole("button", { name: /Counter\/Kitchen Screen Only/i })
      .click();
    const settingsResPromise = adminPage.waitForResponse(
      (res) =>
        res.url().includes("/api/admin/settings") &&
        res.request().method() === "PATCH",
    );
    await adminPage.getByRole("button", { name: "Save Settings" }).click();
    const settingsRes = await settingsResPromise;
    expect(settingsRes.status(), await settingsRes.text()).toBe(200);
    await expect(adminPage.getByText("Settings saved.")).toBeVisible({
      timeout: 10_000,
    });

    // 2. Waiter logs in & verifies no "Print station is offline" banner
    await waiterPage.goto("/staff");
    await waiterPage.fill("#staff-slug", "marigold-jaipur");
    await waiterPage.fill("#staff-pin", "1111");
    await waiterPage.getByRole("button", { name: "Enter" }).click();
    await expect(
      waiterPage.getByRole("heading", { name: "Table 1" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      waiterPage.getByText("Print station is offline"),
    ).toHaveCount(0);

    // 3. Guest scans Table 1 QR and waiter confirms seat
    const table1Url = `/t/marigold-jaipur/${TABLE_1_TOKEN}`;
    await guestPage.goto(table1Url);
    await expect(
      guestPage.getByRole("heading", { name: "Marigold & Mint" }).first(),
    ).toBeVisible();

    const table1Card = waiterPage.locator("section", { hasText: "Table 1" });
    const confirmSeatBtn = table1Card.getByRole("button", {
      name: "Confirm Seat",
    });
    await expect(confirmSeatBtn).toBeVisible({ timeout: 20_000 });
    const seatResPromise = waiterPage.waitForResponse(
      (res) => res.url().includes("/action") && res.request().method() === "POST",
    );
    await confirmSeatBtn.click();
    expect((await seatResPromise).ok()).toBe(true);

    await guestPage.getByRole("button", { name: "Browse menu" }).click();
    await guestPage.getByRole("button", { name: "+ Add" }).first().click();
    const dialogAddBtn = guestPage
      .getByRole("dialog")
      .getByRole("button", { name: /add/i });
    await expect(dialogAddBtn).toBeEnabled({ timeout: 25_000 });
    await dialogAddBtn.click();
    await guestPage.getByRole("button", { name: "Open cart" }).click();
    await guestPage.getByRole("button", { name: "Send order" }).click();
    await expect(
      guestPage.getByText("Waiting for waiter"),
    ).toBeVisible({ timeout: 20_000 });

    // 4. Waiter confirms Round 1 (no print-failure warnings)
    await table1Card
      .getByRole("button", { name: "Confirm Order to Kitchen" })
      .click();
    await expect(
      table1Card.getByText("Not printed - retry"),
    ).toHaveCount(0);

    // 5. Waiter taps +4 Quick Refill pill on Table 1
    const quickRefillBox = waiterPage.getByTestId("quick-refill-table-1");
    await expect(quickRefillBox).toBeVisible({ timeout: 10_000 });
    const refillResPromise = waiterPage.waitForResponse(
      (res) => res.url().includes("/order") && res.request().method() === "POST",
    );
    await quickRefillBox.getByRole("button", { name: "+4" }).first().click();
    const refillRes = await refillResPromise;
    expect(refillRes.ok()).toBe(true);

    // 6. Verify Guest bill reflects Round 2 (+4 refill)
    await guestPage.getByRole("button", { name: "Bill", exact: true }).click();
    await expect(guestPage.getByText(/Round 2/i)).toBeVisible({
      timeout: 15_000,
    });
    await expect(guestPage.getByText(/4×/)).toBeVisible({
      timeout: 15_000,
    });

    // 7. Verify Manager Kitchen tab shows Table 1 with Round 1 and Round 2
    await adminPage.getByRole("button", { name: "Kitchen", exact: true }).click();
    const kitchenTable1 = adminPage.getByTestId("kitchen-table-1");
    await expect(kitchenTable1).toBeVisible({ timeout: 15_000 });
    await expect(kitchenTable1.getByText(/Round 1/i)).toBeVisible();
    await expect(kitchenTable1.getByText(/Round 2/i)).toBeVisible();
    await expect(kitchenTable1.getByText(/4×/)).toBeVisible();

    await guestContext.close();
    await waiterContext.close();
    await adminContext.close();
  });

  test("Stage 7: cooking animation stops on served while Games Arcade remains accessible until paid", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    test.skip(
      !HAS_SUPABASE,
      "Requires .env.local with live Supabase URL and keys",
    );

    await ensureMarigoldE2ESeed();

    const guestContext = await browser.newContext({
      viewport: { width: 360, height: 800 },
    });
    const waiterContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });

    const guestPage = await guestContext.newPage();
    const waiterPage = await waiterContext.newPage();

    // 1. Waiter logs in & Guest scans Table 1
    await waiterPage.goto("/staff");
    await waiterPage.fill("#staff-slug", "marigold-jaipur");
    await waiterPage.fill("#staff-pin", "1111");
    await waiterPage.getByRole("button", { name: "Enter" }).click();
    await expect(
      waiterPage.getByRole("heading", { name: "Table 1" }),
    ).toBeVisible({ timeout: 20_000 });

    await guestPage.goto(`/t/marigold-jaipur/${TABLE_1_TOKEN}`);
    await expect(
      guestPage.getByRole("heading", { name: "Marigold & Mint" }).first(),
    ).toBeVisible({ timeout: 20_000 });

    const table1Card = waiterPage.locator("section", { hasText: "Table 1" });
    const seatResPromise = waiterPage.waitForResponse(
      (res) => res.url().includes("/action") && res.request().method() === "POST",
    );
    await table1Card.getByRole("button", { name: "Confirm Seat" }).click();
    expect((await seatResPromise).ok()).toBe(true);

    // 2. While seated, Games Arcade is accessible and cooking animation is hidden
    await guestPage.getByRole("button", { name: "Browse menu" }).click();
    await expect(guestPage.getByTestId("arcade-header-button")).toBeVisible({
      timeout: 25_000,
    });
    await expect(guestPage.getByTestId("waiting-experience")).toHaveCount(0);

    // 3. Guest orders & Waiter confirms -> In kitchen (cooking animation + Games Arcade visible)
    await guestPage.getByRole("button", { name: "+ Add" }).first().click();
    const dialogAddBtn = guestPage
      .getByRole("dialog")
      .getByRole("button", { name: /add/i });
    await expect(dialogAddBtn).toBeEnabled({ timeout: 25_000 });
    await dialogAddBtn.click();
    await guestPage.getByRole("button", { name: "Open cart" }).click();
    await guestPage.getByRole("button", { name: "Send order" }).click();
    await expect(
      guestPage.getByText("Waiting for waiter"),
    ).toBeVisible({ timeout: 20_000 });

    const confirmResPromise = waiterPage.waitForResponse(
      (res) => res.url().includes("/action") && res.request().method() === "POST",
    );
    await table1Card
      .getByRole("button", { name: /confirm order/i })
      .click();
    expect((await confirmResPromise).ok()).toBe(true);
    await expect(
      guestPage.getByTestId("waiting-experience"),
    ).toBeVisible({ timeout: 25_000 });

    // 4. Waiter marks Served -> cooking animation stops, Games Arcade remains accessible & playable
    const servedResPromise = waiterPage.waitForResponse(
      (res) => res.url().includes("/action") && res.request().method() === "POST",
    );
    await table1Card.getByRole("button", { name: "Mark Served" }).click();
    expect((await servedResPromise).ok()).toBe(true);
    await expect(
      guestPage.getByTestId("waiting-experience"),
    ).toHaveCount(0, { timeout: 25_000 });
    await expect(guestPage.getByTestId("arcade-session-banner")).toBeVisible({
      timeout: 20_000,
    });

    await guestPage
      .getByTestId("arcade-session-banner")
      .getByRole("button", { name: /open games arcade/i })
      .click();
    const arcadeModal = guestPage.getByTestId("games-arcade-modal");
    await expect(arcadeModal).toBeVisible({ timeout: 15_000 });
    await expect(arcadeModal.getByTestId("arcade-user-heading")).toBeVisible();
    await expect(arcadeModal.getByTestId("live-table-leaderboard")).toBeVisible();
    await expect(arcadeModal.getByTestId("arcade-game-cards-grid")).toBeVisible();

    const exitFullScreenGame = async (expectLeaveRoom = false) => {
      await arcadeModal.getByTestId("game-option-button").click();
      await expect(arcadeModal.getByTestId("game-options-modal")).toBeVisible();
      await expect(arcadeModal.getByTestId("game-option-resume")).toBeVisible();
      if (expectLeaveRoom) {
        await expect(arcadeModal.getByTestId("game-option-exit")).toHaveText(/Leave Room/i);
      } else {
        await expect(arcadeModal.getByTestId("game-option-restart")).toBeVisible();
        await expect(arcadeModal.getByTestId("game-option-exit")).toHaveText(/Exit/i);
      }
      await arcadeModal.getByTestId("game-option-exit").click();
      await expect(arcadeModal.getByTestId("arcade-game-cards-grid")).toBeVisible();
    };

    // Launch Chicken Jump full-screen
    await arcadeModal.getByTestId("game-card-chicken-jump").click();
    await expect(arcadeModal.getByTestId("chicken-jump-game")).toBeVisible({
      timeout: 15_000,
    });
    await arcadeModal.getByTestId("chicken-start-button").click();
    await expect(arcadeModal.getByLabel("Chicken Jump canvas")).toBeVisible();
    await exitFullScreenGame(false);

    // Launch Color Maze full-screen
    await arcadeModal.getByTestId("game-card-color-maze").click();
    await expect(arcadeModal.getByTestId("color-maze-game")).toBeVisible({
      timeout: 15_000,
    });
    await expect(arcadeModal.getByLabel("Color Maze 3D canvas")).toBeVisible();
    await exitFullScreenGame(false);

    // Launch Tic-Tac-Toe Bolt full-screen & play move at 360px
    await arcadeModal.getByTestId("game-card-bolt").click();
    await expect(
      arcadeModal.getByRole("button", { name: "Solo Campaign" }),
    ).toBeVisible({ timeout: 15_000 });
    await arcadeModal.getByRole("button", { name: "Cell 1", exact: true }).click();
    await expect(
      arcadeModal.getByRole("button", { name: /Cell 1: X/i }),
    ).toBeVisible();
    expect(
      await guestPage.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      ),
    ).toBe(false);
    await exitFullScreenGame(false);

    // Phase 2 lazy-loaded games check at 360px viewport
    await arcadeModal.getByTestId("game-card-chess").click();
    await expect(arcadeModal.getByTestId("chess-arena-game")).toBeVisible({
      timeout: 15_000,
    });
    await expect(arcadeModal.getByText("Lv 1: Chai Rookie")).toBeVisible();
    await arcadeModal.getByRole("button", { name: /Square e2/i }).click();
    await arcadeModal.getByRole("button", { name: /Square e4/i }).click();
    await exitFullScreenGame(false);

    await arcadeModal.getByTestId("game-card-imposter").click();
    await expect(arcadeModal.getByTestId("imposter-spy-game")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      arcadeModal.getByText(/Waiting for 3\+ tablemates on this table/i),
    ).toBeVisible();
    await exitFullScreenGame(true);

    await arcadeModal.getByTestId("game-card-draw").click();
    await expect(arcadeModal.getByTestId("draw-guess-game")).toBeVisible({
      timeout: 15_000,
    });
    await arcadeModal
      .getByRole("button", { name: /Try Retina Sketchpad While Waiting/i })
      .click();
    await expect(
      arcadeModal.getByLabel("Drawing canvas"),
    ).toBeVisible();
    await exitFullScreenGame(true);

    // Category filter & Phase 3 lazy-loaded games at 360px
    const categoryPills = arcadeModal.getByTestId("arcade-category-pills");
    await categoryPills.getByRole("button", { name: "Kids & Family" }).click();
    await expect(arcadeModal.getByTestId("game-card-cafe-merge")).toBeVisible();

    await arcadeModal.getByTestId("game-card-cafe-merge").click();
    await expect(arcadeModal.getByTestId("cafe-merge-game")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      arcadeModal.getByLabel("Cafe Merge physics canvas"),
    ).toBeVisible();
    await exitFullScreenGame(false);

    await arcadeModal.getByTestId("game-card-connect4").click();
    await expect(arcadeModal.getByTestId("connect-four-game")).toBeVisible({
      timeout: 15_000,
    });
    await arcadeModal.getByRole("button", { name: "Drop column 4" }).click();
    await exitFullScreenGame(false);

    await arcadeModal.getByTestId("game-card-neon-stack").click();
    await expect(arcadeModal.getByTestId("neon-stack-game")).toBeVisible({
      timeout: 15_000,
    });
    const stackCanvas = arcadeModal.getByLabel("Neon Stack rhythm canvas");
    await expect(stackCanvas).toBeVisible();
    await stackCanvas.click();
    await exitFullScreenGame(false);

    await categoryPills.getByRole("button", { name: "All" }).click();

    // 5. Waiter marks Paid -> Games Arcade closes and locks
    const paidResPromise = waiterPage.waitForResponse(
      (res) => res.url().includes("/action") && res.request().method() === "POST",
    );
    await table1Card.getByRole("button", { name: "Mark Paid" }).click();
    expect((await paidResPromise).ok()).toBe(true);
    await expect(
      guestPage.getByRole("heading", { name: /how was your meal/i }),
    ).toBeVisible({ timeout: 25_000 });
    await expect(guestPage.getByTestId("games-arcade-modal")).toHaveCount(0);
    await expect(guestPage.getByTestId("arcade-header-button")).toHaveCount(0);

    await guestContext.close();
    await waiterContext.close();
  });
});
