// Yearly price history, going back further than the monthly sales table.
//
// Medians can't be added together, so every combination of type, bedrooms and
// registration is worked out in advance. Each place is one database row holding
// its figures as JSON, so a question reads one or two rows.

import { percentile } from "./aggregate";
import { formatAed, formatNumber, subject } from "./answer";
import { COMMUNITY_DEFINITIONS } from "./communities";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import type { ResolvedPlace } from "./placeLabels";
import type { QueryPlan } from "./plan";
import type { SaleRecord } from "./sampleData";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

export const HISTORY_SCHEMA = `CREATE TABLE IF NOT EXISTS price_history (
  place TEXT PRIMARY KEY,
  data  TEXT NOT NULL
) WITHOUT ROWID;
`;

/** Number of sales, median price, median price per sq ft. */
type YearFigures = [count: number, price: number, psf: number];
/** "type|rooms|registration" -> year -> figures. Each part can be "any". */
export type PlaceHistory = Record<string, Record<string, YearFigures>>;

export type HistorySale = Pick<SaleRecord, "instance_date" | "area_name_en" | "master_project" | "project_name" | "property_type" | "rooms" | "registration" | "price_aed" | "price_per_sqft">;

export const ALL_PLACES = "all";
export const placeKey = (place: Pick<ResolvedPlace, "kind" | "name">) => `${place.kind}:${place.name}`;

export function summarizePlace(sales: HistorySale[]): PlaceHistory {
  const groups = new Map<string, Map<string, HistorySale[]>>();
  for (const sale of sales) {
    const year = sale.instance_date.slice(0, 4);
    for (const type of ["any", sale.property_type]) {
      for (const rooms of ["any", sale.rooms]) {
        for (const registration of ["any", sale.registration]) {
          const key = `${type}|${rooms}|${registration}`;
          let years = groups.get(key);
          if (!years) groups.set(key, (years = new Map()));
          const list = years.get(year);
          if (list) list.push(sale);
          else years.set(year, [sale]);
        }
      }
    }
  }
  const median = (list: HistorySale[], field: "price_aed" | "price_per_sqft") =>
    Math.round(percentile(list.map((sale) => sale[field]).sort((a, b) => a - b), 0.5)!);
  return Object.fromEntries([...groups].map(([key, years]) => [
    key,
    Object.fromEntries([...years].map(([year, list]): [string, YearFigures] => [year, [list.length, median(list, "price_aed"), median(list, "price_per_sqft")]])),
  ]));
}

/** Yearly figures for Dubai, every area and every community. */
export function buildHistory(sales: HistorySale[]): Record<string, PlaceHistory> {
  const places = new Map<string, HistorySale[]>([[ALL_PLACES, sales]]);
  const add = (key: string, sale: HistorySale) => {
    const list = places.get(key);
    if (list) list.push(sale);
    else places.set(key, [sale]);
  };
  // The same rule as saleMatchesPlace: by master project, or by project name when that's blank.
  const byMaster = new Map<string, string[]>();
  const byProject = new Map<string, string[]>();
  for (const community of COMMUNITY_DEFINITIONS) {
    for (const value of community.values) byMaster.set(value, [...(byMaster.get(value) ?? []), community.name]);
    for (const value of community.projects ?? []) byProject.set(value, [...(byProject.get(value) ?? []), community.name]);
  }
  for (const sale of sales) {
    add(placeKey({ kind: "area", name: sale.area_name_en }), sale);
    for (const name of new Set([...(byMaster.get(sale.master_project ?? "") ?? []), ...(byProject.get(sale.project_name) ?? [])])) {
      add(placeKey({ kind: "community", name }), sale);
    }
  }
  return Object.fromEntries([...places].map(([key, list]) => [key, summarizePlace(list)]));
}

export interface HistoryPoint {
  year: string;
  count: number;
  /** Null when there are too few sales for a reliable median. */
  value: number | null;
}

export interface HistoryLine {
  label: string;
  points: HistoryPoint[];
}

export interface History {
  /** What the lines show. Rent and yield lines count contracts instead of sales. */
  measure: "sales" | "rent" | "yield";
  metric: QueryPlan["metric"];
  lines: HistoryLine[];
  /** The last year when it isn't complete, such as { year: "2026", label: "2026 (Jan–Nov)" }. */
  partial: { year: string; label: string } | null;
  /** True when a chart of several places covers ready homes only. */
  readyOnly: boolean;
}

export function partialYear(dataTo: string): History["partial"] {
  const [year, month] = dataTo.split("-") as [string, string];
  if (month === "12") return null;
  const name = new Date(Date.UTC(Number(year), Number(month) - 1, 1)).toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  return { year, label: month === "01" ? `${year} (Jan)` : `${year} (Jan–${name})` };
}

const HISTORY_SQL = (places: number) => `SELECT place, data\nFROM price_history\nWHERE place IN (${Array.from({ length: places }, () => "?").join(", ")})`;

export function yearsBetween(from: string, to: string): string[] {
  const years: string[] = [];
  for (let year = Number(from); year <= Number(to); year++) years.push(String(year));
  return years;
}

/**
 * The yearly lines for a plan. Off-plan and ready are separate lines, because a
 * year with many launches would otherwise look like a price rise. With several
 * places there's one line each, for ready homes unless the question says otherwise.
 */
export async function loadHistory(plan: QueryPlan, places: ResolvedPlace[]): Promise<{ history: History; sql: string } | null> {
  if (!DATA_INFO.historyFrom) return null;
  const keys = places.length ? places.map(placeKey) : [ALL_PLACES];
  const sql = HISTORY_SQL(keys.length);
  const rows = await query<{ place: string; data: string }>(sql, keys);
  const byPlace = new Map(rows.map((row) => [row.place, JSON.parse(row.data) as PlaceHistory]));
  const lastYear = DATA_INFO.to.slice(0, 4);
  // One year has no trend to draw, so the chart shows it in context.
  const asked = plan.groupBy === "year" && plan.dateFrom.slice(0, 4) < plan.dateTo.slice(0, 4);
  const years = asked ? yearsBetween(plan.dateFrom.slice(0, 4), plan.dateTo.slice(0, 4)) : yearsBetween(DATA_INFO.historyFrom, lastYear);

  const line = (label: string, key: string, registration: QueryPlan["registration"], rooms: string = plan.rooms): HistoryLine => {
    const figures = byPlace.get(key)?.[`${plan.propertyType}|${rooms}|${registration}`] ?? {};
    return {
      label,
      points: years.map((year) => {
        const [count, price, psf] = figures[year] ?? [0, 0, 0];
        const value = plan.metric === "count" ? count : count < LOW_SAMPLE_THRESHOLD ? null : plan.metric === "median_price" ? price : psf;
        return { year, count, value };
      }),
    };
  };
  const split = plan.metric !== "count" && plan.registration === "any";
  const lines = keys.length > 1
    ? keys.map((key, i) => line(places[i]!.label, key, split ? "ready" : plan.registration, places[i]!.rooms))
    : split
      ? [line("Ready", keys[0]!, "ready"), line("Off-plan", keys[0]!, "off-plan")]
      : [line(plan.metric === "count" ? "Sales" : plan.registration === "ready" ? "Ready" : "Off-plan", keys[0]!, plan.registration)];
  return { sql, history: { measure: "sales", metric: plan.metric, lines, partial: partialYear(DATA_INFO.to), readyOnly: keys.length > 1 && split } };
}

/** The headline and details for a year-by-year question. Every number comes from the history lines. */
export function writeHistoryAnswer(plan: QueryPlan, history: History, placeLabels: string[]): { headline: string; details: string[] } {
  const from = plan.dateFrom.slice(0, 4);
  const to = plan.dateTo.slice(0, 4);
  const yearName = (year: string) => (history.partial?.year === year ? history.partial.label : year);
  const format = (value: number) => (plan.metric === "median_price" ? formatAed(value) : `AED ${formatNumber(value)}`);

  const sentence = (line: HistoryLine): string => {
    const isPlaceLine = placeLabels.length > 1;
    const registration = plan.metric === "count" ? plan.registration : history.readyOnly || line.label === "Ready" ? "ready" : line.label === "Off-plan" ? "off-plan" : plan.registration;
    const who = subject({ ...plan, registration }, isPlaceLine ? line.label : undefined, placeLabels);
    const points = line.points.filter((point) => point.year >= from && point.year <= to && point.value !== null && point.count > 0);
    if (plan.metric === "count") {
      if (points.length === 0) return `No sales of ${who} were recorded in ${from === to ? yearName(from) : `${from}–${to}`}.`;
      // A part year can't be compared with a full one.
      const full = points.filter((point) => point.year !== history.partial?.year);
      const part = points.find((point) => point.year === history.partial?.year);
      const partText = part ? ` There were ${formatNumber(part.count)} in ${yearName(part.year)}.` : "";
      if (full.length === 0) return `There were ${formatNumber(part!.count)} sales of ${who} in ${yearName(part!.year)}.`;
      const [a, b] = [full[0]!, full.at(-1)!];
      if (a === b) return `There were ${formatNumber(a.count)} sales of ${who} in ${a.year}.${partText}`;
      return `Sales of ${who} went from ${formatNumber(a.count)} in ${a.year} to ${formatNumber(b.count)} in ${b.year}${changeText(a.count, b.count)}.${partText}`;
    }
    const measure = plan.metric === "median_price" ? "median price" : "median price per sq ft";
    if (points.length === 0) return `There were too few sales of ${who} in ${from === to ? yearName(from) : `${from}–${to}`} for a reliable yearly median.`;
    const [a, b] = [points[0]!, points.at(-1)!];
    if (a === b) return `The ${measure} for ${who} in ${yearName(a.year)} was ${format(a.value!)}, from ${formatNumber(a.count)} sales.`;
    return `The ${measure} for ${who} went from ${format(a.value!)} in ${yearName(a.year)} to ${format(b.value!)} in ${yearName(b.year)}${changeText(a.value!, b.value!)}.`;
  };

  // Lead with a line that has figures, so "too few sales" never hides an answer.
  const hasFigures = (line: HistoryLine) => line.points.some((point) => point.year >= from && point.year <= to && point.value !== null && point.count > 0);
  const ordered = [...history.lines].sort((a, b) => Number(hasFigures(b)) - Number(hasFigures(a)));
  const [headline, ...details] = ordered.map(sentence) as [string, ...string[]];
  if (history.readyOnly) details.push("This compares ready homes only, so off-plan launches don't distort it. Add \"off-plan\" to compare those instead.");
  if (plan.metric !== "count" && from !== to && ordered.some(hasFigures)) details.push("These are medians of whatever sold each year, so part of a change can come from different buildings selling, not from the same homes changing in price.");
  return { headline, details };
}

export function changeText(before: number, after: number): string {
  if (before === 0) return "";
  const pct = Math.round(((after - before) / before) * 100);
  return pct === 0 ? ", about the same" : `, ${pct > 0 ? "up" : "down"} ${formatNumber(Math.abs(pct))}%`;
}
