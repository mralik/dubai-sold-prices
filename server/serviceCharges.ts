// The yearly service charge approved for a building's homes, in dirhams per sq ft.
// data/serviceCharges.ts matches the Land Department's list to the buildings; the rule
// for which figure a building gets is here. When in doubt, a building gets none.

import { existsSync, readFileSync } from "node:fs";
import { DATA_MODE } from "./dataMode";

export interface ServiceCharge {
  rate: number; year: number;
  /** The budgets of the years before, newest first, when there are at least MIN_YEARS in a row with this one. */
  earlier?: { year: number; rate: number }[];
  /** Years whose budget has other kinds of cost than the year before, so the two aren't like for like. */
  changed?: number[];
}
/** `asOf` is the day the list was exported. Buildings are under their keys, such as "princess tower|Marsa Dubai". */
export interface ServiceCharges { asOf: string; buildings: Record<string, ServiceCharge> }

/** One approved yearly budget for homes. A project can have several: one for each tower, say. */
export interface Budget {
  id: string; name: string; /** Tidied names it goes by: its own and its project's. */ names: string[];
  /** The register's id of its project, or null. */
  project: number | null;
  /** In small letters. */
  community: string; year: number; rate: number;
  /** It has management, maintenance and a reserve fund, as every full budget does, and isn't mostly one line for shared services. */
  full: boolean;
  /** Dirhams per sq ft for each kind of cost. */
  items?: Record<string, number>;
}
/** A building, with the register's ids of the projects in its sales. */
export interface ChargedBuilding { key: string; projects: number[] }

/** Budgets this far apart in one project don't make one figure. */
export const MAX_SPREAD = 1.2;
/** Some buildings pay a second budget for areas they share, so neither is the whole charge. */
const SHARED = /\bshared\b|\bcommon area|\bmaster community\b|community - /i;
/** Budgets for plots without homes in use. */
const EMPTY = /vacant|undeveloped|under construction|permised/i;

/** Fewer years than this in a row don't make a history. */
export const MIN_YEARS = 3;
/** The most years shown, with the newest. */
const MAX_YEARS = 5;
/** A budget this many times the next year's, or the other way round, is probably for part of a year or part of the building. */
const MAX_JUMP = 1.5;
/** Kinds of cost that come or go count as a change from this share of the year's charge. */
const ITEMS_CHANGED = 0.05;

/** Whether kinds of cost that only one of the two years has make up a real part of the charge. */
function itemsChanged(now: Budget[], before: Budget[], rate: number): boolean {
  const total = (budgets: Budget[], item: string) => budgets.reduce((sum, { items }) => sum + (items?.[item] ?? 0), 0) / budgets.length;
  const items = new Set([...now, ...before].flatMap((budget) => Object.keys(budget.items ?? {})));
  return [...items].reduce((sum, item) => {
    const [a, b] = [total(now, item), total(before, item)];
    return sum + (a === 0 || b === 0 ? Math.abs(a - b) : 0);
  }, 0) >= rate * ITEMS_CHANGED;
}

/** To the fils, as the list gives it. A half always rounds up: 17.545 is 17.55. */
export const twoDecimals = (rate: number): number => Math.round(Math.round(rate * 10_000) / 100) / 100;

/** The communities the list uses for each official area, learned from budgets with a project id. */
export function communitiesOf(buildings: ChargedBuilding[], budgets: Budget[]): Map<string, Set<string>> {
  const byProject = new Map<number, Set<string>>();
  for (const { project, community } of budgets) if (project !== null && community !== "unspecified") byProject.set(project, (byProject.get(project) ?? new Set()).add(community));
  const found = new Map<string, Set<string>>();
  for (const { key, projects } of buildings) {
    if (projects.length !== 1) continue;
    const area = key.slice(key.lastIndexOf("|") + 1);
    for (const community of byProject.get(projects[0]!) ?? []) found.set(area, (found.get(area) ?? new Set()).add(community));
  }
  return found;
}

export function matchCharges(buildings: ChargedBuilding[], budgets: Budget[], since: number): Record<string, ServiceCharge> {
  const index = <K>(keys: (budget: Budget) => K[]) => {
    const map = new Map<K, Budget[]>();
    for (const budget of budgets) for (const key of new Set(keys(budget))) map.set(key, [...(map.get(key) ?? []), budget]);
    return map;
  };
  const byProject = index((budget) => (budget.project === null ? [] : [budget.project]));
  const byName = index((budget) => budget.names);
  const shared = budgets.filter((budget) => SHARED.test(budget.name));
  const communities = communitiesOf(buildings, budgets);
  const placed = new Set([...communities.values()].flatMap((names) => [...names]));
  const areas = new Map<string, Set<string>>();
  for (const { key } of buildings) {
    const split = key.lastIndexOf("|");
    areas.set(key.slice(0, split), (areas.get(key.slice(0, split)) ?? new Set()).add(key.slice(split + 1)));
  }
  const result: Record<string, ServiceCharge> = {};
  for (const { key, projects } of buildings) {
    const split = key.lastIndexOf("|");
    const [name, area] = [key.slice(0, split), key.slice(split + 1)];
    const own = projects.length === 1 ? byProject.get(projects[0]!) ?? [] : [];
    // By name: in a community of this area, or in one not known to be elsewhere when the name is the only one of its kind.
    const sameName = byName.get(name) ?? [];
    const unique = areas.get(name)!.size === 1 && new Set(sameName.map((budget) => budget.community)).size === 1;
    const named = sameName.filter((budget) => (communities.get(area)?.has(budget.community) || (unique && !placed.has(budget.community)))
      && (budget.project === null || projects.length === 0 || projects.includes(budget.project)));
    const all = own.length ? own : named;
    const year = Math.max(...all.map((budget) => budget.year));
    if (!all.length || year < since) continue;
    const newest = clearCharge(all, shared, name, year);
    if (!newest) continue;
    // Back to the first year without a clear figure, with other budgets (a tower added later could pay another rate), or with a jump too big to trust.
    const ids = (used: Budget[]) => used.map(({ id }) => id).sort().join();
    const years = [newest];
    while (years.length < MAX_YEARS) {
      const before = clearCharge(all, shared, name, year - years.length);
      const after = years.at(-1)!;
      if (!before || ids(before.used) !== ids(newest.used) || Math.max(before.rate / after.rate, after.rate / before.rate) > MAX_JUMP) break;
      years.push(before);
    }
    const changed = years.slice(0, -1).flatMap(({ rate, used }, i) => (itemsChanged(used, years[i + 1]!.used, rate) ? [year - i] : []));
    result[key] = { rate: newest.rate, year, ...(years.length >= MIN_YEARS ? { earlier: years.slice(1).map(({ rate }, i) => ({ year: year - 1 - i, rate })), ...(changed.length ? { changed } : {}) } : {}) };
  }
  return result;
}

/** The one clear figure of a year, with the budgets it comes from. */
function clearCharge(all: Budget[], shared: Budget[], name: string, year: number): { rate: number; used: Budget[] } | null {
  const now = all.filter((budget) => budget.year === year);
  if (now.some((budget) => SHARED.test(budget.name)) || shared.some((budget) => budget.year === year && budget.name.toLowerCase().includes(name))) return null;
  const homes = now.filter((budget) => !EMPTY.test(budget.name));
  // A tower's own budget, when its project has several.
  const exact = homes.filter((budget) => budget.names[0] === name);
  const used = exact.length ? exact : homes;
  const rates = used.map((budget) => budget.rate).sort((a, b) => a - b);
  if (!rates.length || homes.some((budget) => !budget.full) || rates[0]! <= 0 || rates.at(-1)! > rates[0]! * MAX_SPREAD) return null;
  const middle = rates.length >> 1;
  return { rate: twoDecimals(rates.length % 2 ? rates[middle]! : (rates[middle - 1]! + rates[middle]!) / 2), used };
}

let loaded: ServiceCharges | null | undefined;
/** Null without the list, and with the sample data. */
export function loadServiceCharges(): ServiceCharges | null {
  if (loaded !== undefined) return loaded;
  const file = new URL("../data/processed/serviceCharges.json", import.meta.url);
  return loaded = DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as ServiceCharges | null : null;
}

/** An apartment building below this has only part of its charge in the list. */
export const LOWEST_FOR_APARTMENTS = 8;
/** Nearly all of a building's sales must be of one kind of home, because apartments and villas pay different charges. */
const ONE_KIND = 0.95;

/** The history with at most this many years, the newest included. Empty when too few are left. */
export function lastYears({ earlier = [], changed = [] }: Pick<ServiceCharge, "earlier" | "changed">, most: number): Pick<ServiceCharge, "earlier" | "changed"> {
  const kept = earlier.slice(0, most - 1);
  if (kept.length < MIN_YEARS - 1) return {};
  const known = changed.filter((year) => year > kept.at(-1)!.year);
  return { earlier: kept, ...(known.length ? { changed: known } : {}) };
}

/** A building's charge, and the kind of home it's for. */
export function serviceCharge(key: string, types: string[], all = loadServiceCharges()): (ServiceCharge & { type: string; asOf: string }) | null {
  const own = all?.buildings[key];
  const type = types[0];
  if (!all || !own || !type) return null;
  const main = [...new Set(types)].find((item) => types.filter((other) => other === item).length >= types.length * ONE_KIND);
  if (!main || (main === "apartment" && own.rate < LOWEST_FOR_APARTMENTS)) return null;
  const { earlier, changed, ...newest } = own;
  const partial = main === "apartment" ? earlier?.findIndex(({ rate }) => rate < LOWEST_FOR_APARTMENTS) ?? -1 : -1;
  return { ...newest, ...lastYears({ earlier, changed }, partial < 0 ? MAX_YEARS : partial + 1), type: main, asOf: all.asOf };
}
