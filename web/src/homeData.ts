// What a ready-made home page is drawn from (data/cfPages.tsx), so opening it needs no requests.

import type { Meta, Snapshot } from "./api";
import type { Language } from "./language";

export interface HomeData {
  meta: Meta;
  snapshot: Snapshot;
  /** The language the page and its snapshot are written in. */
  language: Language;
}

export function embeddedHomeData(): HomeData | null {
  const text = document.getElementById("home-data")?.textContent;
  return text ? JSON.parse(text) as HomeData : null;
}
