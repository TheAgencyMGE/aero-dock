/**
 * Interface translations.
 *
 * Every piece of text Aero Dock shows lives in a catalog: a flat map from a
 * key such as "settings.theme.title" to the words for one language. English
 * is the complete catalog in en.ts; another language only has to translate
 * what it can, and anything it leaves out falls back to English string by
 * string, so a half-finished translation is still usable.
 *
 * Adding a language is two steps, with no code to understand:
 *   1. copy en.ts to <code>.ts (uk.ts for Ukrainian) and translate the values,
 *   2. list it in LANGUAGES below.
 * CONTRIBUTING.md walks through it.
 *
 * Text can carry placeholders in braces, "Removed the {name}.", filled in by
 * t("key", { name }). Keep the braces and the word inside them as they are.
 */

import { create } from "zustand";
import { en } from "./en";

export type MessageKey = keyof typeof en;
export type Catalog = Partial<Record<MessageKey, string>>;

export interface Language {
  /** BCP 47 code, the same one Windows reports: "en", "uk", "pt-BR". */
  code: string;
  /** The language's name in itself, as its speakers would look for it. */
  name: string;
  catalog: Catalog;
}

export const LANGUAGES: Language[] = [{ code: "en", name: "English", catalog: en }];

/** Pick the catalog for a setting: an exact match, then the base language
 *  ("pt" for "pt-BR"), then English. "system" follows Windows. */
export function resolveLanguage(setting: string | null | undefined, system = navigator.language): string {
  const want = (!setting || setting === "system" ? system : setting).toLowerCase();
  const exact = LANGUAGES.find((l) => l.code.toLowerCase() === want);
  if (exact) return exact.code;
  const base = want.split("-")[0];
  return LANGUAGES.find((l) => l.code.toLowerCase() === base)?.code ?? "en";
}

interface I18nState {
  /** The catalog in use. */
  lang: string;
  /** What the person chose, which may be "system". */
  setting: string;
  setLanguage: (setting: string) => void;
}

export const useI18n = create<I18nState>((set) => ({
  lang: resolveLanguage("system"),
  setting: "system",
  setLanguage: (setting) => {
    const lang = resolveLanguage(setting);
    document.documentElement.lang = lang;
    set({ lang, setting });
  },
}));

/** The text for `key` in the current language, with `{placeholders}` filled. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const { lang } = useI18n.getState();
  const catalog = LANGUAGES.find((l) => l.code === lang)?.catalog;
  const text = catalog?.[key] ?? en[key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}

/** `t`, for components: subscribing here re-renders them when the
 *  language changes. */
export function useT(): typeof t {
  useI18n((s) => s.lang);
  return t;
}

/** The locale for dates and numbers. Following the system keeps Windows' own
 *  regional formats; a chosen language uses that language's conventions. */
export function locale(): string | undefined {
  const { setting, lang } = useI18n.getState();
  return setting === "system" ? undefined : lang;
}

/**
 * A message whose wording depends on a number. Catalogs hold one form per
 * plural category, "key.one", "key.few", "key.many" and "key.other", and the
 * language's own rules pick between them: English only uses one and other,
 * Ukrainian uses all four. en.ts carries few and many as copies of other so
 * a translation has a slot to fill. `{count}` is filled in automatically.
 */
export function tp(base: string, count: number, vars: Record<string, string | number> = {}): string {
  const { lang } = useI18n.getState();
  const category = new Intl.PluralRules(lang).select(count);
  const catalog = LANGUAGES.find((l) => l.code === lang)?.catalog ?? {};
  const wanted = `${base}.${category}`;
  const key = (wanted in catalog || wanted in en ? wanted : `${base}.other`) as MessageKey;
  return t(key, { count, ...vars });
}

/** "5 minutes ago", "yesterday", in the interface language. */
export function ago(secondsAgo: number): string {
  const rtf = new Intl.RelativeTimeFormat(useI18n.getState().lang, { numeric: "auto" });
  const s = Math.max(0, secondsAgo);
  if (s < 3600) return rtf.format(-Math.max(1, Math.floor(s / 60)), "minute");
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
  return rtf.format(-Math.floor(s / 86400), "day");
}
