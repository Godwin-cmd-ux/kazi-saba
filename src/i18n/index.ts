import { en, type Dictionary } from "./en";
import { sw } from "./sw";

export const locales = ["en", "sw"] as const;
export type Locale = (typeof locales)[number];

const dictionaries: Record<Locale, Dictionary> = { en, sw };

export function getDictionaryFor(locale: Locale): Dictionary {
  return dictionaries[locale] ?? en;
}

export function isLocale(value: string | undefined): value is Locale {
  return value === "en" || value === "sw";
}

export type { Dictionary };
