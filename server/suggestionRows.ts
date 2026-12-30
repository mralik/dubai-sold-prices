// The names offered while someone types in the search box, and how they're found.
// The browser reads this, so nothing here may use the database.

import { hasArabic, matchKey } from "./arabic/letters";

export interface Suggestion {
  /** Put in the question. The search reads it as this place and nothing else. */
  ask: string;
  /** The same for an Arabic question. English when the Arabic name would be read as another place. */
  arabicAsk: string;
  name: string;
  arabicName: string;
  kind: "area" | "building";
  sales: number;
  /** The area a building is in. */
  within?: [english: string, arabic: string];
  /** The larger project a tower belongs to. */
  part?: [english: string, arabic: string];
  /** Other names people use. */
  others?: string[];
  /** The name people use for a tower, such as "Shoreline 5". */
  known?: [english: string, arabic: string];
}

/** 0 stands for "the same as the name before it", to keep the file small. */
type Row = [name: string, arabicName: string | 0, ask: string | 0, arabicAsk: string | 0, sales: number, within: number, part: number, others?: string[] | 0, known?: [string, string]];
/** `areas` is how many of the rows, from the first, are areas. */
export interface PackedSuggestions { areas: number; names: [english: string, arabic: string][]; rows: Row[] }

export function packSuggestions(items: Suggestion[]): PackedSuggestions {
  const names: PackedSuggestions["names"] = [];
  const at = new Map<string, number>();
  const index = (pair?: [string, string]) => {
    if (!pair) return -1;
    const key = pair.join("|");
    if (!at.has(key)) at.set(key, names.push(pair) - 1);
    return at.get(key)!;
  };
  const sorted = [...items.filter((item) => item.kind === "area"), ...items.filter((item) => item.kind === "building")];
  return {
    areas: items.filter((item) => item.kind === "area").length,
    rows: sorted.map((item): Row => {
      const row: Row = [item.name, item.arabicName === item.name ? 0 : item.arabicName, item.ask === item.name ? 0 : item.ask, item.arabicAsk === item.arabicName ? 0 : item.arabicAsk, item.sales, index(item.within), index(item.part)];
      if (item.others?.length || item.known) row.push(item.others?.length ? item.others : 0);
      if (item.known) row.push(item.known);
      return row;
    }),
    names,
  };
}

export const unpackSuggestions = ({ areas, names, rows }: PackedSuggestions): Suggestion[] => rows.map(([name, arabic, ask, arabicAsk, sales, within, part, others, known], i) => {
  const arabicName = arabic || name;
  return {
    name, arabicName, ask: ask || name, arabicAsk: arabicAsk || arabicName, sales, kind: i < areas ? "area" : "building",
    ...(within >= 0 ? { within: names[within]! } : {}), ...(part >= 0 ? { part: names[part]! } : {}), ...(others ? { others } : {}), ...(known ? { known } : {}),
  };
});

/** With the names in the form they're compared in, worked out once. */
export interface Searchable { item: Suggestion; names: string[]; /** Its project's name. */ part: string[]; known: string[] }
export const searchable = (items: Suggestion[]): Searchable[] => items.map((item) => ({
  item,
  names: [...new Set([item.name, item.arabicName, ...(item.others ?? [])].map(matchKey))],
  part: (item.part ?? []).map(matchKey),
  known: (item.known ?? []).map(matchKey),
}));

/** Words of a question that start no place name on their own. */
const COMMON = new Set(("a an the is are was what whats did do does how much many where which can i me my show find buy sell sold for of on at to with under over above below between around about price prices cost fair rent rents rental rented yield compare average median "
  + "sale sales apartment apartments flat flats villa villas townhouse townhouses home homes house property properties studio studios bed beds bedroom bedrooms penthouse penthouses ready off plan off-plan sq ft sqft aed last months month year years since monthly yearly "
  + "كم سعر أسعار ايجار إيجار شقة شقق فيلا فلل منزل منازل استوديو بيع مبيعات قارن بين غرفة غرف نوم بغرفة بغرفتي ما هو هي هل من أقل أكثر مليون درهم متوسط العائد").split(" ").map(matchKey));
const COMMON_LIST = [...COMMON];
/** A place name follows these words. */
const BEFORE_PLACE = new Set(["in", "and", "vs", "versus", "or", "at", "near", "compare", "في", "مقابل"].map(matchKey));

export const MOST_SUGGESTED = 7;

export interface Found { /** Where in the text the name starts. */ from: number; items: Suggestion[] }

/** 0 is the best match. A project's towers come right after the project. */
function rank({ names, part, known }: Searchable, key: string): number {
  if (names.includes(key) || known.includes(key)) return 0;
  if (names.some((name) => name.startsWith(key))) return 1;
  if (key.length < 3) return 9;
  if (part.some((name) => name.startsWith(key))) return 1.5;
  if (names.some((name) => name.includes(` ${key}`))) return 2;
  return part.some((name) => name.includes(` ${key}`)) || known.some((name) => name.startsWith(key)) ? 2.5 : 9;
}

/** The places whose names start with the last words typed: "2-bed in shore" finds Shoreline Apartments. */
export function suggest(places: Searchable[], text: string): Found | null {
  const words = [...text.matchAll(/\S+/g)].map((match) => ({ from: match.index, key: matchKey(match[0]) }));
  for (let i = Math.max(0, words.length - 6); i < words.length; i++) {
    const { from, key: first } = words[i]!;
    const key = matchKey(text.slice(from));
    if (key.length < 2 || !first || COMMON.has(first) && (i > 0 || key === first)) continue;
    // "under 20" or "1-bed" is a figure, not the start of a name.
    if (/^\d/.test(key) && (key.length < 4 || !/\p{L}/u.test(key)) && i > 0) continue;
    if (i > 0 && !BEFORE_PLACE.has(words[i - 1]!.key) && (key.length < 3 || COMMON_LIST.some((word) => word.startsWith(key)))) continue;
    const found = places.map((place) => ({ item: place.item, at: rank(place, key) })).filter(({ at }) => at < 9)
      .sort((a, b) => a.at - b.at || Number(b.item.kind === "area") - Number(a.item.kind === "area") || b.item.sales - a.item.sales);
    if (found.length === 0) continue;
    // Nothing to add when the one place found is typed in full.
    if (found.length === 1 && [found[0]!.item.name, found[0]!.item.arabicName].some((name) => matchKey(name) === key)) return null;
    return { from, items: found.slice(0, MOST_SUGGESTED).map(({ item }) => item) };
  }
  return null;
}

/** The question with the place picked put in, and whether it's complete. A comparison needs a second place. */
export function withPlace(text: string, from: number, item: Suggestion): { text: string; complete: boolean } {
  const before = text.slice(0, from);
  const next = `${before}${hasArabic(text) ? item.arabicAsk : item.ask}`;
  if (/^\s*compare\s+$/i.test(before)) return { text: `${next} and `, complete: false };
  return { text: next, complete: !/^\s*قارن(?:\s+بين)?\s+$/.test(before) };
}
