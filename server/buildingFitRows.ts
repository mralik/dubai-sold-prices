// Which buildings fit a budget: the prepared figures, and how sales are counted against
// a price. The browser reads this too, so nothing here may use the database.

/** Prices are counted in steps of AED 10,000. */
export const PRICE_STEP = 10_000;
/** Twice the price in steps, or the odd number below it for a price between two steps. */
export const stepOf = (price: number): number => (price % PRICE_STEP === 0 ? (price / PRICE_STEP) * 2 : Math.ceil(price / PRICE_STEP) * 2 - 1);

/** [step, sales, step, sales...] from the lowest price to the highest. */
export function countSteps(prices: number[]): number[] {
  const counts = new Map<number, number>();
  for (const price of prices) counts.set(stepOf(price), (counts.get(stepOf(price)) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a - b).flat();
}

/** Sales from one price to another, both included. Exact when both are whole steps. */
export function salesBetween(steps: number[], from: number | null, to: number | null): number {
  const [low, high] = [from === null ? 0 : stepOf(from), to === null ? Infinity : stepOf(Math.floor(to / PRICE_STEP) * PRICE_STEP)];
  let found = 0;
  for (let i = 0; i < steps.length; i += 2) if (steps[i]! >= low && steps[i]! <= high) found += steps[i + 1]!;
  return found;
}

export interface FitSide { count: number; median: number; /** Median size in sq ft. */ size: number; steps: number[] }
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
}

type SideRow = [count: number, median: number, size: number, ...steps: number[]] | 0;
type Row = [slug: string, name: string, arabicName: string | 0, ask: string | 0, sales: number, areas: number[], service: [rate: number, year: number, type: string] | 0, homes: [home: number, ready: SideRow, offPlan: SideRow, yearly: number | 0][]];
export interface PackedFits { areas: FitArea[]; homes: string[]; rows: Row[] }

export function packFits(buildings: FitBuilding[]): PackedFits {
  const areas: FitArea[] = [];
  const homes: string[] = [];
  const areaAt = (area: FitArea) => { const at = areas.findIndex((item) => item.place === area.place); return at >= 0 ? at : areas.push(area) - 1; };
  const homeAt = (id: string) => (homes.includes(id) ? homes.indexOf(id) : homes.push(id) - 1);
  const side = (item: FitSide | null): SideRow => (item ? [item.count, item.median, item.size, ...item.steps] : 0);
  const rows = buildings.map((item): Row => [item.slug, item.name, item.arabicName === item.name ? 0 : item.arabicName, item.ask === item.name ? 0 : item.ask, item.sales, item.areas.map(areaAt),
    item.service ? [item.service.rate, item.service.year, item.service.type] : 0, item.homes.map((home) => [homeAt(home.id), side(home.ready), side(home.offPlan), home.yield ?? 0])]);
  return { areas, homes, rows };
}

export function unpackFits({ areas, homes, rows }: PackedFits): FitBuilding[] {
  const side = (row: SideRow): FitSide | null => { if (!row) return null; const [count, median, size, ...steps] = row; return { count, median, size, steps }; };
  return rows.map(([slug, name, arabicName, ask, sales, at, service, own]) => ({
    slug, name, arabicName: arabicName || name, ask: ask || name, sales, areas: at.map((i) => areas[i]!),
    service: service ? { rate: service[0], year: service[1], type: service[2] } : null,
    homes: own.map(([home, ready, offPlan, yearly]) => ({ id: homes[home]!, ready: side(ready), offPlan: side(offPlan), yield: yearly || null })),
  }));
}
