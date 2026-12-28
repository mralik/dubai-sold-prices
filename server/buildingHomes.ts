// How many homes a building or project has, by bedrooms, from the Land Department's registers
// of units and buildings. data/buildingHomes.ts counts them. When in doubt, a building gets none.

import { existsSync, readFileSync } from "node:fs";
import { DATA_MODE } from "./dataMode";
import { MIN_HOMES, totalHomes, type HomeCounts } from "./homeCounts";
import type { OfficialProject } from "./officialProjects";
import { addMonths } from "./plan";

/** `asOf` is the day the units were exported, and `villasAsOf` the buildings, which list the villas. */
export interface BuildingHomes { asOf: string; villasAsOf: string; buildings: Record<string, HomeCounts> }

/** The project register counts homes, shops and offices together. Further apart than this, one of the two is wrong or unfinished. */
export const MAX_REGISTER_GAP = 0.1;
/** A page must cover its whole project, or it would get the homes of its neighbours too. */
export const WHOLE_PROJECT = 0.95;
/** Many first sales are registered around handover, so a new building looks far busier than it is. */
export const SETTLED_MONTHS = 24;
/** Above this, it's an owner selling a whole building bit by bit rather than people moving. */
export const MAX_PER_100 = 20;

/** Ready sales in the last 12 months per 100 homes, to one decimal. None where there are villas, whose resales are often recorded as sales of land. `to` is the last month of sales. */
export function salesPer100(counts: HomeCounts, project: OfficialProject | null, readySales: number, to: string): number | null {
  const homes = totalHomes(counts);
  if (project?.state !== "finished" || project.finished === null || project.finished > addMonths(to, -SETTLED_MONTHS) || homes < MIN_HOMES || counts.villas.some((count) => count > 0)) return null;
  const rate = (readySales / homes) * 100;
  return rate > MAX_PER_100 ? null : Math.round(rate * 10) / 10;
}

let loaded: BuildingHomes | null | undefined;
/** Null without the registers, and with the sample data. */
export function loadBuildingHomes(): BuildingHomes | null {
  if (loaded !== undefined) return loaded;
  const file = new URL("../data/processed/buildingHomes.json", import.meta.url);
  return loaded = DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as BuildingHomes | null : null;
}
