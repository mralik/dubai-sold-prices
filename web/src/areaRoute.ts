// Addresses of the area pages. The language is in the address, so each page can
// be shared and found in search on its own: /areas/jvc and /ar/areas/jvc.

import type { Language } from "./language";

export interface AreaRoute { language: Language; /** Null for the list of areas. */ slug: string | null }

export function readAreaRoute(pathname: string): AreaRoute | null {
  const match = /^(\/ar)?\/areas(?:\/([a-z0-9-]+))?\/?$/.exec(pathname);
  return match && { language: match[1] ? "ar" : "en", slug: match[2] ?? null };
}

export const areaPath = (slug: string | null, language: Language): string => `${language === "ar" ? "/ar" : ""}/areas${slug ? `/${slug}` : ""}`;

/** The map of all areas. */
export const mapPath = (language: Language): string => areaPath("map", language);

/** The search page, in the language being read, with a question to answer. */
export const askPath = (question: string | null, language: Language): string =>
  `/?${new URLSearchParams({ ...(question ? { q: question } : {}), lang: language }).toString()}`;
