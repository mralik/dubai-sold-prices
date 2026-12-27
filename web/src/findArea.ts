// Sorts areas for a goal, a home and a budget. It works on past sales and rents only:
// no score, and nothing about future prices. Every order is one figure the visitor can see.

import { decimalCommas, isUnclearNumber } from "../../server/decimals";
import type { FindHome, FindPlace, FindSide } from "../../server/findArea";

/** Buy to live in, buy to rent out, or rent. */
export type Goal = "live" | "let" | "rent";
export type Order = "choice" | "yield" | "price" | "space";
export type Status = "ready" | "offPlan";

export interface Wish { goal: Goal; home: string; budget: number; order: Order; /** For buying. A home to rent is always ready. */ status: Status }

/** The orders each goal offers, the usual one first. */
export const ORDERS: Record<Goal, Order[]> = { live: ["choice", "price", "space"], let: ["yield", "price", "choice"], rent: ["choice", "price", "space"] };
/** A villa's recorded size can be its plot, so villas aren't sorted by it. */
export const ordersFor = (goal: Goal, home: string): Order[] => ORDERS[goal].filter((order) => order !== "space" || home.startsWith("apartment"));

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

export interface Match { place: FindPlace; home: FindHome; side: FindSide; share: number; /** Deals within the budget, about. */ within: number }

/** Areas where the typical home fits the budget, in the order asked for. Of two places that share sales, only the first is kept. */
export function findMatches(places: FindPlace[], wish: Wish): Match[] {
  const all = places.flatMap((place): Match[] => {
    const home = place.homes.find((item) => item.id === wish.home);
    const side = home && sideFor(home, wish);
    if (!side || side.median > wish.budget || (wish.goal === "let" && yieldFor(home, wish.status) === null)) return [];
    const share = shareWithin(side.points, wish.budget);
    return [{ place, home, side, share, within: Math.round(share * side.count) }];
  });
  const value: Record<Order, (match: Match) => number> = { choice: (match) => match.within, yield: (match) => yieldFor(match.home, wish.status) ?? 0, price: (match) => -match.side.median, space: (match) => match.side.size };
  const sorted = all.sort((a, b) => value[wish.order](b) - value[wish.order](a) || b.within - a.within
    // The same sales under two names: the smaller place is the one people know.
    || a.place.sales - b.place.sales || a.place.name.localeCompare(b.place.name));
  const kept = new Set<string>();
  return sorted.filter(({ place }) => !place.overlaps.some((slug) => kept.has(slug)) && kept.add(place.slug));
}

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

/** The lowest budget that fits any area, for when none does. */
export function lowestBudget(places: FindPlace[], wish: Wish): number | null {
  const [first] = findMatches(places, { ...wish, budget: Infinity, order: "price" });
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
