// Sorts buildings for a home and a budget, as findArea.ts sorts areas: past sales only, no score.
// The figures are in a file of their own, loaded when someone asks for buildings.

import { PRICE_STEP, salesBetween, unpackFits, type FitArea, type FitBuilding, type FitHome, type FitSide, type PackedFits } from "../../server/buildingFitRows";
import type { Order, Wish } from "./findArea";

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

export interface BuildingMatch { building: FitBuilding; home: FitHome; side: FitSide; /** Sales up to the counted budget. */ within: number }

/** Sales are counted in steps of AED 10,000, so AED 1,205,000 counts those up to AED 1.2M. */
export const countedBudget = (budget: number): number => Math.floor(budget / PRICE_STEP) * PRICE_STEP;

const inArea = (building: FitBuilding, area: string) => !area || building.areas.some(({ slug }) => slug === area);
const homeIn = (building: FitBuilding, { goal, home, status }: Pick<Wish, "goal" | "home" | "status">) => {
  const found = building.homes.find(({ id }) => id === home);
  const side = found?.[status];
  return found && side && (goal !== "let" || found.yield !== null) ? { found, side } : null;
};

/** Buildings whose usual price for this home is within the budget. `area` is a page's address, or "" for all of Dubai. */
export function findBuildings(buildings: FitBuilding[], wish: Wish, area: string): BuildingMatch[] {
  const value: Record<Order, (match: BuildingMatch) => number> = { choice: (match) => match.within, yield: (match) => match.home.yield ?? 0, price: (match) => -match.side.median, space: (match) => match.side.size };
  return buildings.flatMap((building): BuildingMatch[] => {
    const having = inArea(building, area) ? homeIn(building, wish) : null;
    return having && having.side.median <= wish.budget ? [{ building, home: having.found, side: having.side, within: salesBetween(having.side.steps, null, countedBudget(wish.budget)) }] : [];
  }).sort((a, b) => value[wish.order](b) - value[wish.order](a) || b.within - a.within || a.building.name.localeCompare(b.building.name));
}

/** The lowest usual price for this home in the area, rounded up. Null when no building there has enough sales of it. */
export function lowestInBuildings(buildings: FitBuilding[], wish: Wish, area: string): number | null {
  const [first] = findBuildings(buildings, { ...wish, budget: Number.MAX_SAFE_INTEGER, order: "price" }, area);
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
