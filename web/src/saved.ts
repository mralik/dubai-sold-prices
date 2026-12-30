// The areas and buildings a visitor has saved. The list stays in this browser: the page that
// shows it loads the figures of every place, so the site isn't told which ones were saved.

import { useSyncExternalStore } from "react";
import type { SavedPlaces } from "../../server/savedPlaces";
import type { Language } from "./language";

export type SavedKind = "areas" | "buildings";
/** Addresses of pages, such as "jvc". The last one saved comes first. */
export type Saved = Record<SavedKind, string[]>;

const KEY = "saved-places";
const NONE: Saved = { areas: [], buildings: [] };

/** Anything unexpected in the browser's copy is left out. */
export function parseSaved(text: string | null): Saved {
  try {
    const value = JSON.parse(text ?? "null") as Partial<Record<SavedKind, unknown>> | null;
    const slugs = (list: unknown) => (Array.isArray(list) ? [...new Set(list.filter((slug): slug is string => typeof slug === "string" && /^[a-z0-9-]{1,120}$/.test(slug)))] : []);
    return { areas: slugs(value?.areas), buildings: slugs(value?.buildings) };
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
/** Adds a place, or takes it off the list. False when the browser doesn't allow saving. */
export function setSaved(kind: SavedKind, slug: string, on: boolean): boolean {
  const saved = readSaved();
  const others = saved[kind].filter((item) => item !== slug);
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...saved, [kind]: on ? [slug, ...others] : others }));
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
