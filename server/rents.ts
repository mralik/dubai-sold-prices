// Rents and gross rental yields.
//
// Rent = median yearly rent of one-year contracts for a single home.
// Gross yield = median rent on NEW contracts ÷ median price of READY sales, for
// the same place, home type, bedrooms and period. The figures of each place are
// worked out in advance (data/rentFigures.ts) and stored as one database row.

import { formatAed, formatNumber, highestAndLowest, subject, type Answer } from "./answer";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { ALL_PLACES, changeText, partialYear, placeKey, yearsBetween, type History, type HistoryLine } from "./history";
import { initialYieldNote } from "./initialSales";
import type { ResolvedPlace } from "./placeLabels";
import { periodLabel, type QueryPlan } from "./plan";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

export const RENT_SCHEMA = `CREATE TABLE IF NOT EXISTS rent_figures (
  place TEXT PRIMARY KEY,
  data  TEXT NOT NULL
) WITHOUT ROWID;
`;

/** The period key of the 12-month window. Other keys are years. */
export const RECENT = "recent";
/** Rents and prices are only compared when the homes rented and sold are alike: about the same size... */
export const MIN_SIZE_RATIO = 0.8;
export const MAX_SIZE_RATIO = 1.25;
/** ...and with a yield per sq ft within a quarter of the yield itself. This catches a few very different homes among the largest ones. */
export const MAX_PSF_GAP = 0.25;

/** [contracts, rent, rent per sq ft, size, 25th percentile, 75th percentile]. Only the count when there are fewer than 10. */
type RentFigure = number[];
/** [sales, price, size, price per sq ft]. Only the count when there are fewer than 10. */
type SaleFigure = number[];
type ByPeriod<T> = Record<string, T>;
export interface RentPlace {
  /** "type|rooms|new" or "type|rooms|renewed" -> period. Type and rooms can be "any". */
  rents: Record<string, ByPeriod<RentFigure>>;
  /** Ready homes only: "type|rooms" -> period. */
  sales: Record<string, ByPeriod<SaleFigure>>;
  /** Where "initial sales" clearly move the recent ready price: "type|rooms" -> [how many, then the sale figure without them]. */
  initial?: Record<string, number[]>;
  /** Recent rents for checking one: every rent, sorted, or 41 evenly spaced points from the lowest to the highest. Same keys as `rents`, without "any". */
  spread?: Record<string, number[]>;
}

export type YieldGap = "few_contracts" | "few_sales" | "different_homes" | "citywide";

export function grossYield(rent: RentFigure | undefined, sale: SaleFigure | undefined): { value: number } | { gap: YieldGap } {
  const [contracts = 0, yearly = 0, rentPsf = 0, rentSize = 0] = rent ?? [];
  const [sales = 0, price = 0, saleSize = 0, salePsf = 0] = sale ?? [];
  if (contracts < LOW_SAMPLE_THRESHOLD || yearly <= 0) return { gap: "few_contracts" };
  if (sales < LOW_SAMPLE_THRESHOLD || price <= 0) return { gap: "few_sales" };
  const ratio = saleSize > 0 ? rentSize / saleSize : 0;
  const psfRatio = salePsf > 0 ? (rentPsf / salePsf) / (yearly / price) : 0;
  if (ratio < MIN_SIZE_RATIO || ratio > MAX_SIZE_RATIO || Math.abs(psfRatio - 1) > MAX_PSF_GAP) return { gap: "different_homes" };
  return { value: Math.round((yearly / price) * 1000) / 10 };
}

export interface RentSide { count: number; rent: number | null; psf: number | null }

export interface RentRow {
  place: string;
  home: string;
  type: string;
  rooms: string;
  new: RentSide & { low: number | null; high: number | null };
  renewed: RentSide;
  sales: { count: number; price: number | null };
  yield: number | null;
  gap: YieldGap | null;
  /** Set when "initial sales" clearly move the price behind this yield. `yield` is the one without them, or null if it can't be worked out. */
  initial?: { count: number; total: number; yield: number | null };
}

export interface RentResult {
  /** "answer" when the question was about rent, "extra" next to a sales answer. */
  role: "answer" | "extra";
  period: string;
  rows: RentRow[];
  /** True when the answer already has the note about initial sales. */
  noted?: boolean;
  /** The figures the answer leads with, one per place or bedroom count, or per home for the yields of one place. */
  sides?: RentHeadline[];
}

export interface RentHeadline {
  name: string;
  /** A rent, a yield or a number of contracts, whichever was asked for. */
  value: number;
  /** The highest yield, when homes in this place differ. */
  to: number | null;
  count: number;
  low: number | null;
  high: number | null;
  /** The ready sale price behind a yield. */
  price: number | null;
}

/** The label when no place is named. Homes rent and sell in different parts of the city, so it never gets a yield. */
const CITY = "Dubai";
const TYPES = ["apartment", "townhouse", "villa"];
const ROOMS = ["studio", "1", "2", "3", "4", "5+"];

export const homeName = (type: string, rooms: string): string =>
  rooms === "studio" ? "Studio apartments" : `${rooms === "5+" ? "5+ bed" : `${rooms}-bed`} ${type}s`;

const side = (figure: RentFigure | undefined): RentSide => ({ count: figure?.[0] ?? 0, rent: figure?.[1] ?? null, psf: figure?.[2] || null });

function rentRow(label: string, data: RentPlace, type: string, rooms: string, period: string): RentRow {
  const fresh = data.rents[`${type}|${rooms}|new`]?.[period];
  const sale = data.sales[`${type}|${rooms}`]?.[period];
  const [initialCount, ...others] = period === RECENT ? data.initial?.[`${type}|${rooms}`] ?? [] : [];
  const without = initialCount ? grossYield(fresh, others) : null;
  const result = label === CITY ? { gap: "citywide" as const } : grossYield(fresh, sale);
  return {
    place: label, home: homeName(type, rooms), type, rooms,
    new: { ...side(fresh), low: fresh?.[4] ?? null, high: fresh?.[5] ?? null },
    renewed: side(data.rents[`${type}|${rooms}|renewed`]?.[period]),
    sales: { count: sale?.[0] ?? 0, price: sale?.[1] ?? null },
    yield: "value" in result ? result.value : null,
    gap: "gap" in result ? result.gap : null,
    ...(without && "value" in result ? { initial: { count: initialCount!, total: sale![0]!, yield: "value" in without ? without.value : null } } : {}),
  };
}

/** One row per type and bedroom count that fits the plan and has enough contracts to show. */
export function rentRows(places: LoadedPlace[], plan: QueryPlan, period: string): RentRow[] {
  const types = plan.propertyType === "any" ? TYPES : [plan.propertyType];
  return places.flatMap(({ label, name, rooms: side, data }) => (data ? types.flatMap((type) => (side ? [side] : plan.rooms === "any" ? ROOMS : [plan.rooms]).map((room) => rentRow(name ?? label, data, type, room, period))) : []))
    .filter((row) => row.new.rent !== null || row.renewed.rent !== null);
}

export interface LoadedPlace {
  label: string;
  data: RentPlace | null;
  building?: boolean;
  /** Set when bedroom counts are compared: the place alone, and the bedrooms of this side. */
  name?: string;
  rooms?: string;
}

export async function loadRentPlaces(places: ResolvedPlace[]): Promise<{ places: LoadedPlace[]; sql: string }> {
  const keys = places.length ? places.map(placeKey) : [ALL_PLACES];
  const sql = `SELECT place, data\nFROM rent_figures\nWHERE place IN (${keys.map(() => "?").join(", ")})`;
  const found = new Map((await query<{ place: string; data: string }>(sql, keys)).map((row) => [row.place, JSON.parse(row.data) as RentPlace]));
  return { sql, places: keys.map((key, i) => ({ label: places[i]?.label ?? CITY, data: found.get(key) ?? null, ...(places[i]?.kind === "building" ? { building: true } : {}), ...(places[i]?.rooms ? { name: places[i].place!, rooms: places[i].rooms } : {}) })) };
}

const window = () => DATA_INFO.rents!;
const rentPartial = () => partialYear(window().windowTo);

export function periodText(period: string): string {
  if (period === RECENT) return `between ${periodLabel(window().windowFrom, window().windowTo).replace(" – ", " and ")}`;
  const partial = rentPartial();
  return `in ${partial?.year === period ? partial.label : period}`;
}
export const periodTitle = (period: string): string => {
  const partial = rentPartial();
  return period === RECENT ? periodLabel(window().windowFrom, window().windowTo) : partial?.year === period ? partial.label : period;
};

/** The rent and yield lines shown next to a sales answer. Null when there's nothing reliable to show. */
export async function rentsForSales(plan: QueryPlan, resolved: ResolvedPlace[]): Promise<RentResult | null> {
  // An off-plan home can't be rented yet, and a citywide yield would mix places that rent with places that sell.
  if (!DATA_INFO.rents || resolved.length === 0 || plan.registration === "off-plan") return null;
  const { places } = await loadRentPlaces(resolved);
  const rows = rentRows(places, plan, RECENT).filter((row) => row.new.rent !== null);
  return rows.length ? { role: "extra", period: periodTitle(RECENT), rows } : null;
}

export type RentAnswer = { refusal: string; suggestions?: string[] } | { answer: Answer; rent: RentResult; history: History | null; sql: string; warnings: string[] };

const money = (value: number) => `AED ${formatNumber(value)}`;
const GROSS_NOTE = "Gross means before service charges, empty months, fees and tax. It describes past records and isn't a forecast or advice.";
export const contractWord = (kind: "new" | "renewed", count: number) => `${formatNumber(count)} ${kind} ${count === 1 ? "contract" : "contracts"}`;

/** The home type to use when a yield question doesn't name one: the type with the most new contracts. */
export function mainType(places: LoadedPlace[], rooms: string): string | null {
  const count = (type: string) => places.reduce((sum, { data, rooms: side }) => sum + (data?.rents[`${type}|${side ?? rooms}|new`]?.[RECENT]?.[0] ?? 0), 0);
  const best = [...TYPES].sort((a, b) => count(b) - count(a))[0]!;
  return count(best) > 0 ? best : null;
}

/** When a place has no rent figures at all. */
export function missingRents(place: ResolvedPlace | undefined, label: string, suggestion?: string): { refusal: string; suggestions?: string[] } {
  if (place?.kind !== "building") return { refusal: `There are too few rent contracts in ${label} to answer that.` };
  return {
    refusal: `The rent records don't have enough contracts under the name ${place.label}. They name the project, not the building, so ask about the project or the area.`,
    ...(suggestion ? { suggestions: [suggestion] } : {}),
  };
}

export async function answerRents(plan: QueryPlan, resolved: ResolvedPlace[], options: { monthly: boolean }): Promise<RentAnswer> {
  const wantsYield = plan.rentals === "yield";
  if (wantsYield && resolved.length === 0) {
    return { refusal: "Homes rent and sell in different parts of Dubai, so one yield for the whole city would mislead. Add a place, for example \"rental yield for 1-bed apartments in JVC\"." };
  }
  const { places, sql } = await loadRentPlaces(resolved);
  const missing = places.findIndex((place) => !place.data);
  if (missing >= 0) {
    const place = resolved[missing];
    const area = place?.name.slice(place.name.indexOf("|") + 1);
    return missingRents(place, places[missing]!.label, `${wantsYield ? "Rental yield" : "Rent"} for ${plan.rooms === "any" ? "" : plan.rooms === "studio" ? "studio " : `${plan.rooms === "5+" ? "5" : plan.rooms}-bed `}${plan.propertyType === "any" ? "homes" : `${plan.propertyType}s`} in ${area}`);
  }

  const from = plan.dateFrom.slice(0, 4);
  const to = plan.dateTo.slice(0, 4);
  const isTrend = plan.groupBy === "year" && from < to;
  const period = plan.groupBy === "year" && !isTrend ? from : RECENT;
  const warnings: string[] = [];
  let scope = plan;
  const hasRooms = plan.rooms !== "any" || plan.compareRooms !== undefined;
  if (wantsYield && hasRooms && plan.propertyType === "any") {
    const type = mainType(places, plan.rooms);
    if (type) {
      scope = { ...plan, propertyType: type as QueryPlan["propertyType"] };
      if (rentRows(places, plan, RECENT).some((row) => row.type !== type)) warnings.push(`This yield is for ${type}s, the most common type with these bedrooms here. Add another type to see its yield.`);
    }
  }
  if (wantsYield && isTrend && !hasRooms) {
    return {
      refusal: "Yields differ by bedroom count, so I need one to show them over time.",
      suggestions: ["studio", "1-bed", "2-bed"].map((rooms) => `Rental yield for ${rooms} apartments in ${resolved.map((place) => place.label.replace(/ \(.*\)$/, "")).join(" and ")} since ${from}`),
    };
  }

  const rows = rentRows(places, scope, period);
  const history = rentHistory(places, scope, isTrend ? [from, to] : null);
  const answer = isTrend && history ? trendAnswer(scope, history, from, to, places.map((item) => item.label)) : wantsYield ? yieldAnswer(scope, places, rows, period) : rentAnswer(scope, places, period, options.monthly);
  if (wantsYield) answer.details.push(GROSS_NOTE);
  else answer.details.push("These are one-year contracts for a single home.");
  return { answer, rent: { role: "answer", period: periodTitle(period), rows, ...(wantsYield && !isTrend && hasRooms && scope.propertyType !== "any" ? { noted: true } : {}), sides: headlineFigures(scope, places, rows, period) }, history, sql, warnings };
}

/** The same figures as the headline, for the share card. A side without a reliable one is left out. */
function headlineFigures(plan: QueryPlan, places: LoadedPlace[], rows: RentRow[], period: string): RentHeadline[] {
  const none = { to: null, low: null, high: null, price: null };
  if (plan.rentals !== "yield") {
    const kinds = plan.contracts ? [plan.contracts] : plan.metric === "count" ? ["new", "renewed"] : ["new"];
    return places.flatMap((place) => {
      const [first, ...others] = kinds.map((kind) => place.data?.rents[`${plan.propertyType}|${place.rooms ?? plan.rooms}|${kind}`]?.[period]);
      const count = [first, ...others].reduce((sum, figure) => sum + (figure?.[0] ?? 0), 0);
      if (plan.metric === "count") return count > 0 ? [{ ...none, name: place.label, value: count, count }] : [];
      const isPsf = plan.metric === "median_price_per_sqft";
      const value = isPsf ? first?.[2] || null : first?.[1] ?? null;
      return value === null ? [] : [{ ...none, name: place.label, value, count, ...(isPsf ? {} : { low: first?.[4] ?? null, high: first?.[5] ?? null }) }];
    });
  }
  const oneHome = plan.propertyType !== "any" && (plan.rooms !== "any" || plan.compareRooms !== undefined);
  return places.flatMap((place) => {
    const known = rows.filter((row) => row.place === (place.name ?? place.label) && (!place.rooms || row.rooms === place.rooms) && row.yield !== null);
    const figure = (row: RentRow, name: string): RentHeadline => ({ ...none, name, value: row.yield!, count: row.new.count, low: row.new.rent, price: row.sales.price });
    if (oneHome || known.length < 2) return known.map((row) => figure(row, oneHome ? place.label : row.home));
    if (places.length === 1) return known.sort((a, b) => b.new.count - a.new.count).map((row) => figure(row, row.home));
    const yields = known.map((row) => row.yield!);
    return [{ ...none, name: place.label, value: Math.min(...yields), to: Math.max(...yields), count: known.reduce((sum, row) => sum + row.new.count, 0) }];
  });
}

function rentAnswer(plan: QueryPlan, places: LoadedPlace[], period: string, monthly: boolean): Answer {
  const when = periodText(period);
  const lead = plan.contracts ?? "new";
  const figure = (place: LoadedPlace, kind: string) => place.data?.rents[`${plan.propertyType}|${place.rooms ?? plan.rooms}|${kind}`]?.[period];
  const who = (place: LoadedPlace) => subject({ ...plan, registration: "any" }, place.label);
  const isPsf = plan.metric === "median_price_per_sqft";
  const measure = isPsf ? "median yearly rent per sq ft" : "median yearly rent";
  const valueOf = (data: RentFigure | undefined) => (isPsf ? data?.[2] || null : data?.[1] ?? null);

  if (plan.metric === "count") {
    const sentence = (place: LoadedPlace) => {
      const counts = (["new", "renewed"] as const).filter((kind) => !plan.contracts || plan.contracts === kind).map((kind) => contractWord(kind, figure(place, kind)?.[0] ?? 0));
      return `There were ${counts.join(" and ")} for ${who(place)} ${when}.`;
    };
    const [headline, ...details] = places.map(sentence) as [string, ...string[]];
    return { headline, details };
  }

  const sentence = (place: LoadedPlace, kind: "new" | "renewed") => {
    const data = figure(place, kind);
    const value = valueOf(data);
    const count = data?.[0] ?? 0;
    if (value === null) return `There were only ${contractWord(kind, count)} for ${who(place)} ${when}, too few for a reliable median.`;
    return `The ${measure} for ${who(place)} ${when} was ${money(value)}, from ${contractWord(kind, count)}.`;
  };
  const details: string[] = [];
  let headline: string;
  const values = places.map((place) => valueOf(figure(place, lead)));
  // Bedroom counts, or three places and more, read best as a list. Their contracts are in the table.
  const isList = places.length > 2 || places[0]!.rooms !== undefined;
  if (isList && values.some((value) => value != null)) {
    const known = places.flatMap((place, i) => (values[i] == null ? [] : [{ name: place.label, value: values[i]! }]));
    headline = `${isPsf ? "Median yearly rent per sq ft" : "Median yearly rent"} ${when}: ${places.map((place, i) => `${place.label} ${values[i] == null ? "too few contracts" : money(values[i]!)}`).join(", ")}.`;
    const spread = highestAndLowest(known);
    if (spread) details.push(spread);
  } else if (places.length === 2 && values[0] != null && values[1] != null) {
    const [high, low] = values[0]! >= values[1]! ? [0, 1] : [1, 0];
    const gap = Math.round((values[high]! / values[low]! - 1) * 100);
    const homes = subject({ ...plan, registration: "any" }, "x").replace(/ in x$/, "");
    headline = gap === 0
      ? `Rents for ${homes} are about the same in ${places[0]!.label} and ${places[1]!.label}: ${money(values[0]!)} and ${money(values[1]!)} a year${isPsf ? " per sq ft" : ""}.`
      : `Rents for ${homes} are ${gap}% higher in ${places[high]!.label} than in ${places[low]!.label}: ${money(values[high]!)} against ${money(values[low]!)} a year${isPsf ? " per sq ft" : ""}.`;
    details.push(`These are medians from ${places.map((place) => `${contractWord(lead, figure(place, lead)![0]!)} in ${place.label}`).join(" and ")}, ${when}.`);
  } else {
    headline = sentence(places[0]!, lead);
    details.push(...places.slice(1).map((place) => sentence(place, lead)));
  }
  for (const [i, place] of isList ? [] : places.entries()) {
    const data = figure(place, lead);
    const named = places.length > 1 ? ` in ${place.label}` : "";
    if (monthly && !isPsf && values[i] != null) details.push(`That's about ${money(Math.round(values[i]! / 12))} a month${named}.`);
    if (!isPsf && places.length === 1 && data?.[4] !== undefined) details.push(`Half of these contracts were between ${money(data[4])} and ${money(data[5]!)}.`);
    const renewed = figure(place, "renewed");
    if (!plan.contracts && valueOf(renewed) !== null) details.push(`Renewed contracts${named} had a median of ${money(valueOf(renewed)!)}, from ${formatNumber(renewed![0]!)} contracts.`);
  }
  return { headline, details };
}

const GAP_TEXT: Record<YieldGap, string> = {
  few_contracts: "there are fewer than 10 new rent contracts",
  few_sales: "there are fewer than 10 ready sales",
  different_homes: "the homes rented and the homes sold are too different to compare",
  citywide: "homes rent and sell in different parts of Dubai",
};
const pct = (value: number) => `${value.toFixed(1)}%`;

function yieldAnswer(plan: QueryPlan, places: LoadedPlace[], rows: RentRow[], period: string): Answer {
  const when = periodText(period);
  const details: string[] = [];
  const oneHome = (plan.rooms !== "any" || plan.compareRooms !== undefined) && plan.propertyType !== "any";
  const sentences = places.map((place) => {
    if (!oneHome) {
      const known = rows.filter((row) => row.place === (place.name ?? place.label) && row.yield !== null).sort((a, b) => a.yield! - b.yield!);
      if (known.length === 0) return { value: null, text: `There aren't enough new contracts and ready sales of similar homes in ${place.label} ${when} to work out a yield.` };
      const [low, high] = [known[0]!, known.at(-1)!];
      const name = (row: RentRow) => row.home.replace(/^Studio/, "studio");
      return known.length === 1
        ? { value: low.yield, text: `The gross rental yield for ${name(low)} in ${place.label} was about ${pct(low.yield!)} ${when}.` }
        : { value: low.yield, text: `Gross rental yields in ${place.label} ran from about ${pct(low.yield!)} for ${name(low)} to ${pct(high.yield!)} for ${name(high)}, ${when}.` };
    }
    const row = rentRow(place.label, place.data!, plan.propertyType, place.rooms ?? plan.rooms, period);
    const who = subject({ ...plan, registration: "ready" }, place.label);
    if (row.yield === null) return { value: null, text: `I can't give a yield for ${who} ${when}, because ${GAP_TEXT[row.gap!]}.` };
    details.push(`${places.length > 1 ? `${place.label}: ` : ""}${places.length > 1 ? "a" : "A"} median rent of ${money(row.new.rent!)} a year on ${contractWord("new", row.new.count)}, against a median price of ${formatAed(row.sales.price!)} from ${formatNumber(row.sales.count)} ready sales.`);
    if (row.initial) details.push(initialYieldNote(row.initial, { ...(places.length > 1 ? { side: place.label } : {}), building: place.building }));
    return { value: row.yield, text: `The gross rental yield for ${who} was about ${pct(row.yield)} ${when}.` };
  });
  // Lead with a place that has a figure.
  const ordered = [...sentences].sort((a, b) => Number(b.value !== null) - Number(a.value !== null)).map(({ text }) => text);
  return { headline: ordered[0]!, details: [...ordered.slice(1), ...details] };
}

/** The yearly lines. A yield needs one home type and bedroom count, so without them there's no yield chart. */
export function rentHistory(places: LoadedPlace[], plan: QueryPlan, asked: [string, string] | null): History | null {
  const info = window();
  const wantsYield = plan.rentals === "yield";
  if (wantsYield && ((plan.rooms === "any" && !plan.compareRooms) || plan.propertyType === "any")) return null;
  const first = wantsYield && DATA_INFO.historyFrom && DATA_INFO.historyFrom > info.from ? DATA_INFO.historyFrom : info.from;
  const years = asked ? yearsBetween(asked[0] < first ? first : asked[0], asked[1]) : yearsBetween(first, info.windowTo.slice(0, 4));
  const line = (label: string, data: RentPlace | null, kind: string, rooms: string = plan.rooms): HistoryLine => ({
    label,
    points: years.map((year) => {
      const rent = data?.rents[`${plan.propertyType}|${rooms}|${kind}`]?.[year];
      const count = rent?.[0] ?? 0;
      if (wantsYield) {
        const result = grossYield(rent, data?.sales[`${plan.propertyType}|${rooms}`]?.[year]);
        return { year, count, value: "value" in result ? result.value : null };
      }
      if (plan.metric === "count") return { year, count, value: count };
      return { year, count, value: (plan.metric === "median_price_per_sqft" ? rent?.[2] || null : rent?.[1]) ?? null };
    }),
  });
  const kindLabel = (kind: string) => (kind === "new" ? "New contracts" : "Renewed contracts");
  const lines = places.length > 1 || wantsYield
    ? places.map((place) => line(places.length > 1 ? place.label : "Gross yield", place.data, wantsYield ? "new" : plan.contracts ?? "new", place.rooms))
    : (plan.contracts ? [plan.contracts] : ["new", "renewed"]).map((kind) => line(kindLabel(kind), places[0]!.data, kind));
  return { measure: wantsYield ? "yield" : "rent", metric: plan.metric, lines, partial: rentPartial(), readyOnly: false };
}

function trendAnswer(plan: QueryPlan, history: History, from: string, to: string, labels: string[]): Answer {
  const wantsYield = history.measure === "yield";
  const yearName = (year: string) => (history.partial?.year === year ? history.partial.label : year);
  const isCount = !wantsYield && plan.metric === "count";
  const format = (value: number) => (wantsYield ? pct(value) : isCount ? formatNumber(value) : money(value));
  const perPlace = labels.length > 1;
  const sentences = history.lines.map((line, i) => {
    const kind = plan.contracts ?? (!perPlace && i === 1 ? "renewed" : "new");
    const who = subject({ ...plan, registration: wantsYield ? "ready" : "any" }, perPlace ? line.label : labels[0]);
    const measure = wantsYield ? `gross rental yield for ${who}` : isCount ? `number of ${kind} contracts for ${who}` : `median yearly rent${plan.metric === "median_price_per_sqft" ? " per sq ft" : ""} on ${kind} contracts for ${who}`;
    // A part year has fewer contracts, so it can't be compared with a full one.
    const points = line.points.filter((point) => point.value !== null && point.count > 0 && !(isCount && point.year === history.partial?.year));
    if (points.length === 0) return { known: false, text: `There isn't enough data for the ${measure} in ${from}–${to}.` };
    const [a, b] = [points[0]!, points.at(-1)!];
    if (a === b) return { known: true, text: `The ${measure} was ${format(a.value!)} in ${yearName(a.year)}.` };
    const change = wantsYield ? "" : changeText(a.value!, b.value!);
    return { known: true, text: `The ${measure} went from ${format(a.value!)} in ${yearName(a.year)} to ${format(b.value!)} in ${yearName(b.year)}${change}.` };
  }).sort((x, y) => Number(y.known) - Number(x.known));
  const [headline, ...details] = sentences.map(({ text }) => text) as [string, ...string[]];
  if (!isCount && sentences.some(({ known }) => known)) details.push(`These are medians of whatever was rented${wantsYield ? " and sold" : ""} each year, so part of a change can come from different homes, not from the same homes changing.`);
  return { headline, details };
}
