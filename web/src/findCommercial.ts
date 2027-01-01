// Finding areas for an office or a shop. The sales, the filters and the medians are those of the list of sales
// (sales.ts): this only groups them for a budget, puts them in order, and reads and writes the address.

import { KIND_SLUGS, kindOf, type CommercialKind } from "../../server/commercial";
import { percentile } from "../../server/percentile";
import type { SalesFile, SalesPlace } from "../../server/saleRows";
import { parseBudget } from "./findArea";
import { inOrder, matchSales, NO_CHOICE, salesByArea, type SalesChoice, type SalesSummary } from "./sales";

export type Finding = "home" | CommercialKind;
export const ORDERS = ["choice", "price", "sqft", "space"] as const;
export type CommercialOrder = (typeof ORDERS)[number];
/** Without an amount, every price or size counts. */
export interface CommercialWish { kind: CommercialKind; order: CommercialOrder; choice: SalesChoice }

const paramsOf = (hash: string) => new URLSearchParams(hash.replace(/^#/, ""));
/** Homes, unless the address names offices or shops. Links from before they were here have no kind. */
export const readFinding = (hash: string): Finding => kindOf(paramsOf(hash).get("kind") ?? "") ?? "home";

/** #kind=offices&min=500000&budget=2000000&size-from=1000&status=ready&sort=price. Anything unknown is ignored. */
export function readCommercialWish(hash: string): CommercialWish {
  const params = paramsOf(hash);
  const size = (key: string) => { const text = params.get(key) ?? ""; return /^\d{1,7}(?:\.\d{1,2})?$/.test(text) && Number(text) > 0 ? Number(text) : null; };
  return {
    kind: kindOf(params.get("kind") ?? "") ?? "office", order: ORDERS.find((item) => item === params.get("sort")) ?? "choice",
    choice: inOrder({
      ...NO_CHOICE, status: (["off-plan", "any"] as const).find((item) => item === params.get("status")) ?? "ready",
      priceFrom: parseBudget(params.get("min") ?? ""), priceTo: parseBudget(params.get("budget") ?? ""), sizeFrom: size("size-from"), sizeTo: size("size-to"),
    }),
  };
}

export function commercialFindHash({ kind, order, choice }: CommercialWish): string {
  const { priceFrom, priceTo, sizeFrom, sizeTo, status } = inOrder(choice);
  const parts: [string, string | number | null][] = [["kind", KIND_SLUGS[kind]], ["min", priceFrom], ["budget", priceTo], ["size-from", sizeFrom], ["size-to", sizeTo], ["status", status], ["sort", order === "choice" ? null : order]];
  return `#${new URLSearchParams(parts.flatMap(([key, value]) => (value === null ? [] : [[key, String(value)]])))}`;
}

/**
 * Where the switch leads. Prices to buy and ready or off-plan go along, and so do sizes between offices and shops.
 * A yearly rent never becomes a price. The rest is as it was when the visitor last looked at that kind.
 */
export function findingHash(to: Finding, now: { at: Finding; query: string; /** The visitor gave the budget, so it isn't only the usual one. */ ownBudget: boolean }, last: Partial<Record<Finding, string>>): string {
  if (to === now.at) return now.query;
  const from = paramsOf(now.query), before = paramsOf(last[to] ?? "");
  const renting = (now.at === "home" ? from : before).get("goal") === "rent";
  if (to !== "home") {
    const next = now.at === "home" ? before : from;
    if (now.at === "home" && !renting) {
      for (const key of ["min", ...(now.ownBudget ? ["budget"] : [])]) { const value = from.get(key); if (value) next.set(key, value); else next.delete(key); }
      next.set("status", from.get("prices") === "off-plan" ? "off-plan" : "ready");
    }
    return commercialFindHash({ ...readCommercialWish(next.toString()), kind: to });
  }
  if (!before.has("goal")) before.set("goal", "live");
  if (!renting) {
    for (const key of ["min", "budget"]) { const value = from.get(key); if (value) before.set(key, value); else before.delete(key); }
    // Homes are ready or off-plan, never both at once.
    if (from.get("status") === "off-plan") before.set("prices", "off-plan");
    else if (from.get("status") === "ready") before.delete("prices");
  }
  return `#${before}`;
}

export interface CommercialArea { /** Null when no place to choose has these sales. */ place: SalesPlace | null; name: SalesFile["areas"][number]; /** Matching sales. */ count: number; /** All its sales that are ready, or off-plan. */ total: number; figures: SalesSummary; /** The middle half of the matching prices. Null with too few sales. */ half: [number, number] | null }
export interface CommercialGroup { offPlan: boolean; /** Each sale once. */ sales: number; /** With enough sales for a median, in the order asked for. */ areas: CommercialArea[]; /** With too few, most sales first. */ few: CommercialArea[]; /** Some sales count in two areas. */ overlap: boolean }

const VALUE: Record<CommercialOrder, (area: CommercialArea) => number> = {
  choice: ({ count }) => count, price: ({ figures }) => -figures.price!, sqft: ({ figures }) => -figures.perSqft!, space: ({ figures }) => figures.size!,
};

/** The areas of the matching sales. Ready and off-plan are two lists, each in its own order, as one order of both would compare different things. */
export function findCommercial(file: SalesFile, places: SalesPlace[], { choice, order }: CommercialWish): CommercialGroup[] {
  return (choice.status === "any" ? ["ready", "off-plan"] as const : [choice.status]).map((status): CommercialGroup => {
    const { sales } = matchSales(file, { ...choice, status, area: null, building: null });
    const every = salesByArea(file, matchSales(file, { ...NO_CHOICE, status }).sales, places);
    const key = ({ place, name }: Pick<CommercialArea, "place" | "name">) => place?.id ?? `|${name.name}`;
    const totals = new Map(every.map((area) => [key(area), area.count]));
    const found = salesByArea(file, sales, places).map(({ place, name, count, sides, sales: own }): CommercialArea => {
      const figures = sides[0]!;
      const prices = figures.price === null ? null : own.map((sale) => sale[8]).sort((a, b) => a - b);
      return { place, name, count, total: totals.get(key({ place, name }))!, figures, half: prices && [Math.round(percentile(prices, 0.25)!), Math.round(percentile(prices, 0.75)!)] };
    });
    const areas = found.filter((area) => area.figures.price !== null);
    // Equal ones: more matching sales, then the address, which is the same in both languages.
    areas.sort((a, b) => VALUE[order](b) - VALUE[order](a) || b.count - a.count || (key(a) < key(b) ? -1 : 1));
    return { offPlan: status === "off-plan", sales: sales.length, areas, few: found.filter((area) => area.figures.price === null), overlap: found.reduce((sum, area) => sum + area.count, 0) > sales.length };
  });
}
