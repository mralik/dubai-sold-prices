// Sales registered at a small fraction of the normal price.
//
// Around 1 sale in 1,200 has a price far below every similar home in its
// building. The data doesn't say why. These sales are left out of every figure
// and listed separately, so nothing is hidden. They're found once, when the data
// is built (data/history.ts), and the app only looks up their ids.

import { existsSync, readFileSync } from "node:fs";
import { percentile } from "./aggregate";
import { DATA_MODE } from "./dataMode";
import type { SaleRecord } from "./sampleData";

/** Below 30% of the building's median price per sq ft... */
export const MAX_PSF_SHARE = 0.3;
/** ...from at least this many sales of the same type and registration... */
export const MIN_BUILDING_SALES = 10;
/** ...and below half the median price of homes with the same bedrooms. Large homes often cost less per sq ft. */
export const MAX_PRICE_SHARE = 0.5;
/** The second check needs this many sales with the same bedrooms. Without them only the first applies. */
export const MIN_ROOMS_SALES = 5;

type RuleSale = Pick<SaleRecord, "transaction_id" | "instance_date" | "area_name_en" | "project_name" | "property_type" | "rooms" | "registration" | "price_aed" | "price_per_sqft"> & { building_name: string };

const median = (values: number[]) => percentile(values.sort((a, b) => a - b), 0.5)!;

function groupBy<T>(items: T[], key: (item: T) => string | null): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k === null) continue;
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return [...groups.values()];
}

/** The unusual sales within one period. */
function findInPeriod(sales: RuleSale[]): string[] {
  const buildings = groupBy(sales, (sale) => {
    const name = (sale.building_name.trim() || sale.project_name.trim()).toLowerCase();
    return !name || name.startsWith("unspecified") ? null : [sale.area_name_en, name, sale.property_type, sale.registration].join("|");
  });
  return buildings.filter((building) => building.length >= MIN_BUILDING_SALES).flatMap((building) => {
    const limit = MAX_PSF_SHARE * median(building.map((sale) => sale.price_per_sqft));
    const low = building.filter((sale) => sale.price_per_sqft < limit);
    return low.filter((sale) => {
      const sameRooms = building.filter((other) => other.rooms === sale.rooms);
      return sameRooms.length < MIN_ROOMS_SALES || sale.price_aed < MAX_PRICE_SHARE * median(sameRooms.map((other) => other.price_aed));
    }).map((sale) => sale.transaction_id);
  });
}

/** Prices change over time. A sale in the 12-month window is compared with that window, and an older one with its calendar year. */
export function findUnusualSales(sales: RuleSale[], recentFrom: string): Set<string> {
  const years = groupBy(sales, (sale) => sale.instance_date.slice(0, 4));
  const isRecent = (sale: RuleSale) => sale.instance_date >= `${recentFrom}-01`;
  const recentIds = new Set(sales.filter(isRecent).map((sale) => sale.transaction_id));
  const older = years.flatMap(findInPeriod).filter((id) => !recentIds.has(id));
  return new Set([...older, ...findInPeriod(sales.filter(isRecent))]);
}

function loadIds(): string[] {
  const injected = (globalThis as { __UNUSUAL_SALES__?: string[] }).__UNUSUAL_SALES__;
  if (injected) return injected;
  if (DATA_MODE !== "dld") return []; // The sample prices are all ordinary.
  const file = new URL("../data/processed/unusual.json", import.meta.url);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as string[] : [];
}

const UNUSUAL_IDS = new Set(loadIds());

export const isUnusual = (transactionId: string): boolean => UNUSUAL_IDS.has(transactionId);

export function unusualNote(count: number): string {
  return count === 1
    ? "1 sale at an unusually low price isn't counted. It's listed separately."
    : `${count.toLocaleString("en-US")} sales at unusually low prices aren't counted. They're listed separately.`;
}
