// Builds the yearly price history from the full DLD export:
//   data/processed/history.json   one entry per place (see server/history.ts)
//   data/processed/priceChanges.json   yearly price changes for the map (see data/priceChanges.ts)
//   data/processed/statusChanges.json, statusChanges6.json  the same over 12 and 6 months, ready and off-plan apart, for /market/price-changes
//   data/processed/offPlanHistory.json   off-plan prices against those after handover (see data/offPlanHistory.ts)
//   data/processed/market.json   the whole market by month (see data/market.ts)
//   data/processed/unusual.json   ids of recent sales left out of every figure (see server/unusual.ts)
// and the building files (see data/buildings.ts).
// It goes through the same importer as the monthly data, so the cleaning rules match.
//
//   tsx data/history.ts          (npm run data:update runs this too)

import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildHistory } from "../server/history";
import type { SaleRecord } from "../server/sampleData";
import { findUnusualSales } from "../server/unusual";
import { writeBuildingFiles } from "./buildings";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { importDldCsv } from "./importer";
import { writeMarket } from "./market";
import { writeOffPlanHistory } from "./offPlanHistory";
import { writePriceChanges } from "./priceChanges";
import { newestExportGlob } from "./rawFiles";

/** Earlier years have fewer sales and patchier records. */
export const HISTORY_FROM = "2015";

export async function buildHistoryFile(input: string): Promise<void> {
  const metaPath = resolve("data/processed/sales.parquet.meta.json");
  const meta = JSON.parse(await readFile(metaPath, "utf8")) as { from: string; to: string } & Record<string, unknown>;
  // End at the same month as the monthly data, so both always agree.
  const parquet = resolve("data/processed/sales.history.parquet");
  const imported = await importDldCsv(input, parquet, { from: `${HISTORY_FROM}-01`, to: meta.to }, { buildings: true });
  const sales = await withDuckDb((db) => rows(db, `SELECT * REPLACE (price_aed::DOUBLE AS price_aed, price_per_sqft::DOUBLE AS price_per_sqft, size_sqft::DOUBLE AS size_sqft)
    FROM read_parquet(${sqlString(parquet)}) ORDER BY instance_date DESC, transaction_id DESC`)) as unknown as (SaleRecord & { building_name: string })[];
  const unusual = findUnusualSales(sales, meta.from);
  const counted = sales.filter((sale) => !unusual.has(sale.transaction_id));
  const history = buildHistory(counted);
  const save = async (name: string, data: unknown) => {
    const out = resolve("data/processed", name);
    await writeFile(`${out}.tmp`, JSON.stringify(data), "utf8");
    await rename(`${out}.tmp`, out);
  };
  await save("history.json", history);
  await writePriceChanges(counted, meta.from);
  await writeOffPlanHistory(counted, `${HISTORY_FROM}-01`);
  await writeMarket(input, counted, unusual.keys());
  // Single sales are only shown for the recent months, so only those ids are needed.
  const recentUnusual = sales.filter((sale) => unusual.has(sale.transaction_id) && sale.instance_date >= `${meta.from}-01`).map((sale) => sale.transaction_id);
  await save("unusual.json", recentUnusual);
  const buildings = await writeBuildingFiles(sales, meta.from, unusual);
  await writeFile(metaPath, `${JSON.stringify({ ...meta, historyFrom: HISTORY_FROM }, null, 2)}\n`, "utf8");
  console.log(`Built yearly history from ${imported.kept.toLocaleString("en-US")} sales, ${HISTORY_FROM} to ${meta.to}, for ${Object.keys(history).length} places and ${buildings.toLocaleString("en-US")} buildings and projects.`);
  console.log(`Left out ${unusual.size.toLocaleString("en-US")} sales at unusually low prices, ${recentUnusual.length} of them since ${meta.from}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = resolve("data/raw");
  // An update does this later, with the new rents.
  buildHistoryFile(newestExportGlob(dir, await readdir(dir))).then(async () => (await import("./homesOnTheWay")).writeHomesOnTheWay()).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
