// The whole Dubai market by month: home sales, the off-plan share, and ready homes bought with a mortgage.
// data/market.ts works out the figures. The page is web/src/components/MarketView.tsx.

import { existsSync, readFileSync } from "node:fs";
import { DATA_MODE } from "./dataMode";
import { pageMeta } from "./areaData";
import { loadCompletions } from "./homesOnTheWay";
import type { MortgageBands } from "./mortgages";
import type { QuarterPrice } from "./priceTrend";
import { latestReport } from "./reports";

export interface MarketMonth {
  month: string;
  sales: number;
  offPlan: number;
  /** Total price of the sales, in AED. */
  value: number;
  /** Ready homes with a mortgage registered on the day of the sale. */
  mortgaged: number;
}

/** The same months in both lists, oldest first. */
export interface MarketCounts { apartments: MarketMonth[]; villas: MarketMonth[] }
export interface MarketFigures extends MarketCounts { /** Ready homes only, by quarter (see server/priceTrend.ts). */ prices: { apartments: QuarterPrice[]; villas: QuarterPrice[] }; /** The last 12 months, by price (see server/mortgages.ts). */ bands: MortgageBands }

/** Null until data/market.ts has run, and with the sample data, which has no mortgages. */
export function loadMarket(): MarketFigures | null {
  const file = new URL("../data/processed/market.json", import.meta.url);
  return DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as MarketFigures : null;
}

export async function marketData() {
  return { meta: await pageMeta(), market: loadMarket(), completions: loadCompletions(), newestReport: latestReport() };
}
