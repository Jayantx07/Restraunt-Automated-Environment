import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { hi } from "@/i18n/hi";
import { getDictionary } from "@/i18n";

describe("i18n dictionaries", () => {
  it("has identical keys and non-empty values in en and hi", () => {
    const enKeys = Object.keys(en).sort();
    const hiKeys = Object.keys(hi).sort();
    expect(hiKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(en[key as keyof typeof en].trim().length).toBeGreaterThan(0);
      expect(hi[key as keyof typeof hi].trim().length).toBeGreaterThan(0);
    }
  });

  it("returns requested locale dictionary", () => {
    expect(getDictionary("en").appName).toBe("Smart Dining OS");
    expect(getDictionary("hi").appName).toBe("स्मार्ट डाइनिंग ओएस");
  });
});
