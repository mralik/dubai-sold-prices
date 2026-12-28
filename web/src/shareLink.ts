import { monthLong } from "./format";
import { FILTER_KEYS, readFilters, type Filters } from "../../server/filters";
import { hasArabic, t, type Language } from "./language";

const DATA_VERSION = /^\d{4}-(0[1-9]|1[0-2])$/;

export const homePath = (language: Language): string => (language === "ar" ? "/ar" : "/");

/** Asks a question from any page, without saying which month's data it had. */
export const questionPath = (question: string, language: Language): string => `${homePath(language)}?${new URLSearchParams({ q: question })}`;

/** The address of an answer. The Worker gives it a link preview of its own (worker/answerPage.ts). Older links, such as /?q=…, still open. */
export function answerPath(question: string, dataVersion: string, language: Language = "en", filters: Filters = {}): string {
  const params = new URLSearchParams();
  params.set("q", question);
  params.set("data", dataVersion);
  // An Arabic question opens in Arabic, unless its link says otherwise.
  if (language === "en" && hasArabic(question)) params.set("lang", language);
  for (const key of FILTER_KEYS) if (filters[key]) params.set(key, filters[key]);
  return `${language === "ar" ? "/ar" : ""}/answer?${params.toString()}`;
}

export function answerUrl(origin: string, question: string, dataVersion: string, language: Language = "en", filters: Filters = {}): string {
  return `${origin.replace(/\/$/, "")}${answerPath(question, dataVersion, language, filters)}`;
}

export function readAnswerSearch(search: string): { question: string; data: string | null } {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const question = params.get("q")?.trim() ?? "";
  const data = params.get("data")?.trim() ?? "";
  return { question, data: DATA_VERSION.test(data) ? data : null };
}

/** To the search box with a price question in it, ready to change. It isn't asked, and never reaches the server. */
export const priceStartPath = (question: string, language: Language): string => `${homePath(language)}#check=${encodeURIComponent(question)}`;

export function readPriceStart(hash: string): string | null {
  const text = new URLSearchParams(hash.replace(/^#/, "")).get("check")?.trim() ?? "";
  return text.length >= 3 && text.length <= 200 ? text : null;
}

/** The filters in a link, such as &beds=2. */
export const readFilterSearch = (search: string): Filters => readFilters(Object.fromEntries(new URLSearchParams(search)));

export function dataVersionsDiffer(linkData: string | null, loadedData: string): boolean {
  return linkData !== null && linkData !== loadedData;
}

export function staleDataMessage(dataVersion: string): string {
  return t("This answer used data up to {month}", { month: monthLong(dataVersion) });
}
