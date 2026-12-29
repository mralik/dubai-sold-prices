// The page's language: English, or Arabic from right to left.
//
// Text is written in English in the components, as t("..."), and arabic.ts holds
// the Arabic. The language lives on <html>, set before the page paints (index.html).

import { useSyncExternalStore } from "react";
import { ARABIC, ARABIC_NAME } from "./arabic";

export type Language = "en" | "ar";

const listeners = new Set<() => void>();
let current: Language = typeof document !== "undefined" && document.documentElement.lang === "ar" ? "ar" : "en";

export const getLanguage = (): Language => current;
export const isArabic = (): boolean => current === "ar";
export const hasArabic = (text: string): boolean => /[\u0621-\u064A]/.test(text);

/** The visitor's choice, for their next visit. */
export function rememberLanguage(next: Language): void {
  try { localStorage.setItem("language", next); } catch { /* storage blocked */ }
}

/** The other language's address, at the same part of the page, such as #faq. An address with its own part keeps it. */
export const inOtherLanguage = (href: string, hash: string): string => (href.includes("#") ? href : `${href}${hash}`);

/** The browser tab's title on the home page. */
export const homeTitle = (): string => (current === "ar" ? `${ARABIC_NAME} | بيانات المبيعات والإيجارات` : "Sold in Dubai | Dubai Property Prices, Sales & Rental Data");

/** Pass false when the visitor didn't choose the language themselves, such as by opening a link. */
export function setLanguage(next: Language, remember = true): void {
  if (next === current) return;
  current = next;
  if (typeof document !== "undefined") {
    document.documentElement.lang = next;
    document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
    // No browser translation of the Arabic page: see index.html.
    document.documentElement.translate = next !== "ar";
    document.querySelector('meta[name="google"]')?.remove();
    if (next === "ar") document.head.append(Object.assign(document.createElement("meta"), { name: "google", content: "notranslate" }));
    document.title = homeTitle();
    if (remember) rememberLanguage(next);
  }
  for (const listener of listeners) listener();
}

/** Redraws the component, and everything inside it, when the language changes. */
export const useLanguage = (): Language => useSyncExternalStore(
  (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  getLanguage,
  // The same when the ready-made pages are written, so an Arabic page links to Arabic pages.
  getLanguage,
);

/** The text in the page's language. {name} is replaced with a value. */
export function t(text: string, values: Record<string, string | number> = {}): string {
  const wording = current === "ar" ? ARABIC[text] ?? text : text;
  return wording.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}

/** Keeps Arabic in the right order inside a chart, which is always drawn left to right, and on one line. */
export const chartText = (text: string): string => (current === "ar" ? `\u2067${text.replace(/ /g, "\u00a0")}\u2069` : text);
