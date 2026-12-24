// Builds the yearly price history from the full DLD export:
//   data/processed/history.json   one entry per place (see server/history.ts)
// It goes through the same importer as the monthly data, so the cleaning rules match.
//
//   tsx data/history.ts          (npm run data:update runs this too)

import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildHistory, type HistorySale } from "../server/history";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { importDldCsv } from "./importer";
import { newestExportGlob } from "./rawFiles";

/** Earlier years have fewer sales and patchier records. */
export const HISTORY_FROM = "2015";

export async function buildHistoryFile(input: string): Promise<void> {
  const metaPath = resolve("data/processed/sales.parquet.meta.json");
  const meta = JSON.parse(await readFile(metaPath, "utf8")) as { to: string } & Record<string, unknown>;
  // End at the same month as the monthly data, so both always agree.
  const parquet = resolve("data/processed/sales.history.parquet");
  const imported = await importDldCsv(input, parquet, { from: `${HISTORY_FROM}-01`, to: meta.to });
  const sales = await withDuckDb((db) => rows(db, `SELECT instance_date, area_name_en, master_project, project_name, property_type, rooms, registration,
    price_aed::DOUBLE AS price_aed, price_per_sqft::DOUBLE AS price_per_sqft FROM read_parquet(${sqlString(parquet)})`)) as unknown as HistorySale[];
  const history = buildHistory(sales);
  const out = resolve("data/processed/history.json");
  await writeFile(`${out}.tmp`, JSON.stringify(history), "utf8");
  await rename(`${out}.tmp`, out);
  await writeFile(metaPath, `${JSON.stringify({ ...meta, historyFrom: HISTORY_FROM }, null, 2)}\n`, "utf8");
  console.log(`Built yearly history from ${imported.kept.toLocaleString("en-US")} sales, ${HISTORY_FROM} to ${meta.to}, for ${Object.keys(history).length} places.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = resolve("data/raw");
  buildHistoryFile(newestExportGlob(dir, await readdir(dir))).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
