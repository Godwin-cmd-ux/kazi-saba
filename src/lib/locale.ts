import { cookies } from "next/headers";
import { getDictionaryFor, isLocale, type Dictionary, type Locale } from "@/i18n";
import { LOCALE_COOKIE } from "@/lib/constants";

export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const value = store.get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : "en";
}

export async function getDictionary(): Promise<{ locale: Locale; t: Dictionary }> {
  const locale = await getLocale();
  return { locale, t: getDictionaryFor(locale) };
}
