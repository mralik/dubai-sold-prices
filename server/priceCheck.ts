// Checks an asking price against past sales of similar homes.
//
// It says where the price sits among those sales. It isn't a valuation.
// "Similar" means the same place, type, bedrooms and off-plan or ready status,
// and within 15% of the size when one is given. On the real sales, splitting
// off-plan from ready and matching the size this way brought the typical gap
// between a home's price and the group's median from 11.6% down to 7.7%.

import { percentile } from "./aggregate";
import { formatAed, formatNumber, subject, type Answer } from "./answer";
import { buildingKey, buildingName, buildingSlugIsShared, canonicalBuilding } from "./buildings";
import { periodLabel, type QueryPlan } from "./plan";
import { positionOf, positionText, type Position } from "./position";
import { SIZE_BAND, SIZE_STEP, similarSizes } from "./sizeBand";
import type { SaleRecord } from "./sampleData";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

export { SIZE_BAND };
const BARS = 18;

export interface PriceGroup extends Position {
  registration: "off-plan" | "ready";
  count: number;
  /** What was compared for this group. Ready and off-plan can differ: each uses the price per sq ft when it has too few sales of the size asked. */
  basis: "price" | "psf";
  /** In dirhams, or dirhams per sq ft when `basis` is "psf". */
  median: number;
  p25: number;
  p75: number;
  /** The asking price against the median, in percent. */
  gapPct: number;
}

export interface PriceCheck {
  price: number;
  sizeSqft: number | null;
  /** What was compared: the price, or the price per sq ft. */
  basis: "price" | "psf";
  /** The figure compared: `price`, or the asking price per sq ft. */
  value: number;
  /** Whether only sales of a similar size were used. */
  sized: boolean;
  main: PriceGroup;
  /** The same check against the other status, when the question didn't name one. */
  other: PriceGroup | null;
  bars: { from: number; to: number; count: number }[];
  /** Buildings and projects in this place with enough of these sales to check against, busiest first. Left out when a building was named. */
  buildings?: { name: string; /** The name in Arabic, on an Arabic page. */ shown?: string; count: number }[];
}

export type Asking = NonNullable<QueryPlan["asking"]>;

/** Keeps the digits people typed: AED 1.325M, not AED 1.33M. */
export const formatAsking = (n: number): string =>
  n >= 1_000_000 && n % 1000 === 0 ? `AED ${n / 1_000_000}M` : n >= 1000 && n % 1000 === 0 ? `AED ${n / 1000}K` : `AED ${formatNumber(Math.round(n))}`;

/** A price rounded as the pages show it, so a question filled in for someone has the number they just read: AED 745K, AED 1.18M. */
export const asShown = (n: number): number => {
  // toFixed, as in web/src/format.ts, so an amount halfway between two goes the same way.
  if (n >= 1_000_000) return Math.round(Number((n / 1_000_000).toFixed(2)) * 1_000_000);
  return n >= 1000 ? Math.round(n / 1000) * 1000 : Math.round(n);
};

/**
 * "Is AED 1.18M fair for an off-plan 1-bed apartment in Binghatti Circle?", with the median the page shows.
 * When ready and off-plan both have enough sales it names neither, because the answer then compares the two.
 */
export function priceQuestion(home: { home: string; ready: { median: number | null }; offPlan: { median: number | null }; all: { median: number | null } }, place: string): string {
  const [ready, offPlan] = [home.ready.median, home.offPlan.median];
  const status = ready !== null && offPlan === null ? "a ready" : offPlan !== null && ready === null ? "an off-plan" : "a";
  return `Is ${formatAsking(asShown(ready ?? offPlan ?? home.all.median!))} fair for ${status} ${home.home.replace(/s$/, "")} in ${place}?`;
}

interface Similar { rows: SaleRecord[]; basis: "price" | "psf"; sized: boolean; value: number }

function similarSales(rows: SaleRecord[], { price, perSqft, sizeSqft }: Asking): Similar {
  if (perSqft) return { rows, basis: "psf", sized: false, value: price };
  if (!sizeSqft) return { rows, basis: "price", sized: false, value: price };
  const [from, to] = similarSizes(sizeSqft);
  const near = rows.filter((row) => row.size_sqft >= from && row.size_sqft <= to);
  if (near.length >= LOW_SAMPLE_THRESHOLD) return { rows: near, basis: "price", sized: true, value: price };
  // Too few of that size: price per sq ft still allows for the size.
  return { rows, basis: "psf", sized: false, value: price / sizeSqft };
}

/**
 * Puts the sales closest in size first, in steps, and the newest first in each step.
 * Never by price: that would pick the sales that agree with the price being checked.
 */
export function closestInSize(rows: SaleRecord[], sizeSqft: number): SaleRecord[] {
  // A size exactly on an edge belongs to the nearer step. The tiny allowance is for rounding: 1.15 - 1 and 1 - 0.85 aren't equal to a computer.
  const step = (row: SaleRecord) => Math.max(1, Math.ceil(Math.abs(row.size_sqft - sizeSqft) / (sizeSqft * SIZE_STEP) - 1e-9));
  return [...rows].sort((a, b) => step(a) - step(b) || newestFirst(a, b));
}
export const newestFirst = (a: SaleRecord, b: SaleRecord): number => b.instance_date.localeCompare(a.instance_date) || b.transaction_id.localeCompare(a.transaction_id);

const valuesOf = ({ rows, basis }: Similar) => rows.map((row) => (basis === "psf" ? row.price_per_sqft : row.price_aed)).sort((a, b) => a - b);

function place(similar: Similar, registration: PriceGroup["registration"]): PriceGroup | null {
  const values = valuesOf(similar);
  if (values.length < LOW_SAMPLE_THRESHOLD) return null;
  const { value } = similar;
  const lower = values.filter((v) => v < value).length;
  const higher = values.filter((v) => v > value).length;
  const median = percentile(values, 0.5)!;
  return {
    registration, count: values.length, basis: similar.basis, median,
    ...positionOf(lower, higher, values.length),
    p25: percentile(values, 0.25)!, p75: percentile(values, 0.75)!,
    gapPct: Math.round((value / median - 1) * 100),
  };
}

/** Equal-width bars over the bulk of the sales. The few beyond each end count in the end bars. */
function barsOf(values: number[]): PriceCheck["bars"] {
  const from = percentile(values, 0.02)!;
  const width = (percentile(values, 0.98)! - from) / BARS;
  if (width <= 0) return [];
  const bars = Array.from({ length: BARS }, (_, i) => ({ from: from + i * width, to: from + (i + 1) * width, count: 0 }));
  for (const value of values) bars[Math.min(BARS - 1, Math.max(0, Math.floor((value - from) / width)))]!.count++;
  return bars;
}

export interface CheckedPrice {
  check: PriceCheck;
  /** The sales the price was compared with. */
  rows: SaleRecord[];
  /** The plan with the type and status that were used. */
  plan: QueryPlan;
  answer: Answer;
  warnings: string[];
}

/** Projects with enough of the compared sales for a check of their own. */
export function buildingsToCheck(rows: SaleRecord[]): NonNullable<PriceCheck["buildings"]> {
  const found = new Map<string, { name: string; key: string; area: string; count: number }>();
  for (const { project_name, area_name_en } of rows) {
    const key = canonicalBuilding(buildingKey(project_name, area_name_en));
    if (!key) continue;
    const known = found.get(key);
    if (known) known.count++;
    else found.set(key, { name: buildingName(key), key, area: area_name_en, count: 1 });
  }
  return [...found.values()].filter(({ count }) => count >= LOW_SAMPLE_THRESHOLD).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    // A name used in two areas is only clear with its area.
    .map(({ name, key, area, count }) => ({ name: buildingSlugIsShared(key) ? `${name} in ${area}` : name, count }));
}

/** Null when there are too few similar sales. */
export function checkPrice(allRows: SaleRecord[], asked: QueryPlan, placeLabels: string[]): CheckedPrice | null {
  const asking = asked.asking!;
  const plan = { ...asked };
  const notes: string[] = [];

  let rows = allRows;
  if (plan.propertyType === "any") {
    const villas = rows.filter((row) => row.property_type !== "apartment");
    const apartments = rows.filter((row) => row.property_type === "apartment");
    const mostlyVillas = villas.length > apartments.length;
    rows = mostlyVillas ? villas : apartments;
    plan.propertyType = mostlyVillas ? "villa" : "apartment";
    if (villas.length > 0 && apartments.length > 0) notes.push(`I compared it with ${plan.propertyType}s, the most common type here. Name another type to compare with that instead.`);
  }

  const groups = (["ready", "off-plan"] as const)
    .filter((registration) => plan.registration === "any" || plan.registration === registration)
    .map((registration) => ({ registration, similar: similarSales(rows.filter((row) => row.registration === registration), asking) }))
    .map((group) => ({ ...group, result: place(group.similar, group.registration) }));
  const used = groups.filter((group) => group.result !== null);
  const [main, other] = used;
  if (!main) return null;

  if (plan.registration === "any") {
    notes.unshift(main.registration === "ready"
      ? `I compared it with ready homes.${other ? " Add \"off-plan\" if it isn't finished yet." : ""}`
      : "There are too few ready sales here, so I compared it with off-plan ones.");
  }
  plan.registration = main.registration;
  const { similar } = main;
  const check: PriceCheck = {
    price: asking.price, sizeSqft: asking.sizeSqft, basis: similar.basis, value: similar.value, sized: similar.sized,
    main: main.result!, other: other?.result ?? null, bars: barsOf(valuesOf(similar)),
  };
  const gap = check.value / check.main.median;
  return {
    check, rows: similar.rows, plan, answer: writeCheck(plan, check, asking, placeLabels, notes),
    warnings: gap < 0.4 || gap > 3 ? ["That's very far from the usual price here. Check that the price and the details are right."] : [],
  };
}

function writeCheck(plan: QueryPlan, check: PriceCheck, asking: Asking, placeLabels: string[], notes: string[]): Answer {
  const { main, basis } = check;
  const unit = basis === "psf" ? " per sq ft" : "";
  const price = formatAsking(asking.price);
  const size = asking.sizeSqft ? `${formatNumber(asking.sizeSqft)} sq ft` : "";
  const what = basis === "price" ? `${price} is`
    : asking.perSqft ? `${price} per sq ft is`
      : `${price} for ${size} is AED ${formatNumber(Math.round(check.value))} per sq ft,`;
  const position = basis === "psf" ? positionText(main, "price per sq ft", "", "prices per sq ft") : positionText(main, "sale price");
  const months = plan.dateFrom === plan.dateTo ? `in ${periodLabel(plan.dateFrom, plan.dateTo)}` : `between ${periodLabel(plan.dateFrom, plan.dateTo).replace(" – ", " and ")}`;
  const median = `${basis === "psf" ? `AED ${formatNumber(Math.round(main.median))}` : formatAed(main.median)}${unit}`;
  return {
    headline: `${what} ${position} for ${subject(plan, undefined, placeLabels)} ${months}.`,
    details: [
      `${main.gapPct === 0 ? "That's about the same as" : `That's ${Math.abs(main.gapPct)}% ${main.gapPct > 0 ? "above" : "below"}`} the median of ${median}, from ${formatNumber(main.count)} sales.`,
      ...(check.sized ? [`These sales are all within ${SIZE_BAND * 100}% of ${size}.`]
        : size ? [`Fewer than ${LOW_SAMPLE_THRESHOLD} of these sales are close to ${size}, so I compared the price per sq ft instead.`] : []),
      ...notes,
    ],
  };
}

/** Why a price couldn't be checked. */
export const tooFewToCheck = (placeLabel: string, isBuilding: boolean): string =>
  `There are too few similar sales in ${placeLabel} to check a price against. ${isBuilding ? "Try the area around it" : "Try leaving out a detail"}.`;
