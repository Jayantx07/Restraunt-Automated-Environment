import { describe, expect, it } from "vitest";
import { en } from "@/frontend/i18n/en";
import { es } from "@/frontend/i18n/es";
import { gu } from "@/frontend/i18n/gu";
import { hi } from "@/frontend/i18n/hi";
import { mr } from "@/frontend/i18n/mr";
import { ta } from "@/frontend/i18n/ta";
import { getDictionary, SUPPORTED_LOCALES } from "@/frontend/i18n";

describe("i18n dictionaries", () => {
  it("has identical keys and non-empty values across all supported locales", () => {
    const enKeys = Object.keys(en).sort();
    const all = { en, hi, mr, gu, ta, es };

    for (const [locale, dict] of Object.entries(all)) {
      const keys = Object.keys(dict).sort();
      expect(keys, `${locale} dictionary keys mismatch`).toEqual(enKeys);

      for (const key of enKeys) {
        expect(
          dict[key as keyof typeof dict].trim().length,
          `${locale}.${key} should not be empty`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it("returns requested locale dictionary and lists all 6 languages", () => {
    expect(SUPPORTED_LOCALES.map((l) => l.id)).toEqual([
      "en",
      "hi",
      "mr",
      "gu",
      "ta",
      "es",
    ]);
    expect(getDictionary("en").appName).toBe("Smart Dining OS");
    expect(getDictionary("hi").appName).toBe("स्मार्ट डाइनिंग ओएस");
    expect(getDictionary("mr").greetingPrefix).toBe("नमस्कार");
    expect(getDictionary("gu").greetingPrefix).toBe("નમસ્તે");
    expect(getDictionary("ta").greetingPrefix).toBe("வணக்கம்");
    expect(getDictionary("es").greetingPrefix).toBe("Hola");
  });
});
