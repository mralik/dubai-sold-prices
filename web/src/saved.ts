// The areas and buildings a visitor has saved. The list stays in this browser: the page that
// shows it loads the figures of every place, so the site isn't told which ones were saved.

import { useSyncExternalStore } from "react";
import type { SavedPlaces } from "../../server/savedPlaces";
import type { Language } from "./language";

export type SavedKind = "areas" | "buildings";
/** A page's address, such as "jvc", and the home it was saved for in the finder, such as "apartment-2", ready or off-plan. */
export interface SavedPlace { slug: string; home: string | null; offPlan: boolean }
/** The last one saved comes first. */
export type Saved = Record<SavedKind, SavedPlace[]>;

const KEY = "saved-places";
const NONE: Saved = { areas: [], buildings: [] };
/** In the browser each place is one word: "jvc", "jvc:apartment-2" or "jvc:apartment-2:off-plan". */
const WORD = /^([a-z0-9-]{1,120})(?::((?:apartment|townhouse|villa)-(?:studio|[1-4]|5\+)|villa-any)(:off-plan)?)?$/;
const wordFor = ({ slug, home, offPlan }: SavedPlace) => (home ? `${slug}:${home}${offPlan ? ":off-plan" : ""}` : slug);

/** Anything unexpected in the browser's copy is left out. */
export function parseSaved(text: string | null): Saved {
  const places = (list: unknown): SavedPlace[] => {
    const found = new Map<string, SavedPlace>();
    for (const word of Array.isArray(list) ? list : []) {
      const [, slug, home, offPlan] = (typeof word === "string" && WORD.exec(word)) || [];
      if (slug && !found.has(slug)) found.set(slug, { slug, home: home ?? null, offPlan: Boolean(offPlan) });
    }
    return [...found.values()];
  };
  try {
    const value = JSON.parse(text ?? "null") as Partial<Record<SavedKind, unknown>> | null;
    return { areas: places(value?.areas), buildings: places(value?.buildings) };
  } catch {
    return NONE;
  }
}

let text: string | null = null;
let list = NONE;
/** Read again each time, as another tab may have changed it. The same list is returned until it changes. */
export function readSaved(): Saved {
  let now: string | null = null;
  try { now = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (now !== text) {
    text = now;
    list = parseSaved(now);
  }
  return list;
}

const listeners = new Set<() => void>();
/** Adds a place, or takes it off the list. Each is there once, for the last home chosen. False when the browser doesn't allow saving. */
export function setSaved(kind: SavedKind, slug: string, on: boolean, home: string | null = null, offPlan = false): boolean {
  const saved = readSaved();
  const others = saved[kind].filter((item) => item.slug !== slug);
  const next: Saved = { ...saved, [kind]: on ? [{ slug, home, offPlan }, ...others] : others };
  try {
    localStorage.setItem(KEY, JSON.stringify({ areas: next.areas.map(wordFor), buildings: next.buildings.map(wordFor) }));
  } catch {
    return false;
  }
  for (const listener of listeners) listener();
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed the list, or the browser brought this page back from memory.
  window.addEventListener("storage", listener);
  window.addEventListener("pageshow", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
    window.removeEventListener("pageshow", listener);
  };
}

export const useSaved = (): Saved => useSyncExternalStore(subscribe, readSaved, () => NONE);

/** The key figures of every place with a page. */
export async function loadSavedPlaces(language: Language): Promise<SavedPlaces> {
  const response = await fetch(language === "ar" ? "/saved-places-ar.json" : "/saved-places.json");
  if (!response.ok) throw new Error(`The figures answered ${response.status}.`);
  return await response.json() as SavedPlaces;
}
