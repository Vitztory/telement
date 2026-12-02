import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "he"],
  defaultLocale: "en",
});

export type Locale = (typeof routing.locales)[number];

/** Locales written right-to-left. Add "ar", "fa", etc. here when supported. */
const RTL_LOCALES: readonly string[] = ["he"];

export function directionFor(locale: string): "rtl" | "ltr" {
  return RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
}

/** Native names shown in the language switcher. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", he: "עברית" };
