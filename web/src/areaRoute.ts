// Addresses of the area and building pages. The language is in the address, so each page can
// be shared and found in search on its own: /areas/jvc and /ar/areas/jvc.

import type { Language } from "./language";

export interface AreaRoute { section: "areas" | "buildings" | "rent-or-buy" | "compare" | "find" | "market" | "reports" | "sales" | "commercial" | "about-data" | "privacy" | "terms" | "saved"; language: Language; /** Null for the list. "buildings" for the page that compares those, "price-changes" for the market's page about them, and "offices", "offices/jlt" or "sales" below /commercial. */ slug: string | null }

export function readAreaRoute(pathname: string): AreaRoute | null {
  const buildings = /^(\/ar)?\/compare\/buildings\/?$/.exec(pathname);
  if (buildings) return { section: "compare", language: buildings[1] ? "ar" : "en", slug: "buildings" };
  const changes = /^(\/ar)?\/market\/price-changes\/?$/.exec(pathname);
  if (changes) return { section: "market", language: changes[1] ? "ar" : "en", slug: "price-changes" };
  const commercial = /^(\/ar)?\/commercial(?:\/(sales|(?:offices|shops)(?:\/[a-z0-9-]+)?))?\/?$/.exec(pathname);
  if (commercial) return { section: "commercial", language: commercial[1] ? "ar" : "en", slug: commercial[2] ?? null };
  const single = /^(\/ar)?\/(rent-or-buy|compare|find|market|sales|about-data|privacy|terms|saved)\/?$/.exec(pathname);
  if (single) return { section: single[2] as AreaRoute["section"], language: single[1] ? "ar" : "en", slug: null };
  const match = /^(\/ar)?\/(areas|buildings|reports)(?:\/([a-z0-9-]+))?\/?$/.exec(pathname);
  return match && { language: match[1] ? "ar" : "en", section: match[2] as AreaRoute["section"], slug: match[3] ?? null };
}

export const areaPath = (slug: string | null, language: Language): string => `${language === "ar" ? "/ar" : ""}/areas${slug ? `/${slug}` : ""}`;

export const buildingPath = (slug: string | null, language: Language): string => `${language === "ar" ? "/ar" : ""}/buildings${slug ? `/${slug}` : ""}`;

/** The rent-or-buy calculator. What follows # stays in the browser: a visitor's numbers never reach the server. Opened for a place such as "area:jvc" and a home such as "apartment-1". */
export const rentBuyPath = (language: Language, place?: string, home?: string): string =>
  `${language === "ar" ? "/ar" : ""}/rent-or-buy${place && home ? `#${new URLSearchParams({ place, home })}` : ""}`;

const chosen = (key: string, slugs: string[], home?: string) => (slugs.length ? `#${key}=${slugs.join(",")}${home ? `&home=${encodeURIComponent(home)}` : ""}` : "");

/** The page that compares areas, opened with some of them and a home such as "apartment-1". */
export const comparePath = (language: Language, slugs: string[] = [], home?: string): string =>
  `${language === "ar" ? "/ar" : ""}/compare${chosen("areas", slugs, home)}`;

/** The same page for buildings. */
export const compareBuildingsPath = (language: Language, slugs: string[] = [], home?: string): string =>
  `${language === "ar" ? "/ar" : ""}/compare/buildings${chosen("buildings", slugs, home)}`;

/** The page that finds areas for a goal, a home and a budget. What follows # stays in the browser. */
export const findPath = (language: Language): string => `${language === "ar" ? "/ar" : ""}/find`;

/** The whole market by month. */
export const marketPath = (language: Language): string => `${language === "ar" ? "/ar" : ""}/market`;

/** Yearly price changes by area. What follows # is the kind of home and its status. */
export const priceChangesPath = (language: Language): string => `${marketPath(language)}/price-changes`;

/** The monthly reports, or one of them, such as "november-2026". */
export const reportsPath = (slug: string | null, language: Language): string => `${language === "ar" ? "/ar" : ""}/reports${slug ? `/${slug}` : ""}`;

/** Offices and shops: the first page, or one below it such as "offices", "shops/jvc" or "sales". */
export const commercialPath = (slug: string | null, language: Language): string => `${language === "ar" ? "/ar" : ""}/commercial${slug ? `/${slug}` : ""}`;

/** Where the figures come from and what they can't show. A part of it can be opened, such as "faq". */
export const aboutDataPath = (language: Language, part?: "faq" | "creator"): string => `${language === "ar" ? "/ar" : ""}/about-data${part ? `#${part}` : ""}`;

export const privacyPath = (language: Language): string => `${language === "ar" ? "/ar" : ""}/privacy`;

export const termsPath = (language: Language): string => `${language === "ar" ? "/ar" : ""}/terms`;

/** The places saved in this browser. Search engines are asked to leave it out. */
export const savedPath = (language: Language): string => `${language === "ar" ? "/ar" : ""}/saved`;

/** The map of all areas. */
export const mapPath = (language: Language): string => areaPath("map", language);

/** The search page, in the language being read, with a question to answer. */
export const askPath = (question: string | null, language: Language): string =>
  language === "ar" ? `/ar${question ? `?${new URLSearchParams({ q: question })}` : ""}` : `/?${new URLSearchParams({ ...(question ? { q: question } : {}), lang: language })}`;
