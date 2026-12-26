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
const CODES = ["41", "93", "95", "715"];
const INITIAL_SALE = new RegExp(`^\\d+-(?:${CODES.join("|")})-`);
/** The same test in SQL, for figures worked out in advance (data/rentFigures.ts). */
export const INITIAL_SALE_SQL = (id: string): string => `split_part(${id}, '-', 2) IN (${CODES.map((code) => `'${code}'`).join(", ")})`;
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

/** "30 of these 92 ready sales are recorded as initial sales, often in newer buildings." */
const mention = (count: number, total: number, ready: string, options: { side?: string; building?: boolean }): string =>
  `${options.side ? `For ${options.side}, ` : ""}${formatNumber(count)} of ${options.side ? "the" : "these"} ${formatNumber(total)} ${ready}sales are recorded as initial sales${options.building ? "" : ", often in newer buildings"}.`;

/** `yield` is null when the other homes sold are too unlike the homes rented. The rents stay the same, and some are in those newer buildings too. */
export const initialYieldNote = (found: { count: number; total: number; yield: number | null }, options: { side?: string; building?: boolean }): string =>
  `${mention(found.count, found.total, "ready ", options)} ${found.yield === null ? "The other homes sold are too different from the homes rented to work out a yield without them." : `Without them, and with the same rents, the yield would be about ${found.yield.toFixed(1)}%.`}`;

/** `side`: the place or home, when the answer compares several. `building`: the sales are all in one building, so its age explains nothing. */
export function initialSalesNote(sales: Sale[], options: { ready: boolean; perSqft: boolean; side?: string; building?: boolean }): string | null {
  const found = initialSalesIn(sales, options.perSqft ? "price_per_sqft" : "price_aed");
  if (!found) return null;
  const ready = options.ready ? "ready " : "";
  const median = options.perSqft ? `AED ${formatNumber(found.without)} per sq ft` : formatAed(found.without);
  return `${mention(found.count, found.total, ready, options)} Without them, the ${ready}median would be ${median}.`;
}
