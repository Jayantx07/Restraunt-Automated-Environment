import { en } from "@/frontend/i18n/en";
import { es } from "@/frontend/i18n/es";
import { gu } from "@/frontend/i18n/gu";
import { hi } from "@/frontend/i18n/hi";
import { mr } from "@/frontend/i18n/mr";
import { ta } from "@/frontend/i18n/ta";
import type { Dictionary, Locale } from "@/frontend/i18n/types";

const dictionaries: Record<Locale, Dictionary> = { en, hi, mr, gu, ta, es };

export interface LocaleOption {
  id: Locale;
  label: string;
  shortLabel: string;
}

export const SUPPORTED_LOCALES: readonly LocaleOption[] = [
  { id: "en", label: "English", shortLabel: "EN" },
  { id: "hi", label: "हिंदी", shortLabel: "हि" },
  { id: "mr", label: "मराठी", shortLabel: "म" },
  { id: "gu", label: "ગુજરાતી", shortLabel: "ગુ" },
  { id: "ta", label: "தமிழ்", shortLabel: "த" },
  { id: "es", label: "Español", shortLabel: "ES" },
] as const;

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale] ?? en;
}

export type { Dictionary, Locale };
