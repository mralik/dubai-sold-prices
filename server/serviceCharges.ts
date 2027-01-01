// The yearly service charge approved for a building's homes, in dirhams per sq ft.
// data/serviceCharges.ts matches the Land Department's list to the buildings; the rule
// for which figure a building gets is here. When in doubt, a building gets none.

import { existsSync, readFileSync } from "node:fs";
import { DATA_MODE } from "./dataMode";

export interface ServiceCharge { rate: number; year: number }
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
}
/** A building, with the register's ids of the projects in its sales. */
export interface ChargedBuilding { key: string; projects: number[] }

/** Budgets this far apart in one project don't make one figure. */
export const MAX_SPREAD = 1.2;
/** Some buildings pay a second budget for areas they share, so neither is the whole charge. */
const SHARED = /\bshared\b|\bcommon area|\bmaster community\b|community - /i;
/** Budgets for plots without homes in use. */
const EMPTY = /vacant|undeveloped|under construction|permised/i;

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
    const now = all.filter((budget) => budget.year === year);
    if (now.some((budget) => SHARED.test(budget.name)) || shared.some((budget) => budget.year === year && budget.name.toLowerCase().includes(name))) continue;
    const homes = now.filter((budget) => !EMPTY.test(budget.name));
    // A tower's own budget, when its project has several.
    const exact = homes.filter((budget) => budget.names[0] === name);
    const rates = (exact.length ? exact : homes).map((budget) => budget.rate).sort((a, b) => a - b);
    if (!rates.length || homes.some((budget) => !budget.full) || rates[0]! <= 0 || rates.at(-1)! > rates[0]! * MAX_SPREAD) continue;
    const middle = rates.length >> 1;
    result[key] = { rate: twoDecimals(rates.length % 2 ? rates[middle]! : (rates[middle - 1]! + rates[middle]!) / 2), year };
  }
  return result;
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

/** A building's charge, and the kind of home it's for. */
export function serviceCharge(key: string, types: string[], all = loadServiceCharges()): (ServiceCharge & { type: string; asOf: string }) | null {
  const own = all?.buildings[key];
  const type = types[0];
  if (!all || !own || !type) return null;
  const main = [...new Set(types)].find((item) => types.filter((other) => other === item).length >= types.length * ONE_KIND);
  return main && (main !== "apartment" || own.rate >= LOWEST_FOR_APARTMENTS) ? { ...own, type: main, asOf: all.asOf } : null;
}
