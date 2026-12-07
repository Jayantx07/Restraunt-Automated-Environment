import { en } from "@/i18n/en";
import { hi } from "@/i18n/hi";
import type { Dictionary, Locale } from "@/i18n/types";

const dictionaries: Record<Locale, Dictionary> = { en, hi };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale] ?? en;
}

export type { Dictionary, Locale };
