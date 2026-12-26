// Ready sales that the Dubai Land Department records as "initial sales" (بيع مبدئي).
//
// The English files call them "Delayed Sell". They're about 1 in 8 ready sales, at
// the same prices as other ready sales in the same project, so every figure counts
// them. But many are in newer buildings, and in a few places they move the median.
// The answer says so there. DLD publishes no definition, so neither does the note.

import { percentile } from "./aggregate";
import { formatAed, formatNumber } from "./answer";
import type { SaleRecord } from "./sampleData";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

/** The sale type is the second part of a DLD sale id: "1-41-2026-8515". data/validate.ts checks these against the raw files. */
const INITIAL_SALE = /^\d+-(?:41|93|95|715)-/;
/** The note appears when leaving these sales out moves the median by more than this. */
export const MIN_SHIFT = 0.05;

export const isInitialSale = (transactionId: string): boolean => INITIAL_SALE.test(transactionId);

export interface InitialSales {
  count: number;
  /** All the sales behind the median, these included. */
  total: number;
  /** The median without them. */
  without: number;
}

type Sale = Pick<SaleRecord, "transaction_id" | "price_aed" | "price_per_sqft">;

/** Null unless there are at least 10 initial sales, at least 10 others, and leaving them out clearly moves the median. */
export function initialSalesIn(sales: Sale[], measure: "price_aed" | "price_per_sqft" = "price_aed"): InitialSales | null {
  const others = sales.filter((sale) => !isInitialSale(sale.transaction_id));
  const count = sales.length - others.length;
  if (count < LOW_SAMPLE_THRESHOLD || others.length < LOW_SAMPLE_THRESHOLD) return null;
  const median = (list: Sale[]) => percentile(list.map((sale) => sale[measure]).sort((a, b) => a - b), 0.5)!;
  const without = median(others);
  return Math.abs(without / median(sales) - 1) > MIN_SHIFT ? { count, total: sales.length, without: Math.round(without) } : null;
}

/** `side`: the place or home, when the answer compares several. `building`: the sales are all in one building, so its age explains nothing. */
export function initialSalesNote(sales: Sale[], options: { ready: boolean; perSqft: boolean; side?: string; building?: boolean }): string | null {
  const found = initialSalesIn(sales, options.perSqft ? "price_per_sqft" : "price_aed");
  if (!found) return null;
  const ready = options.ready ? "ready " : "";
  const median = options.perSqft ? `AED ${formatNumber(found.without)} per sq ft` : formatAed(found.without);
  return `${options.side ? `For ${options.side}, ` : ""}${formatNumber(found.count)} of ${options.side ? "the" : "these"} ${formatNumber(found.total)} ${ready}sales are recorded as initial sales${options.building ? "" : ", often in newer buildings"}. Without them, the ${ready}median would be ${median}.`;
}
