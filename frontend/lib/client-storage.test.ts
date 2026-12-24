import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseStoredStringArray,
  readLocalStorageString,
  writeLocalStorageString,
} from "@/frontend/lib/client-storage";

describe("client-storage SSR hydration safety", () => {
  it("parses valid JSON string arrays and falls back on empty or malformed data", () => {
    const defaults = ["Paneer Tikka", "Butter Naan"];
    expect(parseStoredStringArray("", defaults)).toEqual(defaults);
    expect(parseStoredStringArray("not-json", defaults)).toEqual(defaults);
    expect(parseStoredStringArray("[]", defaults)).toEqual(defaults);
    expect(parseStoredStringArray('["", "   "]', defaults)).toEqual(defaults);
    expect(
      parseStoredStringArray('["Masala Chai", "Samosa", 42]', defaults),
    ).toEqual(["Masala Chai", "Samosa"]);
  });

  it("handles Server/Node environments safely without throwing", () => {
    expect(readLocalStorageString("smart_dining_guest_name", "fallback")).toBe(
      "fallback",
    );
    expect(() =>
      writeLocalStorageString("smart_dining_guest_name", "Jayant"),
    ).not.toThrow();
  });

  it("prevents SSR-vs-client localStorage reads inside useState initializers in GuestApp and StaffPinLogin", () => {
    for (const relPath of [
      "frontend/components/guest/GuestApp.tsx",
      "frontend/components/staff/StaffPinLogin.tsx",
    ]) {
      const source = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
      expect(source).toContain("useLocalStorageString");
      expect(source).not.toMatch(
        /useState[\s\S]{0,220}localStorage\.getItem/,
      );
    }
  });
});
