// Builds the rent files from the DLD rent contracts and the imported sales:
//   data/processed/rents.parquet     one row per rented home (see data/rentImporter.ts)
//   data/processed/rentFigures.json  rents and ready-sale prices per place (see data/rentFigures.ts)
//   data/processed/homesOnTheWay.json  off-plan sales not handed over yet (see data/homesOnTheWay.ts)
//
//   npm run data:rents          (npm run data:update runs this too)

import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { BuildingIndex } from "../server/buildings";
import type { RentCoverage } from "../server/dataMode";
import { addMonths } from "../server/plan";
import type { SaleRecord } from "../server/sampleData";
import { LOW_SAMPLE_THRESHOLD } from "../server/thresholds";
import { findUnusualSales } from "../server/unusual";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { writeHomesOnTheWay } from "./homesOnTheWay";
import { newestRentGlob } from "./rawFiles";
import { computeRentFigures, createTable } from "./rentFigures";
import { importRents, REASONS, RENTS_FROM } from "./rentImporter";

export async function buildRentFiles(): Promise<void> {
  const dir = resolve("data/raw");
  const input = newestRentGlob(dir, await readdir(dir));
  if (!input) {
    console.log("No rent contracts in data/raw/, so rents and yields are left out.");
    await writeHomesOnTheWay();
    return;
  }
  const { buildingKey } = await import("../server/buildings");
  const metaPath = resolve("data/processed/sales.parquet.meta.json");
  const meta = JSON.parse(await readFile(metaPath, "utf8")) as { from: string; to: string; areas: string[] } & Record<string, unknown>;
  const rentsFile = resolve("data/processed/rents.parquet");
  // Rents and sales must cover the same months, so the earlier end wins.
  const imported = await importRents(input, rentsFile, meta.to);
  const window = { from: addMonths(imported.to, -11), to: imported.to };
  const n = (value: number) => value.toLocaleString("en-US");
  console.log(`Read ${n(imported.total)} rent rows exported on ${imported.exportedOn} and kept ${n(imported.kept)}. Left out:`);
  console.table(Object.entries(imported.dropped).map(([reason, count]) => ({ reason: REASONS[reason as keyof typeof REASONS], rows: n(count) })));

  const index = JSON.parse(await readFile(resolve("data/processed/buildings.index.json"), "utf8")) as BuildingIndex;
  const known = new Set(index.map(([name, area]) => buildingKey(name, area)));
  const { figures, rentOnlyAreas } = await withDuckDb(async (db) => {
    const history = `read_parquet(${sqlString(resolve("data/processed/sales.history.parquet"))})`;
    // The same unusually low prices are left out as in every other figure.
    const sales = await rows(db, `SELECT transaction_id, instance_date, area_name_en, project_name, building_name, property_type, rooms, registration, price_aed::DOUBLE AS price_aed, price_per_sqft::DOUBLE AS price_per_sqft, size_sqft::DOUBLE AS size_sqft FROM ${history}`) as unknown as (SaleRecord & { building_name: string })[];
    await createTable(db, "unusual", { id: "VARCHAR" }, [...findUnusualSales(sales, meta.from)].map((id) => ({ id })));
    await db.run(`CREATE TEMP TABLE ready_sales AS SELECT transaction_id AS id, instance_date AS date, area_name_en AS area, master_project AS master, project_name AS project, building_name AS building,
        property_type AS type, rooms, price_aed::DOUBLE AS price, size_sqft::DOUBLE AS size
      FROM ${history} WHERE registration = 'ready' AND transaction_id NOT IN (SELECT id FROM unusual)`);
    await db.run(`CREATE TEMP TABLE contracts AS SELECT * FROM read_parquet(${sqlString(rentsFile)})`);
    const areas = await rows(db, `SELECT area FROM contracts WHERE kind = 'new' AND substr(start_date, 1, 7) BETWEEN ${sqlString(window.from)} AND ${sqlString(window.to)} GROUP BY 1 HAVING count(*) >= ${LOW_SAMPLE_THRESHOLD} ORDER BY 1`);
    return { figures: await computeRentFigures(db, window, (key) => known.has(key)), rentOnlyAreas: areas.map((row) => String(row.area)).filter((area) => !meta.areas.includes(area)) };
  });

  const out = resolve("data/processed/rentFigures.json");
  await writeFile(`${out}.tmp`, JSON.stringify(figures), "utf8");
  await rename(`${out}.tmp`, out);
  const rents: RentCoverage = { from: RENTS_FROM, windowFrom: window.from, windowTo: window.to, rentOnlyAreas };
  await writeFile(metaPath, `${JSON.stringify({ ...meta, rents }, null, 2)}\n`, "utf8");
  await writeHomesOnTheWay();
  console.log(`Built rents for ${n(Object.keys(figures).length)} places, ${window.from} to ${window.to}, with yearly rents since ${RENTS_FROM}. ${rentOnlyAreas.length} areas have rents but no recent sales.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildRentFiles().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
