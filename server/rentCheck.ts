// Checks a rent against one-year contracts for similar homes.
//
// It says where the rent sits among those contracts. It isn't Dubai's rental
// index, which decides how much a rent may go up on renewal.
// "Similar" means the same place, type and bedrooms over the latest 12 months.
// New and renewed contracts stay apart, because renewed rents are usually lower.

import { formatNumber, subject, type Answer } from "./answer";
import type { History } from "./history";
import type { ResolvedPlace } from "./placeLabels";
import type { QueryPlan } from "./plan";
import { contractWord, loadRentPlaces, mainType, missingRents, periodText, periodTitle, RECENT, rentHistory, rentRows, type RentPlace, type RentResult } from "./rents";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

/** Up to this many contracts, every rent is stored and the share is exact. Above it, this many evenly spaced points are. */
export const SPREAD_POINTS = 41;

export type RentAsked = NonNullable<QueryPlan["rentCheck"]>;

export interface RentGroup {
  kind: "new" | "renewed";
  count: number;
  /** Share of these contracts with a lower rent, 0 to 100. Only 0 or 100 when it's none or all of them. */
  lowerPct: number;
  /** Whether every contract was counted, or the share was read from evenly spaced points. */
  exact: boolean;
  median: number;
  p25: number;
  p75: number;
  /** The range that leaves out the lowest and highest 2.5%. */
  from: number;
  to: number;
  /** The rent against the median, in percent. */
  gapPct: number;
}

export interface RentCheck {
  /** What was asked, a month or a year. */
  amount: number;
  monthly: boolean;
  /** A year. */
  rent: number;
  sizeSqft: number | null;
  main: RentGroup;
  other: RentGroup | null;
}

/**
 * Share of rents below `value`, from sorted rents or evenly spaced points of them.
 * Contracts at exactly this rent count as half lower, half higher.
 */
export function shareBelow(points: number[], count: number, value: number): number {
  const last = points.length - 1;
  if (value < points[0]!) return 0;
  if (value > points[last]!) return 100;
  const lower = points.filter((point) => point < value).length;
  const same = points.filter((point) => point === value).length;
  let share: number;
  if (points.length === count) share = (lower + same / 2) / count;
  // The points are 0%, 2.5%, 5% and so on, so a repeated one covers a stretch.
  else if (same > 0) share = (lower + (same - 1) / 2) / last;
  else share = (lower - 1 + (value - points[lower - 1]!) / (points[lower]! - points[lower - 1]!)) / last;
  return Math.min(99, Math.max(1, Math.round(share * 100)));
}

const at = (points: number[], share: number): number => {
  const position = share * (points.length - 1);
  const low = Math.floor(position);
  return Math.round(points[low]! + ((points[low + 1] ?? points[low]!) - points[low]!) * (position - low));
};

function group(data: RentPlace, type: string, rooms: string, kind: RentGroup["kind"], rent: number): RentGroup | null {
  const key = `${type}|${rooms}|${kind}`;
  const [count = 0, median = 0, , , p25 = 0, p75 = 0] = data.rents[key]?.[RECENT] ?? [];
  const points = data.spread?.[key];
  if (count < LOW_SAMPLE_THRESHOLD || !points) return null;
  return {
    kind, count, median, p25, p75, exact: points.length === count, lowerPct: shareBelow(points, count, rent),
    from: at(points, 0.025), to: at(points, 0.975), gapPct: Math.round((rent / median - 1) * 100),
  };
}

const money = (value: number) => `AED ${formatNumber(Math.round(value))}`;
const position = ({ lowerPct, exact, kind }: RentGroup): string => {
  if (lowerPct === 0 || lowerPct === 100) return `${lowerPct === 0 ? "lower" : "higher"} than every ${kind} rent`;
  const about = exact ? "" : "about ";
  return lowerPct >= 50 ? `higher than ${about}${lowerPct}% of ${kind} rents` : `lower than ${about}${100 - lowerPct}% of ${kind} rents`;
};
const gapText = ({ gapPct, median, count, kind }: RentGroup): string =>
  `${gapPct === 0 ? "about the same as" : `${Math.abs(gapPct)}% ${gapPct > 0 ? "above" : "below"}`} the median of ${money(median)}, from ${contractWord(kind, count)}.`;

function suggestionFor(plan: QueryPlan, area: string): string {
  const { amount, monthly, sizeSqft } = plan.rentCheck!;
  const type = plan.propertyType === "any" ? "apartment" : plan.propertyType;
  const home = `${plan.rooms === "studio" ? "studio " : `${plan.rooms === "5+" ? "5+ bed" : `${plan.rooms}-bed`} `}${type}`;
  return `Is ${money(amount)}${monthly ? " a month" : ""} a fair rent for a ${home}${sizeSqft ? ` of ${formatNumber(sizeSqft)} sq ft` : ""} in ${area}?`;
}

export type CheckedRent = { refusal: string; suggestions?: string[] }
  | { check: RentCheck; plan: QueryPlan; answer: Answer; rent: RentResult; history: History | null; sql: string; warnings: string[] };

export async function checkRent(asked: QueryPlan, resolved: ResolvedPlace[]): Promise<CheckedRent> {
  const { amount, monthly, sizeSqft, assumed } = asked.rentCheck!;
  const rent = monthly ? amount * 12 : amount;
  const { places, sql } = await loadRentPlaces(resolved);
  const [place] = places as [(typeof places)[number]];
  const where = resolved[0]!;
  const area = where.kind === "building" ? where.name.slice(where.name.indexOf("|") + 1) : null;
  if (!place.data) return missingRents(where, place.label, area ? suggestionFor(asked, area) : undefined);

  const notes: string[] = [];
  const plan = { ...asked };
  if (plan.propertyType === "any") {
    const type = mainType(places, plan.rooms);
    if (type) {
      plan.propertyType = type as QueryPlan["propertyType"];
      if (rentRows(places, asked, RECENT).some((row) => row.type !== type)) notes.push(`I compared it with ${type}s, the most common type with these bedrooms here. Name another type to compare with that instead.`);
    }
  }
  const first = plan.contracts ?? "new";
  const [main, other] = [first, first === "new" ? "renewed" as const : "new" as const]
    .map((kind) => group(place.data!, plan.propertyType, plan.rooms, kind, rent)).filter((found) => found !== null);
  if (!main) {
    return {
      refusal: `There are too few similar rent contracts in ${place.label} to check a rent against. ${area ? "Try the area around it" : "Try another home type or bedroom count"}.`,
      ...(area ? { suggestions: [suggestionFor(plan, area)] } : {}),
    };
  }
  if (main.kind !== first) notes.unshift(`There are too few ${first} contracts here, so I compared it with ${main.kind} ones.`);

  const homes = subject({ ...plan, registration: "any" }, place.label);
  const psf = place.data.rents[`${plan.propertyType}|${plan.rooms}|${main.kind}`]![RECENT]![2]!;
  const answer: Answer = {
    headline: `${money(amount)} a ${monthly ? `month (${money(rent)} a year)` : "year"} is ${position(main)} for ${homes} ${periodText(RECENT)}.`,
    details: [
      `That's ${gapText(main)}`,
      ...(other ? [`It's ${position(other)}, and ${gapText(other)}`] : []),
      `Half of the ${main.kind} contracts were between ${money(main.p25)} and ${money(main.p75)}.`,
      ...(sizeSqft && psf ? [`For ${formatNumber(sizeSqft)} sq ft, that's ${money(rent / sizeSqft)} per sq ft a year, against a median of ${money(psf)}.`] : []),
      ...notes,
    ],
  };
  const gap = rent / main.median;
  return {
    check: { amount, monthly, rent, sizeSqft, main, other: other ?? null },
    plan, answer, sql,
    rent: { role: "answer", period: periodTitle(RECENT), rows: rentRows(places, plan, RECENT) },
    history: rentHistory(places, plan, null),
    warnings: [
      ...(assumed ? [`I read ${money(amount)} as a ${monthly ? "monthly" : "yearly"} rent. If it's a sale price, add the word "price".`] : []),
      ...(gap < 0.4 || gap > 2.5 ? ["That's very far from the usual rent here. Check the amount, whether it's monthly or yearly, and the other details."] : []),
    ],
  };
}
