// How prices of ready homes have moved across Dubai since 2020, by quarter.
//
// A plain median moves when different homes sell, even if no price does. So homes with the same
// number of bedrooms in the same project are compared only with each other. One figure per quarter
// is fitted to all of them at once (a "fixed effects" index), so small errors don't add up along
// the way as they do when each quarter is linked to the one before.
//
// Ready homes only: developers set off-plan prices and raise them from one release to the next.
// It starts in 2020: with the few sales of earlier years, different methods give different answers.

import { percentile } from "./aggregate";
import { isBlankPlaceName } from "./projectLabel";
import type { SaleRecord } from "./sampleData";

export const TREND_FROM = "2020";
/** Months of sales a quarter needs before it's shown. */
export const MIN_QUARTER_MONTHS = 2;

export interface QuarterPrice {
  /** "2026-4" is October to December 2026. */
  quarter: string;
  /** Change in price per sq ft since the first quarter, in percent, to one decimal. */
  change: number;
  /** Sales compared. */
  sales: number;
}

export type TrendSale = Pick<SaleRecord, "instance_date" | "area_name_en" | "project_name" | "rooms" | "registration" | "price_per_sqft">;

export const quarterOf = (date: string): string => `${date.slice(0, 4)}-${Math.ceil(Number(date.slice(5, 7)) / 3)}`;

/** `sales` are of one type, without the unusually low prices, and end in the month `to`. */
export function buildPriceTrend(sales: TrendSale[], to: string): QuarterPrice[] {
  const newest = quarterOf(to);
  const tooNew = (Number(to.slice(5, 7)) - 1) % 3 + 1 < MIN_QUARTER_MONTHS;
  const homes = new Map<string, Map<string, number[]>>();
  for (const sale of sales) {
    if (sale.registration !== "ready" || sale.instance_date < TREND_FROM || isBlankPlaceName(sale.project_name)) continue;
    const quarter = quarterOf(sale.instance_date);
    if (tooNew && quarter === newest) continue;
    // A few project names are used in two areas, for different buildings.
    const key = `${sale.area_name_en}|${sale.project_name.trim().toLowerCase()}|${sale.rooms}`;
    let home = homes.get(key);
    if (!home) homes.set(key, (home = new Map()));
    const prices = home.get(quarter);
    if (prices) prices.push(sale.price_per_sqft); else home.set(quarter, [sale.price_per_sqft]);
  }
  // Each home's median in each quarter it sold in, counted for as many sales as it had.
  const levels = [...homes.values()].map((home) => [...home].map(([quarter, prices]) => ({ quarter, sales: prices.length, price: Math.log(percentile(prices.sort((a, b) => a - b), 0.5)!) })));
  const quarters = [...new Set(levels.flatMap((home) => home.map(({ quarter }) => quarter)))].sort();
  let effect = new Map(quarters.map((quarter) => [quarter, 0]));
  // Take each home's usual level away, average what's left by quarter, and repeat until it settles.
  for (let round = 0; round < 1000; round++) {
    const sums = new Map(quarters.map((quarter) => [quarter, { total: 0, sales: 0 }]));
    for (const home of levels) {
      const count = home.reduce((sum, item) => sum + item.sales, 0);
      const usual = home.reduce((sum, item) => sum + item.sales * (item.price - effect.get(item.quarter)!), 0) / count;
      for (const item of home) { const sum = sums.get(item.quarter)!; sum.total += item.sales * (item.price - usual); sum.sales += item.sales; }
    }
    const next = new Map([...sums].map(([quarter, { total, sales: count }]) => [quarter, total / count]));
    const moved = Math.max(...quarters.map((quarter) => Math.abs(next.get(quarter)! - effect.get(quarter)!)));
    effect = next;
    if (moved < 1e-7) break;
  }
  const count = new Map<string, number>();
  for (const home of levels) for (const item of home) count.set(item.quarter, (count.get(item.quarter) ?? 0) + item.sales);
  // Adding 0 turns -0 into 0.
  return quarters.map((quarter) => ({ quarter, change: Math.round((Math.exp(effect.get(quarter)! - effect.get(quarters[0]!)!) - 1) * 1000) / 10 + 0, sales: count.get(quarter)! }));
}
