// Buildings and projects, found by name.
//
// A question names a building in the visitor's own words, so this file holds the
// list of names and the matching. The sales of each building are stored together
// (see data/buildings.ts), so an answer reads one or two database rows.

import { isWithin } from "./limits";
import { existsSync, readFileSync } from "node:fs";
import { AREAS } from "./areas";
import { query } from "./database";
import { DATA_MODE } from "./dataMode";
import { displayName } from "./displayName";
import { addMonths, type QueryPlan } from "./plan";
import { CODE_PLACES, PROJECT_GROUPS } from "./projectGroups";
import { generateSales, type SaleRecord } from "./sampleData";
import { editDistance } from "./spelling";

export const BUILDING_SCHEMA = `CREATE TABLE IF NOT EXISTS building_sales (
  building TEXT NOT NULL,
  part     INTEGER NOT NULL,
  data     TEXT NOT NULL,
  PRIMARY KEY (building, part)
) WITHOUT ROWID;
`;

/** [name, official area], most sales first. */
export type BuildingIndex = [name: string, area: string][];

export interface Building {
  /** Normalised name and area, such as "princess tower|Marsa Dubai". */
  key: string;
  name: string;
  norm: string;
  area: string;
}

/** Lower case, with every other character than a letter or digit as a space. Keeps the length. */
const flatten = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, " ");
/** DLD often lists the project as "Residences" and its building as "Residence". */
const singular = (word: string) => word.replace(/^(residence|apartment|tower)s$/, "$1");
export const normalizeName = (text: string) => flatten(text).trim().split(/\s+/).map(singular).join(" ").replace(/^the /, "");
export const buildingKey = (name: string, area: string) => `${normalizeName(name)}|${area}`;

/** "Building A", "Tower 2" and "C-14" only mean something next to a project name. */
export const isGenericName = (name: string) => /^(?:(?:building|tower|block|bldg|cluster|terrace|apartments?|residential|phase|townhouses?) ?)*(?:[a-z]{1,2})? ?\d*$/.test(normalizeName(name));

/** The building and project a sale belongs to. Both are the same when the names match. */
export function saleBuildings(sale: { building_name: string; project_name: string; area_name_en: string }): { key: string; name: string }[] {
  const project = sale.project_name.startsWith("Unspecified") ? "" : sale.project_name.trim();
  const building = sale.building_name.trim();
  const names: string[] = [];
  if (project && /\p{L}/u.test(project)) names.push(project);
  if (building && normalizeName(building) !== normalizeName(project)) {
    if (!isGenericName(building)) names.push(building);
    else if (project) names.push(`${project} ${building}`);
    // "S-11" alone could be anywhere, so it gets the name of its community.
    else if (CODE_PLACES[sale.area_name_en]) names.push(`${building} ${CODE_PLACES[sale.area_name_en]}`);
  }
  const found = new Map(names.map((name) => [buildingKey(name, sale.area_name_en), name]));
  return [...found].map(([key, name]) => ({ key, name }));
}

/** Compact form of a sale. The building and area are stored once, in the key. */
type SaleTuple = [id: string, date: string, project: string, master: string, type: string, rooms: string, registration: string, size: number, price: number, psf: number];

export const toTuple = (sale: SaleRecord): SaleTuple => [
  sale.transaction_id, sale.instance_date, sale.project_name, sale.master_project ?? "", sale.property_type, sale.rooms, sale.registration, sale.size_sqft, sale.price_aed, sale.price_per_sqft,
];

export interface BuildingData {
  index: BuildingIndex;
  sales: Record<string, SaleTuple[]>;
}

/** Groups sales by building. `recentFrom` is the first month whose single sales are kept. */
export function groupByBuilding(sales: (SaleRecord & { building_name: string })[], recentFrom: string): BuildingData & { all: Map<string, SaleRecord[]> } {
  const all = new Map<string, SaleRecord[]>();
  const names = new Map<string, Map<string, number>>();
  for (const sale of sales) {
    for (const { key, name } of saleBuildings(sale)) {
      const list = all.get(key);
      if (list) list.push(sale);
      else all.set(key, [sale]);
      const spellings = names.get(key) ?? new Map<string, number>();
      spellings.set(name, (spellings.get(name) ?? 0) + 1);
      names.set(key, spellings);
    }
  }
  const ordered = [...all].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const index: BuildingIndex = ordered.map(([key]) => {
    const spelling = [...names.get(key)!].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
    return [tidyName(spelling), key.slice(key.indexOf("|") + 1)];
  });
  const recent = ordered.map(([key, list]): [string, SaleTuple[]] => [key, list.filter((sale) => sale.instance_date >= `${recentFrom}-01`).map(toTuple)]);
  return { index, all, sales: Object.fromEntries(recent.filter(([, list]) => list.length > 0)) };
}

const KEEP_CAPS = /^(?:II|III|IV|VI|VII|VIII|IX|XI|MAG|DAMAC|DMS|RP|JVC|JLT|DIFC|MBL|LIV|[A-Z]?\d+[A-Z]?|[A-Z])$/;
/** "PRINCESS TOWER" -> "Princess Tower". Names already in mixed case are left alone. */
export function tidyName(name: string): string {
  const clean = name.replace(/ \? /g, " – ").replace(/\s+/g, " ").trim();
  if (clean !== clean.toUpperCase() || clean.length <= 4) return clean;
  return clean.split(" ").map((word, i) =>
    KEEP_CAPS.test(word) ? word
      : i > 0 && /^(?:AT|BY|OF|THE|AND|IN|ON)$/.test(word) ? word.toLowerCase()
      : word.toLowerCase().replace(/(^|[^\p{L}'’])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase())).join(" ");
}

function loadIndex(): BuildingIndex {
  const injected = (globalThis as { __BUILDING_INDEX__?: BuildingIndex }).__BUILDING_INDEX__;
  if (injected) return injected;
  if (DATA_MODE !== "dld") {
    const seen = new Map<string, [string, string]>();
    for (const sale of generateSales()) seen.set(buildingKey(sale.project_name, sale.area_name_en), [sale.project_name, sale.area_name_en]);
    return [...seen.values()];
  }
  const file = new URL("../data/processed/buildings.index.json", import.meta.url);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as BuildingIndex : [];
}

const BUILDINGS: Building[] = loadIndex().map(([name, area]) => ({ name, area, norm: normalizeName(name), key: buildingKey(name, area) }));
const byKey = new Map(BUILDINGS.map((building) => [building.key, building]));
const byNorm = new Map<string, Building[]>();
for (const building of BUILDINGS) byNorm.set(building.norm, [...(byNorm.get(building.norm) ?? []), building]);
/** Another way to write a building's name. A name in the records always wins. */
const addAlias = (alias: string, building: Building) => { if (!byNorm.has(normalizeName(alias))) byNorm.set(normalizeName(alias), [building]); };
for (const { name, area, aliases = [], known = {} } of PROJECT_GROUPS) {
  const group = byKey.get(buildingKey(name, area));
  if (group) for (const alias of aliases) addAlias(alias, group);
  for (const [tower, label] of Object.entries(known)) {
    const building = byKey.get(buildingKey(tower, area));
    if (!building) continue;
    // "Shoreline 5", "Shoreline Apartments 5", "Shoreline building 5".
    const own = label.slice(label.indexOf(" ") + 1);
    for (const start of [label.slice(0, label.indexOf(" ")), name, ...aliases]) for (const between of [" ", " building ", " tower "]) addAlias(`${start}${between}${own}`, building);
  }
}
for (const building of BUILDINGS) {
  const place = CODE_PLACES[building.area];
  if (!place || !building.norm.endsWith(` ${normalizeName(place)}`)) continue;
  const code = building.norm.slice(0, -normalizeName(place).length - 1);
  if (!isGenericName(code)) continue;
  // "S-11 International City", "S11 in International City", "International City S-11".
  for (const written of new Set([code, code.replace(/ /g, ""), code.replace(/ 0*(?=\d)/g, "")])) for (const text of [`${written} ${place}`, `${written} in ${place}`, `${place} ${written}`]) addAlias(text, building);
}
const LONGEST_NAME = [...byNorm.keys()].reduce((max, name) => Math.max(max, name.split(" ").length), 0);

export const canonicalBuilding = (key: string): string | null => (byKey.has(key) ? key : null);

export const buildingName = (key: string): string => byKey.get(key)?.name ?? key;

const slugNames = new Map<string, Set<string>>();
for (const { key, norm } of BUILDINGS) slugNames.set(norm, (slugNames.get(norm) ?? new Set()).add(key));
/** True when another area has a building of the same name, so an address needs the area too. */
export const buildingSlugIsShared = (key: string): boolean => (slugNames.get(key.slice(0, key.indexOf("|")))?.size ?? 0) > 1;

export function buildingLabel(key: string): string {
  const building = byKey.get(key);
  if (!building) return key;
  // "S-11 International City" already says where it is.
  if (CODE_PLACES[building.area] && building.name.endsWith(` ${CODE_PLACES[building.area]}`)) return building.name;
  const aliases = AREAS.find((area) => area.name === building.area)?.aliases ?? [];
  return `${building.name} (${displayName(building.area, aliases)})`;
}

export interface Token { text: string; start: number; end: number }
export interface Span { start: number; end: number }

export function tokenize(q: string): Token[] {
  return [...flatten(q).matchAll(/[\p{L}\p{N}]+/gu)].map((match) => ({ text: singular(match[0]), start: match.index, end: match.index + match[0].length }));
}

const BED_WORD = /^(?:beds?|bedrooms?|br|bhk|bd|b)$/;

/** False when a number at the edge of the match belongs to something else: "Forte 1 bed", or "Elite Residence 2" read as "Elite Residence". */
function numbersFit(tokens: Token[], to: number): boolean {
  const next = tokens[to];
  if (/^(?:\d|one|two|three|four|five)$/.test(tokens[to - 1]!.text) && next && BED_WORD.test(next.text)) return false;
  // "Bloom Towers, 850 sq ft" gives a size, not the name of an 850th tower.
  return !(next && /^\d{1,3}$/.test(next.text) && !(tokens[to + 1] && (BED_WORD.test(tokens[to + 1]!.text) || /^(?:sq|sqft|sqm|square)$/.test(tokens[to + 1]!.text))));
}

export interface BuildingMatch extends Span { options: Building[] }

/**
 * Buildings named in full. A longer place name wins over a building inside it, and
 * an identical one too: "Burj Khalifa" is the area unless the question says "tower".
 */
export function findExactBuildings(q: string, places: Span[], areas: string[], isCommon: (word: string) => boolean): BuildingMatch[] {
  const tokens = tokenize(q);
  const matches: BuildingMatch[] = [];
  for (let i = 0; i < tokens.length; i++) {
    for (let size = Math.min(LONGEST_NAME, tokens.length - i); size > 0; size--) {
      const words = tokens.slice(i, i + size);
      const options = byNorm.get(words.map((token) => token.text).join(" "));
      if (!options || !numbersFit(tokens, i + size)) continue;
      // "Studio One" is a tower, but "one", "2 studio" and "H1" are not names.
      if (words.every((token) => /^\d+$/.test(token.text) || (isCommon(token.text) && !(size > 1 && /^one$/.test(token.text))))) continue;
      if (size === 1 && /^[qh]\d$/.test(words[0]!.text)) continue;
      // Many one-word names are ordinary words. "Waterfront apartments in JVC" isn't about the Waterfront building in Dubai Marina.
      if (size === 1 && places.length > 0 && !options.some((option) => areas.includes(option.area))) continue;
      const span = { start: words[0]!.start, end: words.at(-1)!.end };
      const next = tokens[i + size]?.text ?? "";
      const covered = places.some((place) => place.start <= span.start && place.end >= span.end);
      const larger = places.some((place) => place.start <= span.start && place.end >= span.end && place.end - place.start > span.end - span.start);
      if (larger || (covered && !/^(?:tower|building)$/.test(next))) continue;
      matches.push({ ...span, options });
      i += size - 1;
      break;
    }
  }
  return matches;
}

/** Unread words next to each other, as one piece. */
function joined(q: string, unused: Span[]): Span[] {
  const phrases: Span[] = [];
  for (const span of unused) {
    const previous = phrases.at(-1);
    if (previous && flatten(q.slice(previous.end, span.start)).trim() === "") previous.end = span.end;
    else phrases.push({ ...span });
  }
  return phrases;
}

/** Part of a building's name, but on its own a word of the question: "best areas" isn't about High Best Tower. */
const EVERYDAY = /^(?:best|developers?|first|future)$/;

/**
 * Buildings named in part, such as "Marina Gate 1" for "The Residences at Marina Gate 1".
 * Only used for words the reader couldn't otherwise place. A single word is enough
 * only when the question names no place at all, and unread words next to each other
 * must all fit: "Narnia Heights" doesn't match every name with "Heights" in it.
 */
export function findPartialBuilding(q: string, unused: Span[], hasPlace: boolean, isCommon: (word: string) => boolean): BuildingMatch | null {
  const tokens = tokenize(q);
  const phrases = joined(q, unused);
  const isUnused = (token: Token) => phrases.some((span) => token.start >= span.start && token.end <= span.end);
  for (let size = Math.min(6, tokens.length); size >= (hasPlace ? 2 : 1); size--) {
    for (let i = 0; i + size <= tokens.length; i++) {
      const words = tokens.slice(i, i + size);
      const edgeIsCommon = [words[0]!, words.at(-1)!].some((token) => isCommon(token.text) && !isUnused(token));
      const wholePhrase = phrases.some((span) => span.start >= words[0]!.start && span.end <= words.at(-1)!.end);
      if (!wholePhrase || edgeIsCommon || !numbersFit(tokens, i + size)) continue;
      if (size === 1 && (words[0]!.text.length < 4 || isGenericName(words[0]!.text) || EVERYDAY.test(words[0]!.text))) continue;
      const text = ` ${words.map((token) => token.text).join(" ")} `;
      const options = BUILDINGS.filter((building) => ` ${building.norm} `.includes(text));
      if (options.length > 0) return { start: words[0]!.start, end: words.at(-1)!.end, options };
    }
  }
  return null;
}

/** How many letters may be wrong in a building's name. Numbers and short words must be right: "Marina Gate 1" isn't "Marina Gate 2". */
const slips = (length: number) => (length < 3 ? 0 : length < 6 ? 1 : 2);

/** How far one word is from another, or null when it isn't a misspelling of it. */
function wordDistance(typed: string, word: string): number | null {
  if (typed === word) return 0;
  if (/\d/.test(typed + word) || Math.abs(typed.length - word.length) > 2) return null;
  const distance = editDistance(typed, word, 2);
  // A wrong first letter is rare, so nothing else may be wrong then.
  return distance <= (typed[0] === word[0] ? slips(Math.min(typed.length, word.length)) : typed.length > 5 ? 1 : 0) ? distance : null;
}

/** How far some words are from a building's name, or from a part of it. */
function nameDistance(typed: string[], name: string[]): number | null {
  // One word is easily an ordinary one, so it must be nearly the whole name: "Tourch" for "Torch Tower", but not "month" for "Monte Carlo".
  if (typed.length === 1) {
    const [word, own] = [typed[0]!, name.filter((part, i) => i === 0 || !isGenericName(part))];
    return own.length === 1 && word.length > 5 && word[0] === own[0]![0] && !/\d/.test(own[0]!) && editDistance(word, own[0]!, 1) === 1 ? 1 : null;
  }
  let best: number | null = null;
  for (let start = 0; start + typed.length <= name.length; start++) {
    let total = 0;
    for (const [i, word] of typed.entries()) {
      const distance = wordDistance(word, name[start + i]!);
      if (distance === null) { total = Infinity; break; }
      total += distance;
    }
    if (total < (best ?? Infinity)) best = total;
  }
  // "Skyview tower" for "Sky View Tower".
  const [whole, wanted] = [typed.join(""), name.join("")];
  if (best === null && typed.length !== name.length && whole.length > 6 && !/\d/.test(whole + wanted) && whole[0] === wanted[0]) {
    const distance = editDistance(whole, wanted, 1);
    if (distance <= 1) best = distance + 0.5;
  }
  return best;
}

/**
 * Buildings with a name close to words the reader couldn't place, nearest first.
 * All the unread words next to each other must fit, so "Narnia Heights" finds nothing.
 */
export function findSimilarBuildings(q: string, unused: Span[], areas: string[], isCommon: (word: string) => boolean): BuildingMatch | null {
  const tokens = tokenize(q);
  let best: (BuildingMatch & { distance: number }) | null = null;
  for (const phrase of joined(q, unused)) {
    const from = tokens.findIndex((token) => token.start >= phrase.start);
    const to = tokens.findLastIndex((token) => token.end <= phrase.end) + 1;
    if (from < 0 || to <= from) continue;
    // Known words beside it may be part of the name too: "marina" in "Marina Gtae 1".
    for (let start = Math.max(0, from - 3); start <= from; start++) {
      for (let end = Math.min(tokens.length, to + 3); end >= to; end--) {
        const words = tokens.slice(start, end);
        if ((start < from && isCommon(words[0]!.text)) || (end > to && isCommon(words.at(-1)!.text)) || !numbersFit(tokens, end)) continue;
        const typed = words.map((token) => token.text);
        if (typed.join("").length < 5 || typed.every((word) => isGenericName(word))) continue;
        const near = BUILDINGS.flatMap((building) => {
          if (areas.length > 0 && !areas.includes(building.area)) return [];
          const name = building.norm.split(" ");
          const distance = nameDistance(typed, name);
          // A nearer name first, then one with fewer words left over. Ties keep the busiest building first.
          return distance === null ? [] : [{ building, distance, order: distance * 10 + Math.max(0, name.length - typed.length) }];
        }).sort((a, b) => a.order - b.order);
        if (near.length === 0) continue;
        const { distance } = near[0]!;
        const longer = !best || end - start > tokenize(q.slice(best.start, best.end)).length;
        if (!best || longer) best = { start: words[0]!.start, end: words.at(-1)!.end, options: near.map(({ building }) => building), distance };
      }
    }
  }
  return best;
}

/** The sales of some buildings that fit the plan. Each sale carries the buildings it was found under. */
export async function loadBuildingSales(plan: QueryPlan): Promise<{ sales: SaleRecord[]; sql: string }> {
  const keys = plan.buildings ?? [];
  const sql = `SELECT building, data\nFROM building_sales\nWHERE building IN (${keys.map(() => "?").join(", ")})`;
  const rows = await query<{ building: string; data: string }>(sql, keys);
  const from = `${plan.dateFrom}-01`;
  const before = `${addMonths(plan.dateTo, 1)}-01`;
  const sales: SaleRecord[] = [];
  for (const row of rows) {
    const area = row.building.slice(row.building.indexOf("|") + 1);
    for (const [id, date, project, master, type, rooms, registration, size, price, psf] of JSON.parse(row.data) as SaleTuple[]) {
      if (date < from || date >= before) continue;
      if (plan.propertyType !== "any" && type !== plan.propertyType) continue;
      if (plan.compareRooms ? !plan.compareRooms.some((wanted) => wanted === rooms) : plan.rooms !== "any" && rooms !== plan.rooms) continue;
      if (plan.size && !isWithin(size, plan.size)) continue;
      if (plan.registration !== "any" && registration !== plan.registration) continue;
      sales.push({
        transaction_id: id, instance_date: date, area_name_en: area, master_project: master, project_name: project,
        property_type: type as SaleRecord["property_type"], rooms: rooms as SaleRecord["rooms"], registration: registration as SaleRecord["registration"],
        size_sqft: size, price_aed: price, price_per_sqft: psf, building_keys: [row.building],
      });
    }
  }
  return { sales, sql };
}

/** One list without repeats, for a building compared with its own area or project. */
export function mergeSales(sales: SaleRecord[]): SaleRecord[] {
  const byId = new Map<string, SaleRecord>();
  for (const sale of sales) {
    const known = byId.get(sale.transaction_id);
    if (known) known.building_keys = [...(known.building_keys ?? []), ...(sale.building_keys ?? [])];
    else byId.set(sale.transaction_id, { ...sale });
  }
  return [...byId.values()];
}
