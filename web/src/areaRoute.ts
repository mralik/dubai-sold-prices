// Addresses of the area and building pages. The language is in the address, so each page can
// be shared and found in search on its own: /areas/jvc and /ar/areas/jvc.

import type { Language } from "./language";

export interface AreaRoute { section: "areas" | "buildings" | "rent-or-buy"; language: Language; /** Null for the list. */ slug: string | null }

export function readAreaRoute(pathname: string): AreaRoute | null {
  const calculator = /^(\/ar)?\/rent-or-buy\/?$/.exec(pathname);
  if (calculator) return { section: "rent-or-buy", language: calculator[1] ? "ar" : "en", slug: null };
  const match = /^(\/ar)?\/(areas|buildings)(?:\/([a-z0-9-]+))?\/?$/.exec(pathname);
  return match && { language: match[1] ? "ar" : "en", section: match[2] as AreaRoute["section"], slug: match[3] ?? null };
}

export const areaPath = (slug: string | null, language: Language): string => `${language === "ar" ? "/ar" : ""}/areas${slug ? `/${slug}` : ""}`;

export const buildingPath = (slug: string | null, language: Language): string => `${language === "ar" ? "/ar" : ""}/buildings${slug ? `/${slug}` : ""}`;

/** The rent-or-buy calculator. What follows # stays in the browser: a visitor's numbers never reach the server. Opened for a place such as "area:jvc" and a home such as "apartment-1". */
export const rentBuyPath = (language: Language, place?: string, home?: string): string =>
  `${language === "ar" ? "/ar" : ""}/rent-or-buy${place && home ? `#${new URLSearchParams({ place, home })}` : ""}`;

/** The map of all areas. */
export const mapPath = (language: Language): string => areaPath("map", language);

/** The search page, in the language being read, with a question to answer. */
export const askPath = (question: string | null, language: Language): string =>
  `/?${new URLSearchParams({ ...(question ? { q: question } : {}), lang: language }).toString()}`;
