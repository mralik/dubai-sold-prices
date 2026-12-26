// Works out how off-plan prices compared with the prices after handover (see server/offPlanHistory.ts):
//   data/processed/offPlanHistory.json
//
//   tsx data/offPlanHistory.ts     (npm run data:history and data:update run this too)

import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildOffPlanHistory, type HistorySale } from "../server/offPlanHistory";
import type { SaleRecord } from "../server/sampleData";
import { findUnusualSales } from "../server/unusual";
import { rows, sqlString, withDuckDb } from "./duckdb";

/** `sales` are the yearly sales since `from`, without the unusually low prices. */
export async function writeOffPlanHistory(sales: HistorySale[], from: string): Promise<void> {
  const history = buildOffPlanHistory(sales, from);
  const out = resolve("data/processed/offPlanHistory.json");
  await writeFile(`${out}.tmp`, JSON.stringify(history), "utf8");
  await rename(`${out}.tmp`, out);
  console.log(history ? `Worked out off-plan history for ${history.years.length} handover years, from ${history.projects} projects.` : "Too few finished projects for the off-plan history.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const meta = async (name: string) => JSON.parse(await readFile(resolve(`data/processed/${name}.parquet.meta.json`), "utf8")) as { from: string };
  const sales = await withDuckDb((db) => rows(db, `SELECT * REPLACE (price_aed::DOUBLE AS price_aed, price_per_sqft::DOUBLE AS price_per_sqft, size_sqft::DOUBLE AS size_sqft)
    FROM read_parquet(${sqlString(resolve("data/processed/sales.history.parquet"))})`)) as unknown as (SaleRecord & { building_name: string })[];
  const unusual = findUnusualSales(sales, (await meta("sales")).from);
  await writeOffPlanHistory(sales.filter((sale) => !unusual.has(sale.transaction_id)), (await meta("sales.history")).from);
}
