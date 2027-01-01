// The sales page (/sales): what the address asks for, and which sales match it.
// Everything happens in the browser, from one file for each place (server/salesRecords.ts).

import { SALE_ROOMS, SALE_TYPES, type SaleRow, type SalesFile, type SalesPlace } from "../../server/saleRows";
import { LOW_SAMPLE_THRESHOLD } from "../../server/thresholds";
import { similarSizes } from "../../server/sizeBand";
import type { AskResult, Meta } from "./api";
import { getLanguage, type Language } from "./language";

export const PAGE_SIZE = 25;
export const SORTS = ["newest", "oldest", "price-low", "price-high", "size-small", "size-large", "sqft-low", "sqft-high"] as const;
export type Sort = (typeof SORTS)[number];
export const BEDS = SALE_ROOMS.filter((rooms) => rooms !== "unknown");

export interface SalesChoice {
  /** Null opens the place with the most sales. */
  area: string | null;
  building: string | null;
  type: "any" | "apartment" | "villa";
  beds: string;
  status: "any" | "ready" | "off-plan";
  priceFrom: number | null;
  priceTo: number | null;
  sizeFrom: number | null;
  sizeTo: number | null;
  /** YYYY-MM, or null for the start or end of the data. */
  from: string | null;
  to: string | null;
  sort: Sort;
  page: number;
  /** Shows only the sales at unusually low prices, which are left out otherwise. */
  unusual: boolean;
}

export const NO_CHOICE: SalesChoice = { area: null, building: null, type: "any", beds: "any", status: "any", priceFrom: null, priceTo: null, sizeFrom: null, sizeTo: null, from: null, to: null, sort: "newest", page: 1, unusual: false };

const SLUG = /^[a-z0-9-]{1,120}$/;
const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/;

/** #area=jvc&type=apartment&beds=1&status=ready. Anything unknown is ignored. */
/** Limits given the wrong way round, put right. */
export function inOrder(choice: SalesChoice): SalesChoice {
  const swap = <T extends number | string>(from: T | null, to: T | null): [T | null, T | null] => (from !== null && to !== null && from > to ? [to, from] : [from, to]);
  const [priceFrom, priceTo] = swap(choice.priceFrom, choice.priceTo);
  const [sizeFrom, sizeTo] = swap(choice.sizeFrom, choice.sizeTo);
  const [from, to] = swap(choice.from, choice.to);
  return { ...choice, priceFrom, priceTo, sizeFrom, sizeTo, from, to };
}

export function readChoice(hash: string): SalesChoice {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const one = <T extends string>(key: string, allowed: readonly T[], other: T): T => allowed.find((item) => item === params.get(key)) ?? other;
  const matching = (key: string, pattern: RegExp) => { const text = params.get(key); return text && pattern.test(text) ? text : null; };
  const amount = (key: string) => { const value = Number(matching(key, /^\d{1,10}(?:\.\d{1,2})?$/)); return value > 0 ? value : null; };
  return inOrder({
    area: matching("area", SLUG), building: matching("building", SLUG),
    type: one("type", ["any", "apartment", "villa"], "any"), beds: one("beds", ["any", ...BEDS], "any"), status: one("status", ["any", "ready", "off-plan"], "any"),
    priceFrom: amount("price-from"), priceTo: amount("price-to"), sizeFrom: amount("size-from"), sizeTo: amount("size-to"),
    from: matching("from", MONTH), to: matching("to", MONTH), sort: one("sort", SORTS, "newest"),
    page: Math.max(1, Number(matching("page", /^\d{1,4}$/) ?? 1)), unusual: params.get("unusual") === "1",
  });
}

/** Only what differs from the start, so a link stays short. */
export function choiceHash(choice: Partial<SalesChoice>): string {
  const { area, building, type, beds, status, priceFrom, priceTo, sizeFrom, sizeTo, from, to, sort, page, unusual } = { ...NO_CHOICE, ...choice };
  const parts: [string, string | number | null | false][] = [
    ["area", area], ["building", building], ["type", type !== "any" && type], ["beds", beds !== "any" && beds], ["status", status !== "any" && status],
    ["price-from", priceFrom], ["price-to", priceTo], ["size-from", sizeFrom], ["size-to", sizeTo], ["from", from], ["to", to],
    ["sort", sort !== "newest" && sort], ["page", page > 1 && page], ["unusual", unusual && 1],
  ];
  const text = new URLSearchParams(parts.flatMap(([key, value]) => (value ? [[key, String(value)]] : []))).toString();
  return text ? `#${text}` : "";
}

export const salesPath = (language: Language, choice: Partial<SalesChoice> = {}): string => `${language === "ar" ? "/ar" : ""}/sales${choiceHash(choice)}`;

const DAY = 86_400_000;
export const dateOf = (file: SalesFile, row: SaleRow): string => new Date(Date.parse(file.from) + row[1] * DAY).toISOString().slice(0, 10);
const daysTo = (file: SalesFile, date: string): number => Math.round((Date.parse(date) - Date.parse(file.from)) / DAY);
const afterMonth = (month: string): string => { const [year, number] = month.split("-").map(Number) as [number, number]; return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10); };

const ORDER: Record<Sort, (a: SaleRow, b: SaleRow) => number> = {
  newest: (a, b) => b[1] - a[1], oldest: (a, b) => a[1] - b[1],
  "price-low": (a, b) => a[8] - b[8], "price-high": (a, b) => b[8] - a[8],
  "size-small": (a, b) => a[7] - b[7], "size-large": (a, b) => b[7] - a[7],
  "sqft-low": (a, b) => a[9] - b[9], "sqft-high": (a, b) => b[9] - a[9],
};

/** The matching sales in order, and how many more match but have an unusually low price. */
export function matchSales(file: SalesFile, asked: SalesChoice): { sales: SaleRow[]; unusual: number } {
  const choice = inOrder(asked);
  const type = choice.type === "any" ? null : choice.type === "villa" ? [SALE_TYPES.indexOf("villa"), SALE_TYPES.indexOf("townhouse")] : [SALE_TYPES.indexOf("apartment")];
  const beds = choice.beds === "any" ? null : SALE_ROOMS.findIndex((rooms) => rooms === choice.beds);
  const offPlan = choice.status === "any" ? null : choice.status === "off-plan" ? 1 : 0;
  const first = choice.from ? daysTo(file, `${choice.from}-01`) : -Infinity;
  const end = choice.to ? daysTo(file, afterMonth(choice.to)) : Infinity;
  const inside = (value: number, from: number | null, to: number | null) => (from === null || value >= from) && (to === null || value <= to);
  const matching = file.sales.filter((row) => (choice.building === null || file.projects[row[3]]?.slug === choice.building)
    && (type === null || type.includes(row[4])) && (beds === null || row[5] === beds) && (offPlan === null || row[6] === offPlan)
    && row[1] >= first && row[1] < end && inside(row[8], choice.priceFrom, choice.priceTo) && inside(row[7], choice.sizeFrom, choice.sizeTo));
  const low = matching.filter((row) => row[10] === 1);
  // The file is newest first, and sorting keeps that order between equal sales.
  return { sales: (choice.unusual ? low : matching.filter((row) => row[10] === 0)).sort(ORDER[choice.sort]), unusual: low.length };
}

export interface SalesSummary { offPlan: boolean; count: number; /** Medians. Null when there are too few sales. */ price: number | null; perSqft: number | null; size: number | null }

const median = (values: number[]): number => {
  const sorted = values.sort((a, b) => a - b);
  const half = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(half)]! : (sorted[half - 1]! + sorted[half]!) / 2;
};

/** The usual figures of all these sales, not just those on the page. Ready and off-plan apart: one median of both would describe neither. */
export const summarise = (sales: SaleRow[]): SalesSummary[] => [false, true].flatMap((offPlan) => {
  const group = sales.filter((row) => (row[6] === 1) === offPlan);
  if (group.length === 0) return [];
  const usual = (at: 7 | 8 | 9) => (group.length < LOW_SAMPLE_THRESHOLD ? null : median(group.map((row) => row[at])));
  return [{ offPlan, count: group.length, price: usual(8), perSqft: usual(9), size: usual(7) }];
});

export interface AreaOfSales { /** Null when no place to choose has these sales. */ place: SalesPlace | null; name: SalesFile["areas"][number]; count: number; sides: SalesSummary[]; sales: SaleRow[] }

/** The same figures for each area, most sales first. Only for a file whose areas know their places. */
export function salesByArea(file: SalesFile, sales: SaleRow[], places: SalesPlace[]): AreaOfSales[] {
  const groups = new Map<string, { place: SalesPlace | null; name: SalesFile["areas"][number]; sales: SaleRow[] }>();
  for (const row of sales) {
    const name = file.areas[row[2]]!;
    const found = (name.places ?? []).flatMap((id) => places.find((place) => place.id === id) ?? []);
    for (const place of found.length ? found : [null]) {
      const key = place?.id ?? `|${name.name}`;
      const group = groups.get(key);
      if (group) group.sales.push(row);
      else groups.set(key, { place, name, sales: [row] });
    }
  }
  return [...groups.values()].map(({ place, name, sales: own }) => ({ place, name, count: own.length, sides: summarise(own), sales: own }))
    .sort((a, b) => b.count - a.count || (a.place?.name ?? a.name.name).localeCompare(b.place?.name ?? b.name.name));
}

/** The buildings to choose from, most sales first. */
export function buildingsIn(file: SalesFile): { slug: string; name: string; arabicName: string; sales: number }[] {
  const found = new Map<string, { slug: string; name: string; arabicName: string; sales: number }>();
  for (const row of file.sales) {
    const project = file.projects[row[3]];
    if (!project || row[10]) continue;
    const item = found.get(project.slug);
    if (item) item.sales += 1;
    else found.set(project.slug, { slug: project.slug, name: project.name, arabicName: project.arabicName, sales: 1 });
  }
  return [...found.values()].sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
}

/** The page numbers to show: the first, the last and those around the current one. 0 marks a gap. */
export function pageNumbers(page: number, pages: number): number[] {
  const near = [1, page - 1, page, page + 1, pages, ...(page <= 3 ? [2, 3, 4] : []), ...(page >= pages - 2 ? [pages - 3, pages - 2, pages - 1] : [])];
  const shown = [...new Set(near)].filter((item) => item >= 1 && item <= pages).sort((a, b) => a - b);
  return shown.flatMap((item, i) => (i > 0 && item - shown[i - 1]! === 2 ? [item - 1, item] : i > 0 && item - shown[i - 1]! > 2 ? [0, item] : [item]));
}

export const monthsBetween = (from: string, to: string): string[] => {
  const months: string[] = [];
  for (let month = from; month <= to && months.length < 60; month = afterMonth(month).slice(0, 7)) months.push(month);
  return months;
};

/** The sales behind an answer, on this page. Null when the page can't list exactly the same ones, as with a comparison. */
export function salesBehind({ plan, summary, priceCheck, buildingPage }: Pick<AskResult, "plan" | "summary" | "priceCheck" | "buildingPage">, meta: Pick<Meta, "areaPages" | "dataFrom" | "dataTo"> | null): Partial<SalesChoice> | null {
  if (!meta || !summary || plan.compareRooms) return null;
  const places = [...plan.areas.map((name) => `area:${name}`), ...plan.communities.map((name) => `community:${name}`)];
  const buildings = plan.buildings ?? [];
  if (places.length + buildings.length !== 1) return null;
  // The first name is the page's own. The others only lead to it, and can have other sales.
  const area = buildings.length ? buildingPage?.salesAt?.[0] : meta.areaPages?.find((page) => page.places[0] === places[0])?.slug;
  if (!area) return null;
  const [sizeFrom, sizeTo] = priceCheck?.sized && priceCheck.sizeSqft ? similarSizes(priceCheck.sizeSqft) : [plan.size?.from ?? null, plan.size?.to ?? null];
  return {
    area, building: buildingPage?.salesAt && buildings.length ? buildingPage.salesAt[1] : null,
    type: plan.propertyType === "any" ? "any" : plan.propertyType === "apartment" ? "apartment" : "villa",
    beds: plan.rooms, status: plan.registration,
    priceFrom: plan.priceFrom ?? null, priceTo: plan.budget ?? null,
    sizeFrom, sizeTo,
    from: plan.dateFrom === meta.dataFrom ? null : plan.dateFrom, to: plan.dateTo === meta.dataTo ? null : plan.dateTo,
  };
}

export const allSalesHref = (result: AskResult, meta: Meta | null): string | null => {
  const choice = salesBehind(result, meta);
  return choice && salesPath(getLanguage(), choice);
};
