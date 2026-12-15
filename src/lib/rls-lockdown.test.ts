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
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

describe("RLS lockdown & service-role bundle safety", () => {
  it("drops every using (true) / with check (true) anon policy and revokes anon access on all tables", () => {
    const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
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
  });

  it("never references SUPABASE_SERVICE_ROLE_KEY in client components", () => {
    const srcDir = path.join(process.cwd(), "src");
    const tsFiles = listFilesRecursive(srcDir).filter(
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
});
