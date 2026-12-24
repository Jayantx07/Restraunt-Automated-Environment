import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

const ALL_TABLES = [
  "restaurants",
  "restaurant_settings",
  "staff",
  "dining_tables",
  "table_sessions",
  "menu_categories",
  "menu_items",
  "addon_options",
  "offers",
  "order_rounds",
  "order_items",
  "staff_alerts",
  "audit_log",
  "print_jobs",
  "ratings",
] as const;

function listFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      out.push(...listFilesRecursive(full));
    } else if (stat.isFile()) {
      out.push(full);
    }
  }
  return out;
}

describe("RLS lockdown & service-role bundle safety", () => {
  it("drops every using (true) / with check (true) anon policy and revokes anon access on all tables", () => {
    const migrationsDir = path.join(
      process.cwd(),
      "backend",
      "supabase",
      "migrations",
    );
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    const createdOpenPolicies: string[] = [];
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      const matches = sql.matchAll(
        /create\s+policy\s+"([^"]+)"\s+on\s+public\.(\w+)[\s\S]*?(?:using\s*\(\s*true\s*\)|with\s+check\s*\(\s*true\s*\))/gi,
      );
      for (const m of matches) {
        createdOpenPolicies.push(`${m[1]} on public.${m[2]}`);
      }
    }

    const lockdownSql = fs.readFileSync(
      path.join(migrationsDir, "0005_rls_lockdown.sql"),
      "utf8",
    );

    // Every previously created open policy must be explicitly dropped
    for (const policyRef of createdOpenPolicies) {
      const [policyName, tablePart] = policyRef.split(" on ");
      expect(lockdownSql.toLowerCase()).toContain(
        `drop policy if exists "${policyName.toLowerCase()}" on ${tablePart.toLowerCase()}`,
      );
    }

    const lockdownSqlNoComments = lockdownSql.replace(/--.*$/gm, "");
    // Lockdown migration itself must not introduce any open policy
    expect(lockdownSqlNoComments).not.toMatch(/using\s*\(\s*true\s*\)/i);
    expect(lockdownSqlNoComments).not.toMatch(/with\s+check\s*\(\s*true\s*\)/i);

    for (const table of ALL_TABLES) {
      expect(lockdownSql.toLowerCase()).toContain(
        `alter table public.${table} enable row level security`,
      );
    }
    expect(lockdownSql.toLowerCase()).toContain(
      "revoke all on all tables in schema public from anon",
    );

    const arcadeSql = fs.readFileSync(
      path.join(migrationsDir, "0011_games_arcade.sql"),
      "utf8",
    );
    const arcadeNoComments = arcadeSql.replace(/--.*$/gm, "").toLowerCase();
    expect(arcadeNoComments).not.toMatch(/using\s*\(\s*true\s*\)/i);
    expect(arcadeNoComments).not.toMatch(/with\s+check\s*\(\s*true\s*\)/i);
    expect(arcadeNoComments).toContain(
      "alter table public.player_profiles enable row level security",
    );
    expect(arcadeNoComments).toContain(
      "alter table public.player_game_progress enable row level security",
    );
    expect(arcadeNoComments).toContain("auth.uid() = id");
    expect(arcadeNoComments).toContain("auth.uid() = player_id");
    expect(arcadeNoComments).toContain(
      "revoke all on public.player_profiles from anon",
    );
    expect(arcadeNoComments).toContain(
      "revoke all on public.player_game_progress from anon",
    );
  });

  it("never references SUPABASE_SERVICE_ROLE_KEY in client components", () => {
    const tsFiles = ["src", "frontend", "backend"]
      .flatMap((dir) => listFilesRecursive(path.join(process.cwd(), dir)))
      .filter(
        (f) => (f.endsWith(".ts") || f.endsWith(".tsx")) && !f.endsWith(".test.ts"),
      );

    for (const file of tsFiles) {
      const content = fs.readFileSync(file, "utf8");
      const trimmed = content.trimStart();
      const isClientFile =
        trimmed.startsWith('"use client"') || trimmed.startsWith("'use client'");
      if (isClientFile) {
        expect(content, `${file} must not reference service role key`).not.toContain(
          "SUPABASE_SERVICE_ROLE_KEY",
        );
      }
    }
  });

  it("anon key with no guest token reads zero rows from every table (when Supabase env is configured)", async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return;
    }

    const anon = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    await Promise.all(
      ALL_TABLES.map(async (table) => {
        const { data } = await anon.from(table).select("*").limit(1);
        expect(data ?? [], `anon should read 0 rows from ${table}`).toHaveLength(0);
      }),
    );
  }, 20_000);

  it("authenticated Gamer account (no staff row) reads zero rows from every restaurant/staff/order table", async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anonKey || !serviceKey) {
      return;
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const email = `rls-gamer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    const password = "GamerRlsCheck!2026";
    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (createErr || !created.user) {
      throw new Error(
        `Failed to create temporary gamer user for RLS test: ${createErr?.message ?? "unknown"}`,
      );
    }

    const gamerId = created.user.id;

    try {
      const gamerClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error: signInErr } = await gamerClient.auth.signInWithPassword({
        email,
        password,
      });
      expect(signInErr).toBeNull();

      await Promise.all(
        ALL_TABLES.map(async (table) => {
          const { data } = await gamerClient.from(table).select("*").limit(5);
          expect(
            data ?? [],
            `authenticated gamer should read 0 rows from ${table}`,
          ).toHaveLength(0);
        }),
      );

      // If migration 0011 is applied in live Supabase, also verify player own-row access
      const { error: profileProbeErr } = await admin
        .from("player_profiles")
        .select("id")
        .limit(0);

      if (!profileProbeErr) {
        const tag = `RlsTest_${Date.now().toString(36)}`;
        const { error: insErr } = await gamerClient
          .from("player_profiles")
          .insert({
            id: gamerId,
            gamer_tag: tag,
            avatar_emoji: "⚡",
          });
        expect(insErr).toBeNull();

        const { data: ownRows } = await gamerClient
          .from("player_profiles")
          .select("id, gamer_tag");
        expect(ownRows).toHaveLength(1);
        expect(ownRows?.[0]?.id).toBe(gamerId);
      }
    } finally {
      await admin.auth.admin.deleteUser(gamerId);
    }
  }, 30_000);
});
