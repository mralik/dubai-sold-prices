// Sorts areas for a goal, a home and a budget. It works on past sales and rents only:
// no score, and nothing about future prices. Every order is one figure the visitor can see.

import { ANY_VILLA, figuresBetween, salesBetween, unpackPrices, type RangeFigures } from "../../server/buildingFitRows";
import { decimalCommas, isUnclearNumber } from "../../server/decimals";
import type { FindHome, FindPlace, FindPrices, FindSide } from "../../server/findArea";

export { ANY_VILLA };

/** Buy to live in, buy to rent out, or rent. */
export type Goal = "live" | "let" | "rent";
export type Order = "choice" | "yield" | "income" | "price" | "space";
export type Status = "ready" | "offPlan";

export interface Wish { goal: Goal; home: string; budget: number; /** The least to pay, for buying. Without it, an area fits when its usual price does. */ from?: number | null; order: Order; /** For buying. A home to rent is always ready. */ status: Status }

/** The orders each goal offers, the usual one first. */
export const ORDERS: Record<Goal, Order[]> = { live: ["choice", "price", "space"], let: ["yield", "income", "choice", "price"], rent: ["choice", "price", "space"] };
/** A villa's recorded size can be its plot, so villas aren't sorted by it. Rents are recorded for too few buildings to sort them. */
export const ordersFor = (goal: Goal, home: string, ofBuildings = false): Order[] => ORDERS[goal].filter((order) => (order !== "space" || home.startsWith("apartment")) && (order !== "income" || !ofBuildings));

/** The deals a goal looks at. */
export const sideFor = (home: FindHome, { goal, status }: Pick<Wish, "goal" | "status">): FindSide | null =>
  goal === "rent" ? home.rent : home[status];

/** The yield for the kind of home asked for. */
export const yieldFor = (home: FindHome, status: Status): number | null => (status === "offPlan" ? home.offPlanYield : home.yield);

/** The share of deals at or under the budget, 0 to 1, read between the evenly spaced points. */
export function shareWithin(points: number[], budget: number): number {
  const last = points.length - 1;
  if (budget < points[0]!) return 0;
  if (budget >= points[last]!) return 1;
  let i = 0;
  while (points[i + 1]! <= budget) i++;
  return (i + (budget - points[i]!) / (points[i + 1]! - points[i]!)) / last;
}

export interface Match {
  place: FindPlace; home: FindHome; side: FindSide;
  /** Deals within the budget, and their share of all. Counted when there's a minimum price, about right otherwise. */
  share: number; within: number;
  /** The figures of the sales in the price range. Null without a minimum price, or with too few sales. */
  range: RangeFigures | null;
  /** Smaller places inside this one that are in the list too. */
  includes: FindPlace[];
}

/** The prices of each area, loaded once a minimum price is set. */
let file: Promise<FindPrices> | null = null;
export function loadFindPrices(): Promise<FindPrices> {
  file ??= fetch("/find-prices.json").then(async (response) => {
    if (!response.ok) throw new Error(`The prices answered ${response.status}.`);
    return await response.json() as FindPrices;
  }).catch((err: unknown) => {
    file = null;
    throw err;
  });
  return file;
}

/** Areas with enough deals for this home, whatever their price. Buying to rent out also needs a yield. */
function candidates(places: FindPlace[], wish: Wish, prices: FindPrices | null): Match[] {
  const from = wish.goal === "rent" ? null : wish.from ?? null;
  return places.flatMap((place): Match[] => {
    const home = place.homes.find((item) => item.id === wish.home);
    const side = home && sideFor(home, wish);
    if (!side || (wish.goal === "let" && yieldFor(home, wish.status) === null)) return [];
    if (from === null) {
      const share = shareWithin(side.points, wish.budget);
      return [{ place, home, side, share, within: Math.round(share * side.count), range: null, includes: [] }];
    }
    const packed = prices?.[place.slug]?.[home.id]?.[wish.status === "offPlan" ? 1 : 0];
    if (!packed) return [];
    const each = unpackPrices(packed), within = salesBetween(each, from, wish.budget);
    return [{ place, home, side, share: within / side.count, within, range: figuresBetween(each, from, wish.budget), includes: [] }];
  });
}

/**
 * Leaves out a larger place when smaller ones on the list hold at least half of its deals for this home:
 * it would mostly repeat them. Otherwise both stay, and the larger one names the smaller ones it includes.
 * This comes before sorting, so an order never changes which places are listed.
 */
function withoutRepeats(matches: Match[], minimum: boolean): Match[] {
  const bySlug = new Map(matches.map((match) => [match.place.slug, match]));
  const insideOf = ({ place }: Match) => place.inside.flatMap((slug) => bySlug.get(slug) ?? []);
  const kept = matches.filter((match) => {
    const inner = insideOf(match);
    // One inside another is already counted with it.
    const outermost = inner.filter((item) => !inner.some((other) => other !== item && other.place.inside.includes(item.place.slug)));
    // With a minimum price, only the sales in the range count. The part of a smaller place that is in here is taken as even across its prices.
    const size = (item: Match) => (minimum ? item.within : item.side.count);
    const held = outermost.reduce((sum, item) => sum + (match.side.inside ? size(item) * (match.side.inside[item.place.slug] ?? 0) / item.side.count : size(item)), 0);
    return held * 2 < size(match);
  });
  const listed = new Set(kept.map(({ place }) => place.slug));
  return kept.map((match) => ({ ...match, includes: insideOf(match).filter(({ place }) => listed.has(place.slug)).map(({ place }) => place) }));
}

/** The figure an order follows. Null when an area doesn't have it, and then it comes last. */
const VALUE: Record<Order, (match: Match, wish: Wish) => number | null> = {
  choice: (match) => match.within,
  yield: (match, wish) => yieldFor(match.home, wish.status),
  income: (match) => match.home.rent?.median ?? null,
  price: (match) => -(match.range?.median ?? match.side.median),
  space: (match) => match.side.size,
};
const sorted = (matches: Match[], wish: Wish): Match[] => {
  const value = (match: Match) => VALUE[wish.order](match, wish) ?? -Infinity;
  // Equal ones: more deals within the budget, then the address, which is the same in both languages.
  const compare = (a: number, b: number) => (a === b ? 0 : b - a);
  return [...matches].sort((a, b) => compare(value(a), value(b)) || b.within - a.within || (a.place.slug < b.place.slug ? -1 : 1));
};

export const hasMinimum = (wish: Wish) => wish.goal !== "rent" && (wish.from ?? null) !== null;

/**
 * Areas for a home and a budget, in the order asked for. With only a most to pay, the usual price has to fit it.
 * With a least as well, at least 10 sales have to be in the range, whatever the area's usual price is.
 */
export const findMatches = (places: FindPlace[], wish: Wish, prices: FindPrices | null = null): Match[] =>
  sorted(withoutRepeats(candidates(places, wish, prices).filter((match) => (hasMinimum(wish) ? match.range !== null : match.side.median <= wish.budget)), hasMinimum(wish)), wish);

/** Areas with some sales in the price range, but too few for figures. Those with the most come first. */
export const findFew = (places: FindPlace[], wish: Wish, prices: FindPrices | null): Match[] =>
  hasMinimum(wish) ? sorted(withoutRepeats(candidates(places, wish, prices).filter((match) => match.within > 0 && match.range === null), true), { ...wish, order: "choice" }) : [];

const middle = (values: number[]): number | null => (values.length ? [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)]! : null);

/** The middle of all areas' yields for a home, to judge one against. */
export const usualYield = (places: FindPlace[], home: string, status: Status = "ready"): number | null =>
  middle(places.flatMap((place) => { const found = place.homes.find((item) => item.id === home); return (found && yieldFor(found, status)) ?? []; }));

/** A budget to start with: about the middle of all areas, rounded up. */
export function usualBudget(places: FindPlace[], wish: Pick<Wish, "goal" | "home" | "status">): number {
  const value = middle(places.flatMap((place) => { const home = place.homes.find((item) => item.id === wish.home); return (home && sideFor(home, wish)?.median) ?? []; }));
  const step = wish.goal === "rent" ? 5_000 : 100_000;
  return value === null ? (wish.goal === "rent" ? 100_000 : 1_500_000) : Math.ceil(value / step) * step;
}

/** Where to start the most to pay when only a least was given: the usual budget, or half as much again as the least. */
export const startingMost = (usual: number, from: number | null): number => (from === null || from < usual ? usual : Math.ceil((from * 1.5) / 100_000) * 100_000);

/** The lowest budget that fits any area, for when none does. */
export function lowestBudget(places: FindPlace[], wish: Wish): number | null {
  const [first] = findMatches(places, { ...wish, from: null, budget: Infinity, order: "price" });
  const step = wish.goal === "rent" ? 1_000 : 10_000;
  return first ? Math.ceil(first.side.median / step) * step : null;
}

/** "1,200,000", "1.2m", "90k" or Arabic digits, in dirhams. Null when it isn't an amount. */
export function parseBudget(text: string): number | null {
  if (isUnclearNumber(text)) return null;
  const plain = decimalCommas(text).replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/٫/g, ".").replace(/[,٬،\s]|aed|درهم/gi, "").toLowerCase();
  const match = /^(\d+(?:\.\d+)?)(k|m|ألف|مليون)?$/.exec(plain);
  if (!match) return null;
  const amount = Math.round(Number(match[1]) * (match[2] === "k" || match[2] === "ألف" ? 1_000 : match[2] ? 1_000_000 : 1));
  return amount > 0 && amount <= 1_000_000_000 ? amount : null;
}
