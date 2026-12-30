// Arabic place names.
//
// places.json holds the names people use, written by hand. The official names of
// areas, projects and buildings come from the DLD data (data/arabicNames.ts).
// A place with no good Arabic name keeps its English one.

import { existsSync, readFileSync } from "node:fs";
import { normalizeName } from "../buildings";
import { DATA_MODE } from "../dataMode";
import { CODE_PLACES, knownAs, PROJECT_GROUPS } from "../projectGroups";
import { hasArabic, matchKey } from "./letters";
import places from "./places.json";

export interface ArabicNames {
  /** Official area name -> Arabic. */
  areas: Record<string, string>;
  /** Communities, for showing only: a question can only name the ones the reader knows. */
  communities: Record<string, string>;
  /** [English name, Arabic name] of buildings and projects. */
  buildings: [english: string, arabic: string][];
  /** Arabic names shared by several buildings, so a question can't use them. */
  shared: string[];
}

function load(): ArabicNames {
  const injected = (globalThis as { __ARABIC_NAMES__?: ArabicNames }).__ARABIC_NAMES__;
  if (injected) return injected;
  const file = new URL("../../data/processed/arabicNames.json", import.meta.url);
  return DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as ArabicNames : { areas: {}, communities: {}, buildings: [], shared: [] };
}

const names = load();
const toArabic = new Map<string, string>();
/** Matching key of an Arabic name -> the English name the question reader knows. */
const toEnglish = new Map<string, string>();
const add = (map: Map<string, string>, key: string, value: string) => { if (!map.has(key)) map.set(key, value); };

// Hand-written names first, so they win over the official ones.
for (const { en, ar } of places) {
  for (const name of en) add(toArabic, name.toLowerCase(), ar[0]!);
  for (const name of ar) add(toEnglish, matchKey(name), en[0]!);
}
for (const [english, arabic] of Object.entries(names.areas)) {
  add(toArabic, english.toLowerCase(), arabic);
  add(toEnglish, matchKey(arabic), english);
}
for (const [english, arabic] of Object.entries(names.communities)) add(toArabic, english.toLowerCase(), arabic);
const shared = new Set(names.shared.map(matchKey));
const buildingNames = new Map<string, string>();
for (const [english, arabic] of names.buildings) {
  add(buildingNames, normalizeName(english), arabic);
  if (!shared.has(matchKey(arabic))) add(toEnglish, matchKey(arabic), english);
}
// Projects we grouped have no Arabic name in the records. A single word, such as "شمس" (sun), is too common to read as one.
for (const { name, arabic } of PROJECT_GROUPS) {
  add(buildingNames, normalizeName(name), arabic);
  if (arabic.includes(" ")) add(toEnglish, matchKey(arabic), name);
}
// The start of a name works when every building that starts with it has the same English start:
// "مارينا جيت" -> "Marina Gate", which the reader then offers as a choice.
const starts = new Map<string, string[] | null>();
for (const [english, arabic] of names.buildings) {
  const words = matchKey(arabic).split(" ");
  for (let size = 2; size < words.length; size++) {
    const start = words.slice(0, size).join(" ");
    const parts = normalizeName(english).split(" ");
    const known = starts.get(start);
    if (known === null) continue;
    const same = known ? known.filter((word, index) => word === parts[index] && known.slice(0, index).every((other, at) => other === parts[at])) : parts.slice(0, -1);
    starts.set(start, same.length >= 2 ? same : null);
  }
}
for (const [start, english] of starts) if (english) add(toEnglish, start, english.join(" "));

export const PLACE_KEYS: ReadonlyMap<string, string> = toEnglish;

const codePlaces = [...new Set(Object.values(CODE_PLACES))];
/** "S-11 International City" -> "S-11 المدينة العالمية". A code is written the same in both languages. */
function coded(name: string): string | null {
  const place = codePlaces.find((item) => name.endsWith(` ${item}`));
  const code = place && name.slice(0, -place.length - 1);
  const arabic = place && toArabic.get(place.toLowerCase());
  return code && arabic && /^[A-Z]{0,2}[ -]?\d+$/i.test(code) ? `${code} ${arabic}` : null;
}

const one = (name: string): string => toArabic.get(name.toLowerCase()) ?? buildingNames.get(normalizeName(name)) ?? coded(name) ?? name;

/** "JVC (Al Barsha South Fourth)" -> "قرية جميرا الدائرية (البرشاء جنوب الرابعة)". */
export function arabicPlace(label: string): string {
  if (hasArabic(label)) return label;
  const mostly = /^(?:(.*) · )?mostly (.+)$/.exec(label);
  if (mostly) return `${mostly[1] ? `${arabicPlace(mostly[1])} · ` : ""}معظمها ${mostly[2]!.split(", ").map(one).join("، ")}`;
  const whole = one(label);
  if (whole !== label) return whole;
  const parts = /^(.+) \(([^()]+)\)$/.exec(label);
  if (!parts) return label;
  const [name, area] = [one(parts[1]!), one(parts[2]!)];
  return name === area ? name : `${name} (${area})`;
}

/** The name people use for a tower, in both languages: "Shoreline 5", "شورلاين 5". */
export function knownNames(name: string, area: string): [english: string, arabic: string] | null {
  const found = knownAs(name, area);
  if (!found) return null;
  const own = found.label.slice(found.label.indexOf(" ") + 1);
  return [found.label, found.group.arabicShort ? `${found.group.arabicShort} ${arabicPlace(own)}` : found.label];
}

/** The name to put in an Arabic question. Stays English when the Arabic name would find a different place. */
export function askablePlace(name: string): string {
  const arabic = one(name);
  const back = toEnglish.get(matchKey(arabic));
  return back && one(back) === arabic && (back.toLowerCase() === name.toLowerCase() || sameEntry(back, name)) ? arabic : name;
}
const sameEntry = (a: string, b: string) => normalizeName(a) === normalizeName(b)
  || places.some(({ en }) => [a, b].every((name) => en.some((value) => value.toLowerCase() === name.toLowerCase())));
