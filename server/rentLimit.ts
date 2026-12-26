// Counts past rents within a limit, such as "1-bed rent under 100K in JVC".
//
// With a place it says what share of new contracts were within the limit.
// Without one it lists the areas with the most. A place with many contracts keeps
// 41 evenly spaced rents instead of all of them, so its share is a close estimate.

import { formatNumber, subject, type Answer } from "./answer";
import { askedAs, homesName, homesOf, loadTable, MAX_ROWS, MIN_SHARE, share, shareText, TYPES, type BudgetResult, type BudgetRow } from "./budget";
import type { History } from "./history";
import { limitWords, type Limits } from "./limits";
import type { ResolvedPlace } from "./placeLabels";
import type { QueryPlan } from "./plan";
import { loadRentPlaces, missingRents, periodText, periodTitle, RECENT, rentHistory, rentRows, type LoadedPlace, type RentResult } from "./rents";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

const money = (value: number) => `AED ${formatNumber(value)}`;

/** Share of rents up to `value`, from 0 to 1. `points` are sorted rents, or evenly spaced ones when there are fewer than `count`. */
export function shareUpTo(points: number[], count: number, value: number, including = true): number {
  const lower = points.filter((point) => (including ? point <= value : point < value)).length;
  if (points.length === count) return lower / count;
  if (lower === 0) return 0;
  if (lower === points.length) return 1;
  const [before, after] = [points[lower - 1]!, points[lower]!];
  return (lower - 1 + (value - before) / (after - before)) / (points.length - 1);
}

const shareWithin = (points: number[], count: number, { from, to }: Limits): number =>
  Math.max(0, (to === null ? 1 : shareUpTo(points, count, to)) - (from === null ? 0 : shareUpTo(points, count, from, false)));

/** Contracts within the limits, for one or more kinds of home. Each is [contracts, median, ...rents]. */
function countWithin(groups: number[][], limits: Limits): { count: number; within: number; exact: boolean } {
  let [count, within, exact] = [0, 0, true];
  for (const [contracts, , ...points] of groups as [number, number, ...number[]][]) {
    count += contracts;
    within += contracts * shareWithin(points, contracts, limits);
    if (points.length !== contracts) exact = false;
  }
  return { count, within: Math.round(within), exact };
}

const contractsOf = (within: number, count: number) => `${formatNumber(within)} of ${formatNumber(count)} new contracts (${shareText(within, count)})`;
const toRow = ({ exact, ...row }: BudgetRow & { exact: boolean }): BudgetRow => (exact ? row : { ...row, estimated: true });
const rowOf = (name: string, subtitle: string | null, groups: number[][], median: number, limits: Limits, question: string | null): BudgetRow & { exact: boolean } => {
  const { count, within, exact } = countWithin(groups, limits);
  return { name, subtitle, count, within, pct: count ? share(within, count) : 0, median, yield: null, question, exact };
};
/** The median across several kinds of home can't be worked out from their own medians, so it comes from their rents, weighted by contracts. */
function medianOf(groups: number[][]): number {
  if (groups.length === 1) return groups[0]![1]!;
  const weighted = groups.flatMap(([count, , ...points]) => points.map((rent) => ({ rent, weight: count! / points.length }))).sort((a, b) => a.rent - b.rent);
  const half = weighted.reduce((sum, { weight }) => sum + weight, 0) / 2;
  let passed = 0;
  return weighted.find(({ weight }) => (passed += weight) >= half)!.rent;
}

export type RentLimitAnswer = { refusal: string; suggestions?: string[] }
  | { answer: Answer; budget: BudgetResult; rent: RentResult | null; history: History | null; sql: string };

const NOTES = ["These are past contracts, not homes to rent now."];

async function rentsByArea(plan: QueryPlan, limits: Limits): Promise<RentLimitAnswer> {
  if (plan.propertyType === "any" && plan.rooms === "any") {
    return {
      refusal: "Add the bedrooms or the type of home, so I can compare like with like.",
      suggestions: ["studio apartment", "1-bed apartment", "2-bed apartment"].map((home) => `Rent for ${home}s ${askedAs(limits, money)} a year`),
    };
  }
  const table = await loadTable();
  const text = limitWords(limits, money);
  const homes = homesOf({ ...plan, registration: "any" });
  const groups = new Map<string, number[][]>();
  for (const [key, areas] of Object.entries(table.rents)) {
    const [type, rooms] = key.split("|");
    if ((plan.propertyType !== "any" && type !== plan.propertyType) || (plan.rooms !== "any" && rooms !== plan.rooms)) continue;
    for (const [area, figures] of Object.entries(areas)) groups.set(area, [...(groups.get(area) ?? []), figures]);
  }
  if (groups.size === 0) return { refusal: `There are too few rent contracts for ${homes} to compare areas.` };
  const all = [...groups].map(([area, figures]) => rowOf(table.areas[area]!.name, table.areas[area]!.subtitle, figures, medianOf(figures), limits, `Rent for ${homesName({ ...plan, registration: "any" })} in ${table.areas[area]!.ask} ${askedAs(limits, money)} a year`));
  const isRange = limits.from !== null;
  const matching = all.filter((row) => (isRange ? row.within > 0 : row.within / row.count >= MIN_SHARE)).sort((a, b) => b.within - a.within || b.pct - a.pct || a.name.localeCompare(b.name));
  const [first] = matching;
  const when = periodText(RECENT);
  const cheapest = [...all].sort((a, b) => a.median - b.median).slice(0, 5);
  const rows = first ? matching.slice(0, MAX_ROWS) : isRange ? [] : cheapest;
  const answer: Answer = first
    ? {
      headline: `${first.name} had the most ${homes} rented for ${text} a year: ${first.exact ? "" : "about "}${contractsOf(first.within, first.count)} ${when}.`,
      details: [isRange ? `${matching.length} areas had new contracts in this range.` : `In ${matching.length} areas, at least a quarter of new contracts fit the budget.`, ...NOTES],
    }
    : { headline: `Few or no ${homes} rented for ${text} a year ${when}.`, details: [...(rows.length ? ["In no area did a quarter of new contracts fit the budget. The list shows the areas with the lowest usual rents."] : []), ...NOTES] };
  return {
    answer, rent: null, history: null, sql: "-- Counted once, when the data is prepared\nSELECT place, data\nFROM rent_figures",
    budget: { budget: limits.to, from: limits.from, of: "rent", scope: "city", rows: rows.map(toRow), matching: matching.length, check: null },
  };
}

/** The figures a place has for the homes asked about, one for each type and bedroom count. */
function groupsIn(place: LoadedPlace, plan: QueryPlan, kind: "new" | "renewed"): number[][] {
  const rooms = place.rooms ?? plan.rooms;
  return Object.entries(place.data?.spread ?? {}).flatMap(([key, points]) => {
    const [type, beds, contracts] = key.split("|");
    if (contracts !== kind || !TYPES.some((known) => known === type) || (plan.propertyType !== "any" && type !== plan.propertyType) || (rooms !== "any" && beds !== rooms)) return [];
    const [count = 0, median = 0] = place.data!.rents[key]?.[RECENT] ?? [];
    return count >= LOW_SAMPLE_THRESHOLD ? [[count, median, ...points]] : [];
  });
}

export async function answerRentLimit(plan: QueryPlan, resolved: ResolvedPlace[]): Promise<RentLimitAnswer> {
  const limits = plan.rentLimit!;
  if (resolved.length === 0) return rentsByArea(plan, limits);
  const { places, sql } = await loadRentPlaces(resolved);
  const missing = places.findIndex((place) => !place.data);
  if (missing >= 0) return missingRents(resolved[missing], places[missing]!.label);
  const text = limitWords(limits, money);
  const kind = plan.contracts ?? "new";
  const sides = places.map((place) => ({ place, groups: groupsIn(place, plan, kind) }));
  const known = sides.filter(({ groups }) => groups.length > 0);
  if (known.length === 0) return { refusal: `There are too few rent contracts in ${places[0]!.label} to answer that.` };
  const rows = known.map(({ place, groups }) => rowOf(place.label, null, groups, groups.length === 1 ? groups[0]![1]! : place.data!.rents[`${plan.propertyType}|${place.rooms ?? plan.rooms}|${kind}`]?.[RECENT]?.[1] ?? medianOf(groups), limits, null));
  const when = periodText(RECENT);
  const sentences = rows.map((row) => `${row.exact ? "" : "About "}${formatNumber(row.within)} of ${formatNumber(row.count)} ${kind} contracts (${shareText(row.within, row.count)}) for ${subject({ ...plan, registration: "any" }, row.name)} ${when} were for ${text} a year.`);
  const [headline, ...others] = sentences as [string, ...string[]];
  const medians = rows.length === 1 ? [`The median was ${money(rows[0]!.median)} a year.`] : [];
  return {
    answer: { headline, details: [...others, ...medians, "These are one-year contracts for a single home.", ...NOTES] },
    budget: { budget: limits.to, from: limits.from, of: "rent", scope: "places", rows: rows.map(toRow), matching: rows.length, check: null },
    rent: { role: "answer", period: periodTitle(RECENT), rows: rentRows(places, plan, RECENT) },
    history: rentHistory(places, plan, null), sql,
  };
}
