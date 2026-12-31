// How prices changed in a year, for one kind of home in one place.
//
// The median of all sales moves when different buildings sell, even if no price
// does. So each project is compared only with itself, ready and off-plan apart,
// and the place's figure is the average of its projects' changes. The map uses
// these. They're worked out once from the yearly sales (data/priceChanges.ts).

import { existsSync, readFileSync } from "node:fs";
import { percentile } from "./aggregate";
import { CHANGE_PERIODS, MIN_PROJECT_SALES, MIN_YEAR_SALES } from "./changeRules";
import { COMMUNITY_DEFINITIONS } from "./communities";
import { query } from "./database";
import { DATA_INFO, DATA_MODE } from "./dataMode";
import { placeKey } from "./history";
import { MAP_HOMES } from "./mapHomes";
import { addMonths } from "./plan";
import { isBlankPlaceName } from "./projectLabel";
import type { SaleRecord } from "./sampleData";

export { MIN_PROJECT_SALES, MIN_YEAR_SALES };
/** A project counts only if its homes were of a similar size in both years: medians within 15%. */
export const MAX_SIZE_GAP = 0.15;
/** Figures that could be off by more than this many points are left out. */
export const MAX_MARGIN = 5;
const REDRAWS = 300;

export interface PriceChange {
  /** Percent, to one decimal. */
  change: number;
  /** Sales compared, in the latest 12 months and the 12 before. */
  sales: number;
  before: number;
  projects: number;
}

/** Place ("area:Marsa Dubai") -> home ("apartment:1") -> change. */
export type PriceChanges = Record<string, Record<string, PriceChange>>;

export type ChangeSale = Pick<SaleRecord, "instance_date" | "area_name_en" | "master_project" | "project_name" | "property_type" | "rooms" | "registration" | "size_sqft" | "price_per_sqft">;

const sorted = (sales: ChangeSale[], field: "price_per_sqft" | "size_sqft") => sales.map((sale) => sale[field]).sort((a, b) => a - b);

/** Repeatable random numbers from 0 to 1, so the same sales always give the same figures. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

interface Pair { /** Price per sq ft in each year, low to high. */ now: number[]; before: number[] }

/** The average of the projects' changes. A project counts for as many sales as its smaller year has. */
function averageChange(pairs: Pair[]): number {
  const weight = ({ now, before }: Pair) => Math.min(now.length, before.length);
  return pairs.reduce((sum, pair) => sum + weight(pair) * (percentile(pair.now, 0.5)! / percentile(pair.before, 0.5)! - 1), 0) / pairs.reduce((sum, pair) => sum + weight(pair), 0) * 100;
}

/** How far the change could be off, in points: half the range that 90% of re-draws of the same sales fall in. */
function marginOf(pairs: Pair[]): number {
  const random = randomFrom(20261);
  const redraw = (prices: number[]) => prices.map(() => prices[Math.floor(random() * prices.length)]!).sort((a, b) => a - b);
  const changes = Array.from({ length: REDRAWS }, () => averageChange(pairs.map(({ now, before }) => ({ now: redraw(now), before: redraw(before) })))).sort((a, b) => a - b);
  return (percentile(changes, 0.95)! - percentile(changes, 0.05)!) / 2;
}

/** The projects to compare, with their sales in the two years. Null without enough alike sales for a reliable figure. */
function comparedProjects(latest: ChangeSale[], earlier: ChangeSale[]): { compared: [ChangeSale[], ChangeSale[]][]; result: PriceChange } | null {
  const projects = new Map<string, [ChangeSale[], ChangeSale[]]>();
  for (const [year, sales] of [latest, earlier].entries()) for (const sale of sales) {
    // Sales without a project name can be of any building.
    if (isBlankPlaceName(sale.project_name)) continue;
    const key = `${sale.registration}|${sale.project_name.trim().toLowerCase()}`;
    let project = projects.get(key);
    if (!project) projects.set(key, (project = [[], []]));
    project[year as 0 | 1].push(sale);
  }
  // In a fixed order, so the margin doesn't depend on how the sales were read.
  const compared = [...projects].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, years]) => years).filter(([now, before]) => {
    if (now.length < MIN_PROJECT_SALES || before.length < MIN_PROJECT_SALES) return false;
    const [a, b] = [now, before].map((sales) => percentile(sorted(sales, "size_sqft"), 0.5)!) as [number, number];
    return Math.max(a, b) / Math.min(a, b) <= 1 + MAX_SIZE_GAP;
  });
  const sales = compared.reduce((sum, [now]) => sum + now.length, 0);
  const before = compared.reduce((sum, [, old]) => sum + old.length, 0);
  if (sales < MIN_YEAR_SALES || before < MIN_YEAR_SALES) return null;

  const pairs = compared.map(([now, old]): Pair => ({ now: sorted(now, "price_per_sqft"), before: sorted(old, "price_per_sqft") }));
  if (marginOf(pairs) > MAX_MARGIN) return null;
  // Adding 0 turns -0 into 0.
  return { compared, result: { change: Math.round(averageChange(pairs) * 10) / 10 + 0, sales, before, projects: new Set(compared.map(([now]) => now[0]!.project_name.trim().toLowerCase())).size } };
}

/** The change for sales of one kind of home in one place. */
export const changeOf = (latest: ChangeSale[], earlier: ChangeSale[]): PriceChange | null => comparedProjects(latest, earlier)?.result ?? null;

/** One project behind a change: its median price per sq ft and sales in the latest 12 months and the 12 before. */
export interface ProjectChange { name: string; psf: number; psfBefore: number; change: number; sales: number; before: number }
/** Projects listed with a change, those that count most first. */
export const PROJECT_ROWS = 5;
export const PERIODS = CHANGE_PERIODS;
export type Period = (typeof PERIODS)[number];
export type Status = "ready" | "off-plan";
export interface StatusChange extends PriceChange { rows: ProjectChange[] }
/** Place -> home -> ready and off-plan apart. For the page that ranks areas (server/changeRanking.ts). */
export type StatusChanges = Record<string, Record<string, Partial<Record<Status, StatusChange>>>>;

/** The same change for ready or off-plan sales alone, with the projects behind it. */
export function statusChangeOf(latest: ChangeSale[], earlier: ChangeSale[], status: Status): StatusChange | null {
  const found = comparedProjects(latest.filter((sale) => sale.registration === status), earlier.filter((sale) => sale.registration === status));
  if (!found) return null;
  const rows = found.compared.map(([now, old]): ProjectChange => {
    const [psf, psfBefore] = [now, old].map((sales) => percentile(sorted(sales, "price_per_sqft"), 0.5)!) as [number, number];
    return { name: now[0]!.project_name.trim(), psf: Math.round(psf), psfBefore: Math.round(psfBefore), change: Math.round((psf / psfBefore - 1) * 1000) / 10 + 0, sales: now.length, before: old.length };
  }).sort((a, b) => Math.min(b.sales, b.before) - Math.min(a.sales, a.before) || b.sales - a.sales || (a.name < b.name ? -1 : 1));
  return { ...found.result, rows: rows.slice(0, PROJECT_ROWS) };
}

/** Each place's sales of each kind of home, in the `months` that start with `from` and as many before. */
function twoPeriods(all: ChangeSale[], from: string, months: number): Map<string, Map<string, [ChangeSale[], ChangeSale[]]>> {
  const start = `${from}-01`, end = `${addMonths(from, months)}-01`, previous = `${addMonths(from, -months)}-01`;
  const homes = new Set(MAP_HOMES.map(([type, rooms]) => `${type}:${rooms}`));
  const places = new Map<string, Map<string, [ChangeSale[], ChangeSale[]]>>();
  for (const sale of all) {
    const home = `${sale.property_type}:${sale.rooms}`;
    if (sale.instance_date < previous || sale.instance_date >= end || !homes.has(home)) continue;
    const communities = COMMUNITY_DEFINITIONS.filter((community) => community.values.includes(sale.master_project ?? "") || (community.projects ?? []).includes(sale.project_name));
    for (const key of [placeKey({ kind: "area", name: sale.area_name_en }), ...communities.map(({ name }) => placeKey({ kind: "community", name }))]) {
      let place = places.get(key);
      if (!place) places.set(key, (place = new Map()));
      let years = place.get(home);
      if (!years) place.set(home, (years = [[], []]));
      years[sale.instance_date >= start ? 0 : 1].push(sale);
    }
  }
  return places;
}

/** One figure for every place and home that has one. */
const each = <T,>(all: ChangeSale[], from: string, months: number, figure: (latest: ChangeSale[], earlier: ChangeSale[]) => T | null): Record<string, Record<string, T>> =>
  Object.fromEntries([...twoPeriods(all, from, months)].flatMap(([key, place]) => {
    const found = [...place].flatMap(([home, [latest, earlier]]): [string, T][] => { const change = figure(latest, earlier); return change ? [[home, change]] : []; });
    return found.length ? [[key, Object.fromEntries(found)]] : [];
  }));

/** Changes from the 12 months before `from` to the 12 months that start there. */
export const buildPriceChanges = (all: ChangeSale[], from: string): PriceChanges => each(all, from, 12, changeOf);

/** From the months before `from` to the `months` that start there. */
export const buildStatusChanges = (all: ChangeSale[], from: string, months: Period = 12): StatusChanges => each(all, from, months, (latest, earlier) => {
  const [ready, offPlan] = [statusChangeOf(latest, earlier, "ready"), statusChangeOf(latest, earlier, "off-plan")];
  return ready || offPlan ? { ...(ready && { ready }), ...(offPlan && { "off-plan": offPlan }) } : null;
});

/** The file with the changes over this many months, without ".json". */
export const statusFile = (months: Period): string => (months === 12 ? "statusChanges" : `statusChanges${months}`);

async function load<T>(name: string, build: (all: ChangeSale[]) => Record<string, T>): Promise<Record<string, T>> {
  if (DATA_MODE === "dld") {
    const file = new URL(`../data/processed/${name}.json`, import.meta.url);
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as Record<string, T> : {};
  }
  const sales = await query<ChangeSale>("SELECT instance_date, area_name_en, master_project, project_name, property_type, rooms, registration, size_sqft, price_per_sqft\nFROM sales");
  return build(sales);
}

/** Empty until data/priceChanges.ts has run. The map then doesn't offer this view. */
export const loadPriceChanges = (): Promise<PriceChanges> => load("priceChanges", (all) => buildPriceChanges(all, addMonths(DATA_INFO.to, -11)));
/** Empty until then too, and the page says so. */
export const loadStatusChanges = (months: Period): Promise<StatusChanges> => load(statusFile(months), (all) => buildStatusChanges(all, addMonths(DATA_INFO.to, 1 - months), months));
