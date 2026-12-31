// Sorts buildings for a home and a budget, as findArea.ts sorts areas: past sales only, no score.
// The figures are in a file of their own, loaded when someone asks for buildings.

import { lowestPriced, matchBuildings, PRICE_STEP, unpackFits, type FitArea, type FitBuilding, type FitMatch, type FitWish, type PackedFits } from "../../server/buildingFitRows";
import type { Wish } from "./findArea";

let file: Promise<FitBuilding[]> | null = null;
export function loadBuildingFits(): Promise<FitBuilding[]> {
  file ??= fetch("/building-fits.json").then(async (response) => {
    if (!response.ok) throw new Error(`The buildings answered ${response.status}.`);
    return unpackFits(await response.json() as PackedFits);
  }).catch((err: unknown) => {
    file = null;
    throw err;
  });
  return file;
}

const inArea = (buildings: FitBuilding[], area: string) => (area ? buildings.filter(({ areas }) => areas.some(({ slug }) => slug === area)) : buildings);
const fitWish = ({ goal, home, status, budget, from, order }: Wish): FitWish => ({ home, status, from: from ?? null, to: budget, order: order === "income" ? "yield" : order, needsYield: goal === "let" });

/** Buildings whose usual price for this home is within the budget, or with a least to pay, those with enough sales in the range. `area` is a page's address, or "" for all of Dubai. */
export const findBuildings = (buildings: FitBuilding[], wish: Wish, area: string): FitMatch[] => matchBuildings(inArea(buildings, area), fitWish(wish)).filter((match) => (wish.from ?? null) === null || match.range !== null);

/** Buildings with some sales in the price range, but too few for figures. */
export const fewInBuildings = (buildings: FitBuilding[], wish: Wish, area: string): FitMatch[] =>
  ((wish.from ?? null) === null ? [] : matchBuildings(inArea(buildings, area), { ...fitWish(wish), order: "choice" }).filter((match) => match.range === null));

/** The lowest usual price for this home in the area, rounded up. Null when no building there has enough sales of it. */
export function lowestInBuildings(buildings: FitBuilding[], wish: Wish, area: string): number | null {
  const [first] = lowestPriced(inArea(buildings, area), fitWish({ ...wish, from: null }));
  return first ? Math.ceil(first.side.median / PRICE_STEP) * PRICE_STEP : null;
}

/** The areas with buildings to list, those with the most first. */
export function areasWithBuildings(buildings: FitBuilding[]): FitArea[] {
  const found = new Map<string, { area: FitArea; count: number }>();
  for (const { areas } of buildings) for (const area of areas) if (area.slug) {
    const known = found.get(area.slug);
    if (known) known.count++;
    else found.set(area.slug, { area, count: 1 });
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.area.name.localeCompare(b.area.name)).map(({ area }) => area);
}
