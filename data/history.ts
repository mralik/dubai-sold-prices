// Builds the yearly price history from the full DLD export:
//   data/processed/history.json   one entry per place (see server/history.ts)
// and the building files (see data/buildings.ts).
// It goes through the same importer as the monthly data, so the cleaning rules match.
//
//   tsx data/history.ts          (npm run data:update runs this too)

import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildHistory } from "../server/history";
import type { SaleRecord } from "../server/sampleData";
import { writeBuildingFiles } from "./buildings";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { importDldCsv } from "./importer";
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
  const history = buildHistory(sales);
  const out = resolve("data/processed/history.json");
  await writeFile(`${out}.tmp`, JSON.stringify(history), "utf8");
  await rename(`${out}.tmp`, out);
  const buildings = await writeBuildingFiles(sales, meta.from);
  await writeFile(metaPath, `${JSON.stringify({ ...meta, historyFrom: HISTORY_FROM }, null, 2)}\n`, "utf8");
  console.log(`Built yearly history from ${imported.kept.toLocaleString("en-US")} sales, ${HISTORY_FROM} to ${meta.to}, for ${Object.keys(history).length} places and ${buildings.toLocaleString("en-US")} buildings and projects.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = resolve("data/raw");
  buildHistoryFile(newestExportGlob(dir, await readdir(dir))).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
