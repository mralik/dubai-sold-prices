// Finds the areas where past sales fit a budget.
//
// "Where can I buy a 1-bed under AED 1M?" compares every area in Dubai, which
// is far too many sales to read for each visitor. So the prices are counted once
// into a small table (see buildBudgetTable) and a question only adds up counts.
// It shows where homes have sold for the money. It has no homes for sale.

import { percentile, summarize } from "./aggregate";
import { formatNumber, subject, type Answer, MIXED_HOMES } from "./answer";
import { AREAS, RENT_ONLY_AREAS } from "./areas";
import { tidyName } from "./buildings";
import { COMMUNITIES } from "./communities";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { displayName } from "./displayName";
import { placeKey } from "./history";
import type { ResolvedPlace } from "./placeLabels";
import { isWithin, limitWords, type Limits } from "./limits";
import { formatAsking } from "./priceCheck";
import { addMonths, periodLabel, priceLimits, type QueryPlan } from "./plan";
import { projectSubtitle } from "./projectLabel";
import { grossYield, RECENT, type RentPlace } from "./rents";
import type { SaleRecord } from "./sampleData";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";
import { isUnusual } from "./unusual";

/** Prices are counted in steps of AED 10,000. */
export const PRICE_STEP = 10_000;
/** An area is listed when at least this share of its sales fit the budget. A few cheap sales don't make a place affordable. */
export const MIN_SHARE = 0.25;
export const MAX_ROWS = 10;
const CLOSEST_ROWS = 5;
/** Without a home type, an area's yield is shown only when nearly all its sales are of one type. */
const MAIN_TYPE_SHARE = 0.9;
export const TYPES = ["apartment", "villa", "townhouse"] as const;

export interface BudgetTable {
  areas: Record<string, { name: string; subtitle: string | null; /** The name a question can use. */ ask: string }>;
  /**
   * "type|rooms|registration" -> area -> [step, sales, step, sales...]. Even steps are exact prices and odd ones
   * lie between them: step 200 is 1,000,000 and step 199 is over 990,000 but under 1,000,000. Many homes sell for
   * round prices, so this keeps "1M or less" and "1M or more" both exact.
   */
  prices: Record<string, Record<string, number[]>>;
  /** The same key, where any part can be "any" -> area -> [sales, median price]. Areas with at least 10 sales only. */
  medians: Record<string, Record<string, [number, number]>>;
  /** "type|rooms" -> area -> gross rental yield. */
  yields: Record<string, Record<string, number>>;
  /** "type|rooms" -> area -> [contracts, median rent, ...rents from the lowest to the highest]. New contracts of the latest 12 months. */
  rents: Record<string, Record<string, number[]>>;
  /** The same key as prices -> area -> sales in each month, from the first month of the data. See busiest.ts. */
  monthly: Record<string, Record<string, number[]>>;
}

export interface BudgetRow {
  name: string;
  subtitle: string | null;
  /** All sales of these homes, and those within the budget. Contracts when it's about rents. */
  count: number;
  within: number;
  /** Share within the budget, 0 to 100. Only 0 or 100 when it's none or all of them. */
  pct: number;
  median: number;
  yield: number | null;
  /** True when `within` is read from evenly spaced rents instead of counted one by one. */
  estimated?: boolean;
  /** The question behind the row. Null when the place was already asked about. */
  question: string | null;
}

export interface BudgetResult {
  /** The most and the least to pay. At least one is set. */
  budget: number | null;
  from: number | null;
  /** "rent" counts new rent contracts. `within` can then be an estimate from evenly spaced rents. */
  of: "sale" | "rent";
  /** "city" lists areas. "places" covers the places in the question. */
  scope: "city" | "places";
  rows: BudgetRow[];
  /** How many areas fit in all, including any not listed. */
  matching: number;
  /** A price check of the budget itself, to try next. */
  check: string | null;
}

/** The query the table is counted from. */
const TABLE_SQL = "SELECT transaction_id, instance_date, area_name_en, master_project, project_name, property_type, rooms, registration, price_aed\nFROM sales";
/** Shown with an answer: this is what the counts mean, but it runs once, when the data is built. */
const SHOWN_SQL = `-- Counted once, when the data is prepared\n${TABLE_SQL}`;

const segmentKey = (type: string, rooms: string, registration: string) => `${type}|${rooms}|${registration}`;

export function askName(official: string, name: string): string {
  const key = name.toLowerCase();
  // A community with the same name would answer about different sales.
  return COMMUNITIES.some((community) => community.name.toLowerCase() === key || community.aliases.includes(key)) ? official : name;
}

type TableSale = Pick<SaleRecord, "transaction_id" | "instance_date" | "area_name_en" | "master_project" | "project_name" | "property_type" | "rooms" | "registration" | "price_aed">;

/** Twice the price in steps, or the odd number below it for a price between two steps. */
const stepOf = (price: number): number => (price % PRICE_STEP === 0 ? (price / PRICE_STEP) * 2 : Math.ceil(price / PRICE_STEP) * 2 - 1);

/** Counts every sale once. Run when the data is prepared for Cloudflare, or on the first question locally. */
export async function buildBudgetTable(): Promise<BudgetTable> {
  const sales = (await query<TableSale>(TABLE_SQL)).filter((sale) => !isUnusual(sale.transaction_id));
  const table: BudgetTable = { areas: {}, prices: {}, medians: {}, yields: {}, rents: {}, monthly: {} };
  const months: string[] = [];
  for (let month = DATA_INFO.from; month <= DATA_INFO.to; month = addMonths(month, 1)) months.push(month);
  const byArea = new Map<string, TableSale[]>();
  for (const sale of sales) {
    const list = byArea.get(sale.area_name_en);
    if (list) list.push(sale);
    else byArea.set(sale.area_name_en, [sale]);
  }

  const rents = new Map<string, RentPlace>();
  if (DATA_INFO.rents) {
    const keys = new Map([...byArea.keys(), ...RENT_ONLY_AREAS.map((area) => area.name)].map((name) => [placeKey({ kind: "area", name }), name]));
    const found = await query<{ place: string; data: string }>(`SELECT place, data FROM rent_figures WHERE place IN (${[...keys].map(() => "?").join(", ")})`, [...keys.keys()]);
    for (const row of found) rents.set(keys.get(row.place)!, JSON.parse(row.data) as RentPlace);
  }

  for (const [official, { spread, rents: figures }] of [...rents].sort(([a], [b]) => a.localeCompare(b))) {
    for (const [key, points] of Object.entries(spread ?? {})) {
      const [count = 0, median = 0] = figures[key]?.[RECENT] ?? [];
      if (key.endsWith("|new") && count >= LOW_SAMPLE_THRESHOLD) (table.rents[key.slice(0, -4)] ??= {})[official] = [count, median, ...points];
    }
    if (!byArea.has(official)) table.areas[official] = { name: tidyName(official), subtitle: null, ask: tidyName(official) };
  }
  for (const [official, areaSales] of [...byArea].sort(([a], [b]) => a.localeCompare(b))) {
    const aliases = AREAS.find((area) => area.name === official)?.aliases ?? [];
    const name = displayName(official, aliases);
    const projects = aliases.length > 0 ? null : projectSubtitle(areaSales.map((sale) => ({ master: sale.master_project ?? "", project: sale.project_name })));
    const others = projects?.replace(/^mostly /, "").split(", ").filter((label) => ![name, official].some((known) => known.toLowerCase() === label.toLowerCase())) ?? [];
    table.areas[official] = { name, subtitle: others.length ? `mostly ${others.join(", ")}` : null, ask: askName(official, name) };

    const steps = new Map<string, Map<number, number>>();
    const prices = new Map<string, number[]>();
    for (const sale of areaSales) {
      const key = segmentKey(sale.property_type, sale.rooms, sale.registration);
      const step = stepOf(sale.price_aed);
      const counts = steps.get(key) ?? new Map<number, number>();
      counts.set(step, (counts.get(step) ?? 0) + 1);
      steps.set(key, counts);
      const sold = ((table.monthly[key] ??= {})[official] ??= months.map(() => 0));
      const month = months.indexOf(sale.instance_date.slice(0, 7));
      if (month >= 0) sold[month]!++;
      for (const type of ["any", sale.property_type]) for (const rooms of ["any", sale.rooms]) for (const registration of ["any", sale.registration]) {
        const group = segmentKey(type, rooms, registration);
        const list = prices.get(group);
        if (list) list.push(sale.price_aed);
        else prices.set(group, [sale.price_aed]);
      }
    }
    for (const [key, counts] of steps) (table.prices[key] ??= {})[official] = [...counts].sort(([a], [b]) => a - b).flat();
    for (const [key, list] of prices) {
      if (list.length >= LOW_SAMPLE_THRESHOLD) (table.medians[key] ??= {})[official] = [list.length, Math.round(percentile(list.sort((a, b) => a - b), 0.5)!)];
    }
    const rent = rents.get(official);
    if (rent) for (const homes of Object.keys(rent.sales)) {
      if (homes.includes("any")) continue;
      const result = grossYield(rent.rents[`${homes}|new`]?.[RECENT], rent.sales[homes]?.[RECENT]);
      if ("value" in result) (table.yields[homes] ??= {})[official] = result.value;
    }
  }
  return table;
}

let built: Promise<BudgetTable> | null = null;
export function loadTable(): Promise<BudgetTable> {
  const injected = (globalThis as { __BUDGET_TABLE__?: BudgetTable }).__BUDGET_TABLE__;
  if (injected) return Promise.resolve(injected);
  built ??= buildBudgetTable().catch((err: unknown) => {
    built = null;
    throw err;
  });
  return built;
}

export const share = (within: number, count: number): number =>
  within === 0 ? 0 : within === count ? 100 : Math.min(99, Math.max(1, Math.round((within / count) * 100)));

function yieldFor(table: BudgetTable, plan: QueryPlan, area: string): number | null {
  if (plan.rooms === "any" || plan.registration === "off-plan") return null;
  const sales = (type: string) => table.medians[segmentKey(type, plan.rooms, "any")]?.[area]?.[0] ?? 0;
  const type = plan.propertyType !== "any" ? plan.propertyType : TYPES.find((candidate) => sales(candidate) >= sales("any") * MAIN_TYPE_SHARE && sales(candidate) > 0);
  return type ? table.yields[`${type}|${plan.rooms}`]?.[area] ?? null : null;
}

/** "1-bed apartments", "ready studio apartments", "villas". The question reader understands each of them. */
export function homesName(plan: QueryPlan, plural = true): string {
  const type = plan.propertyType === "any" ? (plan.rooms === "studio" ? "apartment" : "home") : plan.propertyType;
  const rooms = plan.rooms === "any" ? "" : plan.rooms === "studio" ? "studio " : plan.rooms === "5+" ? "5+ bed " : `${plan.rooms}-bed `;
  return `${plan.registration === "any" ? "" : `${plan.registration} `}${rooms}${type}${plural ? "s" : ""}`;
}

export const homesOf = (plan: QueryPlan) => subject(plan, "x").replace(/ in x$/, "");
export const when = (plan: QueryPlan) => (plan.dateFrom === plan.dateTo ? `in ${periodLabel(plan.dateFrom, plan.dateTo)}` : `between ${periodLabel(plan.dateFrom, plan.dateTo).replace(" – ", " and ")}`);
/** "34%", or "<1%" when rounding would overstate a handful of sales. */
export const shareText = (within: number, count: number): string => (within > 0 && within / count < 0.005 ? "<1%" : `${share(within, count)}%`);
const salesOf = (within: number, count: number) => `${formatNumber(within)} of ${formatNumber(count)} sales (${shareText(within, count)})`;

export type BudgetAnswer = { refusal: string; suggestions?: string[] } | { answer: Answer; budget: BudgetResult; sql: string; warnings: string[] };

/** "under AED 1M", "over AED 1M" or "between AED 1M and AED 2M", as a question would say it. */
export const askedAs = ({ from, to }: Limits, format: (value: number) => string = formatAsking): string =>
  (from !== null && to !== null ? `between ${format(from)} and ${format(to)}` : from !== null ? `over ${format(from)}` : `under ${format(to!)}`);

/** Limits moved to the steps the table counts in, and a note when that changes them. */
function toSteps({ from, to }: Limits): { limits: Limits; warnings: string[] } {
  const limits = { from: from === null ? null : Math.ceil(from / PRICE_STEP) * PRICE_STEP, to: to === null ? null : Math.floor(to / PRICE_STEP) * PRICE_STEP };
  // A range inside one step, such as 1,001,000 to 1,009,000.
  if (limits.from !== null && limits.to !== null && limits.from > limits.to) limits.from = limits.to;
  const changed = [limits.from !== from && limits.from, limits.to !== to && limits.to].filter((value): value is number => typeof value === "number");
  return { limits, warnings: changed.length ? [`Prices are compared in steps of AED 10,000, so this uses ${changed.map(formatAsking).join(" and ")}.`] : [] };
}

/** The areas where most past sales fit the budget, or with the most sales in a price range. */
export async function findAreas(plan: QueryPlan): Promise<BudgetAnswer> {
  const asked = priceLimits(plan)!;
  if (plan.propertyType === "any" && plan.rooms === "any") {
    return {
      refusal: "Add the bedrooms or the type of home, so I can compare like with like.",
      suggestions: ["studio apartment", "1-bed apartment", "2-bed apartment", "villa"].map((home) => `Where can I buy a ${home} ${askedAs(asked)}?`),
    };
  }
  const table = await loadTable();
  const { limits, warnings } = toSteps(asked);
  const text = limitWords(limits, formatAsking);
  const isRange = limits.from !== null;
  const [low, high] = [limits.from === null ? 0 : stepOf(limits.from), limits.to === null ? Infinity : stepOf(limits.to)];

  const within = new Map<string, number>();
  let citySales = 0;
  let cityWithin = 0;
  for (const [key, areas] of Object.entries(table.prices)) {
    const [type, rooms, registration] = key.split("|");
    if ((plan.propertyType !== "any" && type !== plan.propertyType) || (plan.rooms !== "any" && rooms !== plan.rooms) || (plan.registration !== "any" && registration !== plan.registration)) continue;
    for (const [area, counts] of Object.entries(areas)) {
      let fits = 0;
      for (let i = 0; i < counts.length; i += 2) {
        citySales += counts[i + 1]!;
        if (counts[i]! >= low && counts[i]! <= high) fits += counts[i + 1]!;
      }
      cityWithin += fits;
      within.set(area, (within.get(area) ?? 0) + fits);
    }
  }

  const homes = homesOf(plan);
  const medians = table.medians[segmentKey(plan.propertyType, plan.rooms, plan.registration)] ?? {};
  const all = Object.entries(medians).map(([area, [count, median]]): BudgetRow => {
    const { name, subtitle, ask } = table.areas[area]!;
    const fits = within.get(area) ?? 0;
    return { name, subtitle, count, within: fits, pct: share(fits, count), median, yield: yieldFor(table, plan, area), question: `${homesName(plan)} in ${ask} ${askedAs(limits)}` };
  });
  if (all.length === 0) return { refusal: `There are too few sales of ${homes} to compare areas.` };

  // A narrow range holds a small share of the sales anywhere, so every area with some is listed.
  const matching = all.filter((row) => (isRange ? row.within > 0 : row.within / row.count >= MIN_SHARE))
    .sort((a, b) => b.within - a.within || b.pct - a.pct || a.name.localeCompare(b.name));
  const details: string[] = [];
  let headline: string;
  let rows: BudgetRow[];
  const [first] = matching;
  if (first) {
    rows = matching.slice(0, MAX_ROWS);
    headline = `${first.name} had the most ${homes} sold for ${text}: ${salesOf(first.within, first.count)} ${when(plan)}.`;
    details.push(
      isRange ? (matching.length === 1 ? "It's the only area with sales in this price range." : `${matching.length} areas had sales in this price range.`) : `${matching.length === 1 ? "It's the only area" : `It's one of ${matching.length} areas`} where at least a quarter of these sales fit the budget.`,
      `Across Dubai, ${salesOf(cityWithin, citySales)} ${isRange ? "were in it" : "fit it"}.`,
    );
  } else if (isRange) {
    rows = [];
    headline = cityWithin === 0
      ? `No ${homes} sold for ${text} ${when(plan)}.`
      : `Few ${homes} sold for ${text}: ${salesOf(cityWithin, citySales)} across Dubai ${when(plan)}.`;
  } else {
    rows = all.sort((a, b) => a.median - b.median).slice(0, CLOSEST_ROWS);
    headline = cityWithin === 0
      ? `No ${homes} sold for ${text} ${when(plan)}.`
      : `Few ${homes} sold for ${text}: ${salesOf(cityWithin, citySales)} across Dubai ${when(plan)}.`;
    details.push("In no area did a quarter of these sales fit the budget. The list shows the areas with the lowest usual prices.");
  }
  if (plan.registration === "any") details.push(MIXED_HOMES);
  details.push("These are past sales, not homes for sale now.");
  return { answer: { headline, details }, budget: { budget: limits.to, from: limits.from, of: "sale", scope: "city", rows, matching: matching.length, check: null }, sql: SHOWN_SQL, warnings };
}

/** How many of the sales in the places asked about fit the budget. Null when there are no sales. */
export function budgetInPlaces(plan: QueryPlan, places: ResolvedPlace[], labels: string[], salesByPlace: SaleRecord[][]): { answer: Answer; budget: BudgetResult } | null {
  const limits = priceLimits(plan)!;
  const text = limitWords(limits, formatAsking);
  const rows = salesByPlace.map((sales, i): BudgetRow => {
    const fits = sales.filter((sale) => isWithin(sale.price_aed, limits)).length;
    return { name: labels[i]!, subtitle: null, count: sales.length, within: fits, pct: sales.length ? share(fits, sales.length) : 0, median: summarize(sales).medianPrice ?? 0, yield: null, question: null };
  }).filter((row) => row.count > 0);
  if (rows.length === 0) return null;
  const sentences = rows.map((row) => `${salesOf(row.within, row.count)} of ${subject(plan, row.name)} ${when(plan)} were for ${text}.`);
  const [headline, ...details] = sentences as [string, ...string[]];
  const [place] = places;
  const check = limits.from === null && places.length === 1 && place!.kind !== "building" && plan.rooms !== "any" ? `Is ${formatAsking(limits.to!)} fair for a ${homesName(plan, false)} in ${place!.label.replace(/ \([^()]+\)$/, "")}?` : null;
  return { answer: { headline, details }, budget: { budget: limits.to, from: limits.from, of: "sale", scope: "places", rows, matching: rows.length, check } };
}
