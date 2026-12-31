// Which buildings fit a budget: the prepared figures, the rule and the order. The browser reads this too, so nothing here may use the database.

import { percentile } from "./percentile";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

/** Every villa together. In some areas the records give no bedrooms for most of them, so they're in no other group. */
export const ANY_VILLA = "villa-any";
export const ANY_VILLA_NAME = "villas, any bedrooms";

/** The table of areas (budget.ts) counts prices in steps of AED 10,000. */
export const PRICE_STEP = 10_000;
/** Twice the price in steps, or the odd number below it for a price between two steps. */
export const stepOf = (price: number): number => (price % PRICE_STEP === 0 ? (price / PRICE_STEP) * 2 : Math.ceil(price / PRICE_STEP) * 2 - 1);

/** [price, sales, price, sales...] from the lowest price to the highest. Exact, so no budget is rounded. */
export function countPrices(prices: number[]): number[] {
  const counts = new Map<number, number>();
  for (const price of prices) counts.set(price, (counts.get(price) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a - b).flat();
}

/** Sales from one price to another, both included. */
export function salesBetween(prices: number[], from: number | null, to: number | null): number {
  let found = 0;
  for (let i = 0; i < prices.length; i += 2) if (prices[i]! >= (from ?? 0) && prices[i]! <= (to ?? Infinity)) found += prices[i + 1]!;
  return found;
}

export interface RangeFigures { count: number; median: number; /** The middle half of the sales. */ low: number; high: number }
/** The figures of the sales from one price to another, both included. Null with too few of them. */
export function figuresBetween(prices: number[], from: number, to: number): RangeFigures | null {
  const values: number[] = [];
  for (let i = 0; i < prices.length; i += 2) if (prices[i]! >= from && prices[i]! <= to) for (let n = 0; n < prices[i + 1]!; n++) values.push(prices[i]!);
  if (values.length < LOW_SAMPLE_THRESHOLD) return null;
  const at = (part: number) => Math.round(percentile(values, part)!);
  return { count: values.length, median: at(0.5), low: at(0.25), high: at(0.75) };
}

/** To keep the file small: each price as the step up from the one before, then its sales as a negative number if there's more than one. */
export function packPrices(prices: number[]): number[] {
  return prices.flatMap((price, i) => (i % 2 ? [] : [price - (prices[i - 2] ?? 0), ...(prices[i + 1]! > 1 ? [-prices[i + 1]!] : [])]));
}
export function unpackPrices(packed: number[]): number[] {
  const prices: number[] = [];
  for (const value of packed) {
    if (value < 0) prices[prices.length - 1] = -value;
    else prices.push((prices.at(-2) ?? 0) + value, 1);
  }
  return prices;
}

export interface FitSide { count: number; median: number; /** Median size in sq ft. */ size: number; /** See countPrices. */ prices: number[] }
/** `id` is "apartment-1". The yield is for ready homes. */
export interface FitHome { id: string; ready: FitSide | null; offPlan: FitSide | null; yield: number | null }
export interface FitArea { /** "area:Marsa Dubai" or "community:Sobha Central". */ place: string; slug: string; name: string; arabicName: string }
export interface FitBuilding {
  slug: string; name: string; arabicName: string;
  /** The name a question can use. */
  ask: string;
  sales: number;
  /** The official area first, then any community it's in. */
  areas: FitArea[];
  /** The approved service charge per sq ft a year, and the kind of home it covers. */
  service: { rate: number; year: number; type: string } | null;
  homes: FitHome[];
  /** The home its own page shows it with, when it's one of these. */
  main: string | null;
}

type SideRow = [count: number, median: number, size: number, ...prices: number[]] | 0;
type Row = [slug: string, name: string, arabicName: string | 0, ask: string | 0, sales: number, areas: number[], service: [rate: number, year: number, type: string] | 0, homes: [home: number, ready: SideRow, offPlan: SideRow, yearly: number | 0][], main: number];
export interface PackedFits { areas: FitArea[]; homes: string[]; rows: Row[] }

export function packFits(buildings: FitBuilding[]): PackedFits {
  const areas: FitArea[] = [];
  const homes: string[] = [];
  const areaAt = (area: FitArea) => { const at = areas.findIndex((item) => item.place === area.place); return at >= 0 ? at : areas.push(area) - 1; };
  const homeAt = (id: string) => (homes.includes(id) ? homes.indexOf(id) : homes.push(id) - 1);
  const side = (item: FitSide | null): SideRow => (item ? [item.count, item.median, item.size, ...packPrices(item.prices)] : 0);
  const rows = buildings.map((item): Row => [item.slug, item.name, item.arabicName === item.name ? 0 : item.arabicName, item.ask === item.name ? 0 : item.ask, item.sales, item.areas.map(areaAt),
    item.service ? [item.service.rate, item.service.year, item.service.type] : 0, item.homes.map((home) => [homeAt(home.id), side(home.ready), side(home.offPlan), home.yield ?? 0]), item.homes.findIndex((home) => home.id === item.main)]);
  return { areas, homes, rows };
}

export function unpackFits({ areas, homes, rows }: PackedFits): FitBuilding[] {
  const side = (row: SideRow): FitSide | null => { if (!row) return null; const [count, median, size, ...prices] = row; return { count, median, size, prices: unpackPrices(prices) }; };
  return rows.map(([slug, name, arabicName, ask, sales, at, service, own, main]) => ({
    slug, name, arabicName: arabicName || name, ask: ask || name, sales, areas: at.map((i) => areas[i]!),
    service: service ? { rate: service[0], year: service[1], type: service[2] } : null,
    homes: own.map(([home, ready, offPlan, yearly]) => ({ id: homes[home]!, ready: side(ready), offPlan: side(offPlan), yield: yearly || null })),
    main: own[main] ? homes[own[main][0]]! : null,
  }));
}

export type FitOrder = "choice" | "yield" | "price" | "space";
export interface FitWish {
  /** Such as "apartment-1". */
  home: string;
  status: "ready" | "offPlan";
  /** The least and the most to pay. With only a most, the building's usual price has to fit it. */
  from: number | null;
  to: number | null;
  order: FitOrder;
  needsYield?: boolean;
}
export interface FitMatch { building: FitBuilding; home: FitHome; side: FitSide; /** Sales within the prices. */ within: number; /** The figures of those sales. Null without a least to pay, or with too few. */ range: RangeFigures | null }

/** Every building with enough of these sales, whatever their price. */
function withHome(buildings: FitBuilding[], { home: id, status, from, to, needsYield }: FitWish): FitMatch[] {
  return buildings.flatMap((building): FitMatch[] => {
    const home = building.homes.find((item) => item.id === id);
    const side = home?.[status];
    return home && side && (!needsYield || home.yield !== null) ? [{ building, home, side, within: salesBetween(side.prices, from, to), range: from === null ? null : figuresBetween(side.prices, from, to ?? Infinity) }] : [];
  });
}

const FIRST: Record<FitOrder, (match: FitMatch) => number> = { choice: (match) => match.within, yield: (match) => match.home.yield ?? 0, price: (match) => -(match.range?.median ?? match.side.median), space: (match) => match.side.size };
/** Equal ones: more sales within the prices, then a larger share of the building's sales, then the name. */
const inOrder = (order: FitOrder) => (a: FitMatch, b: FitMatch): number =>
  FIRST[order](b) - FIRST[order](a) || b.within - a.within || b.within / b.side.count - a.within / a.side.count || (a.building.name < b.building.name ? -1 : a.building.name > b.building.name ? 1 : 0);

/** The one rule and order for the search and for the page that finds buildings. */
export const matchBuildings = (buildings: FitBuilding[], wish: FitWish): FitMatch[] =>
  withHome(buildings, wish).filter((match) => (wish.from === null ? match.side.median <= (wish.to ?? Infinity) : match.within > 0)).sort(inOrder(wish.order));

/** The buildings with the lowest usual prices, for when none matches. */
export const lowestPriced = (buildings: FitBuilding[], wish: FitWish): FitMatch[] => withHome(buildings, wish).sort(inOrder("price"));
