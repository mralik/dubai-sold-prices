// How prices changed in a year, for one kind of home in one place.
//
// The median of all sales moves when different buildings sell, even if no price
// does. So each project is compared only with itself, ready and off-plan apart,
// and the place's figure is the average of its projects' changes. The map uses
// these. They're worked out once from the yearly sales (data/priceChanges.ts).

import { existsSync, readFileSync } from "node:fs";
import { percentile } from "./aggregate";
import { COMMUNITY_DEFINITIONS } from "./communities";
import { query } from "./database";
import { DATA_INFO, DATA_MODE } from "./dataMode";
import { placeKey } from "./history";
import { MAP_HOMES } from "./mapHomes";
import { addMonths } from "./plan";
import { isBlankPlaceName } from "./projectLabel";
import type { SaleRecord } from "./sampleData";

/** Sales a project needs in each of the two years. */
export const MIN_PROJECT_SALES = 5;
/** Sales a place needs in each year, over the projects compared. */
export const MIN_YEAR_SALES = 20;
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

/** The change for sales of one kind of home in one place. Null without enough alike sales for a reliable figure. */
export function changeOf(latest: ChangeSale[], earlier: ChangeSale[]): PriceChange | null {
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
  return { change: Math.round(averageChange(pairs) * 10) / 10 + 0, sales, before, projects: new Set(compared.map(([now]) => now[0]!.project_name.trim().toLowerCase())).size };
}

/** Changes from the 12 months before `from` to the 12 months that start there. */
export function buildPriceChanges(all: ChangeSale[], from: string): PriceChanges {
  const start = `${from}-01`, end = `${addMonths(from, 12)}-01`, previous = `${addMonths(from, -12)}-01`;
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
  return Object.fromEntries([...places].flatMap(([key, place]) => {
    const found = [...place].flatMap(([home, [latest, earlier]]): [string, PriceChange][] => { const change = changeOf(latest, earlier); return change ? [[home, change]] : []; });
    return found.length ? [[key, Object.fromEntries(found)]] : [];
  }));
}

/** Empty until data/priceChanges.ts has run. The map then doesn't offer this view. */
export async function loadPriceChanges(): Promise<PriceChanges> {
  if (DATA_MODE === "dld") {
    const file = new URL("../data/processed/priceChanges.json", import.meta.url);
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as PriceChanges : {};
  }
  const sales = await query<ChangeSale>("SELECT instance_date, area_name_en, master_project, project_name, property_type, rooms, registration, size_sqft, price_per_sqft\nFROM sales");
  return buildPriceChanges(sales, addMonths(DATA_INFO.to, -11));
}
