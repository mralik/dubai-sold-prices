// Works out yearly price changes for the map (see server/priceChange.ts):
//   data/processed/priceChanges.json
//   data/processed/statusChanges.json and statusChanges6.json   ready and off-plan apart, over 12 and 6 months, for the page that ranks areas
//
//   tsx data/priceChanges.ts     (npm run data:history and data:update run this too)

import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { addMonths } from "../server/plan";
import { buildPriceChanges, buildStatusChanges, PERIODS, statusFile, type ChangeSale } from "../server/priceChange";
import type { SaleRecord } from "../server/sampleData";
import { findUnusualSales } from "../server/unusual";
import { rows, sqlString, withDuckDb } from "./duckdb";

/** `sales` go back at least a year before `from`, without the unusually low prices. */
export async function writePriceChanges(sales: ChangeSale[], from: string): Promise<void> {
  const changes = buildPriceChanges(sales, from);
  for (const [name, figures] of [["priceChanges", changes], ...PERIODS.map((months) => [statusFile(months), buildStatusChanges(sales, addMonths(from, 12 - months), months)] as const)] as const) {
    const out = resolve(`data/processed/${name}.json`);
    await writeFile(`${out}.tmp`, JSON.stringify(figures), "utf8");
    await rename(`${out}.tmp`, out);
  }
  console.log(`Worked out yearly price changes for ${Object.keys(changes).length} places.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { from } = JSON.parse(await readFile(resolve("data/processed/sales.parquet.meta.json"), "utf8")) as { from: string };
  const sales = await withDuckDb((db) => rows(db, `SELECT * REPLACE (price_aed::DOUBLE AS price_aed, price_per_sqft::DOUBLE AS price_per_sqft, size_sqft::DOUBLE AS size_sqft)
    FROM read_parquet(${sqlString(resolve("data/processed/sales.history.parquet"))})`)) as unknown as (SaleRecord & { building_name: string })[];
  const unusual = findUnusualSales(sales, from);
  await writePriceChanges(sales.filter((sale) => !unusual.has(sale.transaction_id)), from);
}
