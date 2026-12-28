// How many homes an area has now, how many are being built, and how often its homes sell.
// data/areaHomes.ts counts them from the Land Department's lists of units and buildings.

import { existsSync, readFileSync } from "node:fs";
import { DATA_MODE } from "./dataMode";
import type { AreaHomesFigures, BedroomCounts } from "./homeCounts";

export interface AreaHomes {
  /** Homes in finished projects, and homes that aren't in a project. */
  now: BedroomCounts;
  /** Homes in unfinished projects with an off-plan sale in the last two years. */
  building: BedroomCounts;
  /** Unfinished projects behind `building`. */
  projects: number;
  /** Apartments in projects finished at least two years ago, and their ready sales in the last 12 months. */
  settled: number;
  sold: number;
  /** Yearly rent contracts started in the last 12 months. Null without rents. */
  rented: number | null;
}
/** `asOf` is the older of the two lists' dates. Places are "area:Marsa Dubai" or "community:JLT". */
export interface AllAreaHomes { asOf: string; dubai: { settled: number; sold: number }; places: Record<string, AreaHomes> }

/** Fewer homes than this don't describe an area. */
export const MIN_AREA_HOMES = 500;

const sum = (counts: BedroomCounts) => counts.reduce((total, count) => total + count, 0);
const rate = ({ settled, sold }: { settled: number; sold: number }) => Math.round((sold / settled) * 1000) / 10;

/** Null for small places, and where more homes were rented out in a year than the lists have, so many must be missing. */
export function areaHomes(place: string, all = loadAreaHomes()): AreaHomesFigures | null {
  const own = all?.places[place];
  if (!all || !own || sum(own.now) + sum(own.building) < MIN_AREA_HOMES || (own.rented ?? 0) > sum(own.now)) return null;
  return {
    asOf: all.asOf, now: own.now, building: own.building, projects: own.projects,
    per100: own.settled >= MIN_AREA_HOMES ? rate(own) : null, sold: own.sold, settled: own.settled, dubai: rate(all.dubai),
  };
}

let loaded: AllAreaHomes | null | undefined;
/** Null without the lists, and with the sample data. */
export function loadAreaHomes(): AllAreaHomes | null {
  if (loaded !== undefined) return loaded;
  const file = new URL("../data/processed/areaHomes.json", import.meta.url);
  return loaded = DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as AllAreaHomes | null : null;
}
