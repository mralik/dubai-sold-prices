// Office and shop sales that are listed but not counted (the rules are in server/commercial.ts).
//
// Like the homes' rule (server/unusual.ts), a sale in the 12-month window is compared with that
// window, and an older one with its calendar year, because prices change over time.

import { COMMERCIAL_RULES as RULES, type CommercialSale, type LeftOutReason } from "./commercial";
import { percentile } from "./percentile";

type RuleSale = Omit<CommercialSale, "leftOut">;

const median = (values: number[]) => percentile(values.sort((a, b) => a - b), 0.5)!;

function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const list = groups.get(key(item));
    if (list) list.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups.values()];
}

const inBuilding = (sale: RuleSale) => [sale.area_name_en, (sale.building_name || sale.project_name).toLowerCase(), sale.registration].join("|");

function findInPeriod(sales: RuleSale[]): Map<string, LeftOutReason> {
  const found = new Map<string, LeftOutReason>();
  // The first reason stays.
  const add = (list: RuleSale[], reason: LeftOutReason) => { for (const sale of list) if (!found.has(sale.transaction_id)) found.set(sale.transaction_id, reason); };
  add(sales.filter((sale) => sale.size_sqft < RULES.minSqft), "part");
  add(sales.filter((sale) => sale.price_per_sqft < RULES.minPsf), "nominal");
  for (const same of groupBy(sales, (sale) => `${sale.kind}|${inBuilding(sale)}`)) {
    if (same.length < RULES.lowSales) continue;
    const limit = RULES.lowShare * median(same.map((sale) => sale.price_per_sqft));
    add(same.filter((sale) => sale.price_per_sqft < limit), "low");
  }
  // Offices and shops together: one owner's block can have both.
  for (const building of groupBy(sales, inBuilding)) {
    for (const block of groupBy(building, (sale) => String(Math.round(sale.price_per_sqft)))) {
      const others = building.filter((sale) => !block.includes(sale));
      if (block.length < RULES.blockSales || others.length < RULES.blockOthers) continue;
      if (median(block.map((sale) => sale.price_per_sqft)) < RULES.blockShare * median(others.map((sale) => sale.price_per_sqft))) add(block, "block");
    }
  }
  return found;
}

/** `recentFrom` is the first month of the 12-month window. */
export function findLeftOut(sales: RuleSale[], recentFrom: string): Map<string, LeftOutReason> {
  const isRecent = (sale: RuleSale) => sale.instance_date >= `${recentFrom}-01`;
  const recentIds = new Set(sales.filter(isRecent).map((sale) => sale.transaction_id));
  const result = findInPeriod(sales.filter(isRecent));
  for (const year of groupBy(sales, (sale) => sale.instance_date.slice(0, 4))) for (const [id, reason] of findInPeriod(year)) if (!recentIds.has(id)) result.set(id, reason);
  return result;
}
