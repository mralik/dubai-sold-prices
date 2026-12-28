// How many ready homes were bought with a mortgage in the last 12 months, by price and by area.
// data/market.ts finds the mortgages. A share is only shown from at least 100 ready sales: with
// fewer, chance alone could move it by more than 10 points.

import { existsSync, readFileSync } from "node:fs";
import { COMMUNITY_DEFINITIONS } from "./communities";
import { DATA_MODE } from "./dataMode";
import { placeKey } from "./history";
import type { SaleRecord } from "./sampleData";
import { MIN_READY_SALES, PRICE_BANDS } from "./thresholds";

export interface MortgageCount { /** Ready homes sold. */ ready: number; /** Those with a matching mortgage. */ mortgaged: number }
/** Each list has one count for each of PRICE_BANDS. */
export interface MortgageBands { apartments: MortgageCount[]; villas: MortgageCount[] }
/** Null with too few ready sales. */
export interface PlaceMortgages { apartments: MortgageCount | null; villas: MortgageCount | null }
export interface AreaMortgages { dubai: { apartments: MortgageCount; villas: MortgageCount }; /** "area:Marsa Dubai" -> its counts. */ places: Record<string, PlaceMortgages> }

export type ReadySale = Pick<SaleRecord, "area_name_en" | "master_project" | "project_name" | "property_type" | "price_aed"> & { mortgaged: boolean };

const kindOf = (sale: ReadySale) => (sale.property_type === "apartment" ? "apartments" : "villas");
const empty = (): MortgageCount => ({ ready: 0, mortgaged: 0 });
const add = (count: MortgageCount, sale: ReadySale) => { count.ready++; if (sale.mortgaged) count.mortgaged++; };

export function countBands(sales: ReadySale[]): MortgageBands {
  const bands: MortgageBands = { apartments: PRICE_BANDS.map(empty), villas: PRICE_BANDS.map(empty) };
  for (const sale of sales) add(bands[kindOf(sale)][PRICE_BANDS.findLastIndex((from) => sale.price_aed >= from)]!, sale);
  return bands;
}

export function countAreas(sales: ReadySale[]): AreaMortgages {
  const dubai = { apartments: empty(), villas: empty() };
  const places = new Map<string, typeof dubai>();
  for (const sale of sales) {
    const kind = kindOf(sale);
    add(dubai[kind], sale);
    const communities = COMMUNITY_DEFINITIONS.filter((community) => community.values.includes(sale.master_project ?? "") || (community.projects ?? []).includes(sale.project_name));
    for (const place of [placeKey({ kind: "area", name: sale.area_name_en }), ...communities.map(({ name }) => placeKey({ kind: "community", name }))]) {
      if (!places.has(place)) places.set(place, { apartments: empty(), villas: empty() });
      add(places.get(place)![kind], sale);
    }
  }
  const enough = (count: MortgageCount) => (count.ready >= MIN_READY_SALES ? count : null);
  return { dubai, places: Object.fromEntries([...places].sort(([a], [b]) => (a < b ? -1 : 1)).map(([place, { apartments, villas }]) => [place, { apartments: enough(apartments), villas: enough(villas) }] as const).filter(([, own]) => own.apartments || own.villas)) };
}

/** Null until data/market.ts has run, and with the sample data, which has no mortgages. */
export function loadAreaMortgages(): AreaMortgages | null {
  const file = new URL("../data/processed/areaMortgages.json", import.meta.url);
  return DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as AreaMortgages : null;
}

export interface MortgageFigures { own: PlaceMortgages; dubai: AreaMortgages["dubai"] }

/** What an area page shows. Null when neither its apartments nor its villas sold enough. */
export function mortgagesIn(place: string, all = loadAreaMortgages()): MortgageFigures | null {
  const own = all?.places[place];
  return all && own ? { own, dubai: all.dubai } : null;
}
