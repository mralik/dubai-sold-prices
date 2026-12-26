// What happened to off-plan prices once the homes were finished, by year of handover.
//
// Each case is one bedroom count in one project: the median price per sq ft in its
// first year on sale against the median in its first year of ready sales. Next to it
// is how ready homes moved over the same time, because a rising market lifts both.
// Worked out once from the yearly sales (data/offPlanHistory.ts). It's history, and
// says nothing about the next handover.

import { existsSync, readFileSync } from "node:fs";
import { percentile } from "./aggregate";
import { DATA_MODE } from "./dataMode";
import { addMonths } from "./plan";
import { MAX_SIZE_GAP } from "./priceChange";
import { isBlankPlaceName } from "./projectLabel";
import type { SaleRecord } from "./sampleData";

/** The records don't give the handover date, so it's taken to be the project's 5th ready sale. */
export const HANDOVER_SALE = 5;
/** Off-plan sales a project needs. */
export const MIN_OFF_PLAN = 20;
/** Sales needed on each side of a case. */
export const MIN_SIDE = 5;
/** An off-plan purchase counts as early when handover was at least this many months away. */
export const MIN_WAIT = 18;
/** Projects a year needs to be shown. */
export const MIN_PROJECTS = 10;
/** Ready sales one home in one project needs in each half-year to show how the market moved. */
export const MIN_HALF = 4;

export interface OffPlanYear {
  /** Year of handover. */
  year: number;
  projects: number;
  /** Projects and bedroom counts compared. */
  cases: number;
  /** Median change in price per sq ft, from the first year on sale to the first year after handover, in percent. */
  change: number;
  /** How ready homes moved over the same time, in percent. */
  ready: number;
  /** Share of cases with a lower price after handover, in percent. */
  lower: number;
}
export interface OffPlanHistory { years: OffPlanYear[]; projects: number; /** The middle time from the first sale to handover, in years. */ wait: number }

export type HistorySale = Pick<SaleRecord, "instance_date" | "project_name" | "property_type" | "rooms" | "registration" | "size_sqft" | "price_per_sqft">;

const median = (values: number[]): number => percentile([...values].sort((a, b) => a - b), 0.5)!;
const shift = (date: string, months: number) => addMonths(date.slice(0, 7), months) + date.slice(7);
const halfOf = (date: string) => Number(date.slice(0, 4)) * 2 + (Number(date.slice(5, 7)) > 6 ? 1 : 0);
const monthsBetween = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };

/** Ready prices per half-year: the middle change of homes in the same projects, linked from one half-year to the next. */
export function readyIndex(sales: HistorySale[]): Map<number, number> {
  const groups = new Map<string, Map<number, number[]>>();
  for (const sale of sales) {
    if (sale.registration !== "ready") continue;
    const key = `${sale.project_name.trim().toLowerCase()}|${sale.rooms}`;
    if (!groups.has(key)) groups.set(key, new Map());
    push(groups.get(key)!, halfOf(sale.instance_date), sale.price_per_sqft);
  }
  const steps = new Map<number, number[]>();
  for (const halves of groups.values()) for (const [half, prices] of halves) {
    const before = halves.get(half - 1);
    if (prices.length >= MIN_HALF && before && before.length >= MIN_HALF) push(steps, half, median(prices) / median(before));
  }
  const index = new Map<number, number>();
  let level = 1;
  for (const half of [...steps.keys()].sort((a, b) => a - b)) {
    if (index.size === 0) index.set(half - 1, 1);
    else if (!index.has(half - 1)) break;
    index.set(half, (level *= median(steps.get(half)!)));
  }
  return index;
}

/** `from` is the first month of the records. A project already on sale then has no known launch. */
export function buildOffPlanHistory(all: HistorySale[], from: string): OffPlanHistory | null {
  const sales = all.filter((sale) => sale.property_type === "apartment" && !isBlankPlaceName(sale.project_name));
  const index = readyIndex(sales);
  const projects = new Map<string, HistorySale[]>();
  for (const sale of sales) push(projects, sale.project_name.trim().toLowerCase(), sale);

  const cases: { year: number; project: string; change: number; ready: number }[] = [];
  const waits = new Map<string, number>();
  for (const [project, own] of projects) {
    const offPlan = own.filter((sale) => sale.registration === "off-plan");
    if (offPlan.length < MIN_OFF_PLAN) continue;
    const launch = offPlan.reduce((first, sale) => (sale.instance_date < first ? sale.instance_date : first), "9");
    if (launch < `${addMonths(from, 2)}-01`) continue;
    const ready = own.filter((sale) => sale.registration === "ready" && sale.instance_date > launch);
    const handover = ready.map((sale) => sale.instance_date).sort()[HANDOVER_SALE - 1];
    if (!handover) continue;
    const firstYear = shift(launch, 12), latest = shift(handover, -MIN_WAIT), settled = shift(handover, 12);
    for (const rooms of new Set(offPlan.map((sale) => sale.rooms))) {
      const bought = offPlan.filter((sale) => sale.rooms === rooms && sale.instance_date < firstYear && sale.instance_date < latest);
      const after = ready.filter((sale) => sale.rooms === rooms && sale.instance_date >= handover && sale.instance_date < settled);
      if (bought.length < MIN_SIDE || after.length < MIN_SIDE) continue;
      const [a, b] = [bought, after].map((list) => median(list.map((sale) => sale.size_sqft))) as [number, number];
      const levels = [bought, after].map((list) => list.flatMap((sale) => index.get(halfOf(sale.instance_date)) ?? []));
      if (Math.max(a, b) / Math.min(a, b) > 1 + MAX_SIZE_GAP || levels.some((list) => list.length === 0)) continue;
      cases.push({
        year: Number(handover.slice(0, 4)), project,
        change: median(after.map((sale) => sale.price_per_sqft)) / median(bought.map((sale) => sale.price_per_sqft)) - 1,
        ready: median(levels[1]!) / median(levels[0]!) - 1,
      });
      waits.set(project, monthsBetween(launch, handover));
    }
  }

  const percent = (share: number) => Math.round(share * 100) + 0;
  const years = [...new Set(cases.map((item) => item.year))].sort((a, b) => a - b).flatMap((year): OffPlanYear[] => {
    const own = cases.filter((item) => item.year === year);
    const count = new Set(own.map((item) => item.project)).size;
    return count < MIN_PROJECTS ? [] : [{ year, projects: count, cases: own.length, change: percent(median(own.map((item) => item.change))), ready: percent(median(own.map((item) => item.ready))), lower: percent(own.filter((item) => item.change < 0).length / own.length) }];
  });
  const shown = new Set(cases.filter((item) => years.some(({ year }) => year === item.year)).map((item) => item.project));
  return years.length < 3 ? null : { years, projects: shown.size, wait: Math.round((median([...shown].map((project) => waits.get(project)!)) / 12) * 10) / 10 };
}

/** Null until data/offPlanHistory.ts has run, and with the sample data, which covers too few years. */
export function loadOffPlanHistory(): OffPlanHistory | null {
  const file = new URL("../data/processed/offPlanHistory.json", import.meta.url);
  return DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as OffPlanHistory | null : null;
}
