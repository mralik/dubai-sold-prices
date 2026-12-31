// Counts Dubai's home sales by month since 2015, apartments and villas apart, for the market page (see server/market.ts):
//   data/processed/market.json          (with the last 12 months' sales and mortgages by price)
//   data/processed/areaMortgages.json   the last 12 months' mortgages by area, for the area pages
//   data/processed/reports.json         the monthly reports (see data/reports.ts)
//
//   npm run data:market     (npm run data:history and data:update run this too)
//
// The records don't link a mortgage to its sale. A ready sale counts as mortgaged when a mortgage was
// registered on the same day for a home of the same size in the same area, project and building.
// Two sales never share one mortgage. The typical loan matched this way is 80% of the price, a common
// limit for banks, and under 1% of the loans since 2020 are larger than the price.

import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { MarketCounts, MarketFigures, PriceRanges } from "../server/market";
import { countAreas, countBands, type ReadySale } from "../server/mortgages";
import { addMonths } from "../server/plan";
import { buildPriceTrend } from "../server/priceTrend";
import type { SaleRecord } from "../server/sampleData";
import { PRICE_BANDS } from "../server/thresholds";
import { findUnusualSales } from "../server/unusual";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { newestExportGlob } from "./rawFiles";
import { writeReports, type ReportSale } from "./reports";

/**
 * Loans for buying a home. Changes to a loan and portfolios are left out.
 * "Development" is how the records name sales and loans in some areas, such as Dubai Silicon Oasis and
 * Dubai Investment Park. Most are for single homes, and those matched to a sale are also for 80% of the price.
 */
export const HOME_LOANS = ["Mortgage Registration", "Delayed Mortgage", "Lease to Own Registration", "Lease Finance Registration", "Delayed Sell Lease to Own Registration", "Development Mortgage", "Lease to Own on Development Registration"];

/** `input` is the raw export, and `unusual` the ids of sales at unusually low prices, which are left out as everywhere else. */
export async function countMarket(input: string, history: string, unusual: Iterable<string>): Promise<MarketCounts & { /** Ready homes sold in the last 12 months. */ ready: ReadySale[] }> {
  const ids = [...unusual];
  return withDuckDb(async (db) => {
    await db.run("CREATE TEMP TABLE unusual (id VARCHAR)");
    for (let i = 0; i < ids.length; i += 1000) await db.run(`INSERT INTO unusual VALUES ${ids.slice(i, i + 1000).map((id) => `(${sqlString(id)})`).join(", ")}`);
    const columns = "trim(instance_date) AS day, trim(area_name_en) AS area, try_cast(procedure_area AS DOUBLE) AS size, coalesce(trim(project_name_en), '') AS project, coalesce(trim(building_name_en), '') AS building";
    await db.run(`CREATE TEMP TABLE raw AS SELECT trim(transaction_id) AS id, trans_group_en AS kind, ${columns}
      FROM read_csv_auto(${sqlString(input)}, header=true, all_varchar=true, null_padding=true)
      WHERE trans_group_en = 'Sales' OR (trans_group_en = 'Mortgages' AND procedure_name_en IN (${HOME_LOANS.map(sqlString).join(", ")}))`);
    // Sales and loans of the same home are numbered, so each loan goes to one sale.
    const home = "day, area, size, project, building";
    await db.run(`CREATE TEMP TABLE homes AS WITH sales AS (SELECT * FROM read_parquet(${sqlString(history)}) WHERE transaction_id NOT IN (SELECT id FROM unusual)),
        sold AS (SELECT id, ${home}, row_number() OVER (PARTITION BY ${home} ORDER BY id) AS turn FROM raw JOIN sales ON transaction_id = id WHERE kind = 'Sales' AND registration = 'ready'),
        lent AS (SELECT ${home}, row_number() OVER (PARTITION BY ${home} ORDER BY id) AS turn FROM raw WHERE kind = 'Mortgages'),
        matched AS (SELECT id AS transaction_id, true AS mortgaged FROM sold JOIN lent USING (${home}, turn))
      SELECT * FROM sales LEFT JOIN matched USING (transaction_id)`);
    const found = await rows(db, `WITH months AS (SELECT DISTINCT substr(instance_date::VARCHAR, 1, 7) AS month FROM homes)
      SELECT kind, month, count(transaction_id)::INT AS sales, count(*) FILTER (WHERE registration = 'off-plan')::INT AS off_plan, coalesce(sum(price_aed), 0)::DOUBLE AS value, count(*) FILTER (WHERE mortgaged)::INT AS mortgaged
      FROM months CROSS JOIN (VALUES ('apartments'), ('villas')) kinds(kind)
      LEFT JOIN homes ON month = substr(instance_date::VARCHAR, 1, 7) AND (property_type = 'apartment') = (kind = 'apartments') GROUP BY ALL ORDER BY month`);
    const only = (kind: string) => found.filter((row) => row.kind === kind).map((row) => ({ month: String(row.month), sales: Number(row.sales), offPlan: Number(row.off_plan), value: Number(row.value), mortgaged: Number(row.mortgaged) }));
    const counts = { apartments: only("apartments"), villas: only("villas") };
    const ready = await rows(db, `SELECT area_name_en, master_project, project_name, property_type, price_aed::DOUBLE AS price_aed, coalesce(mortgaged, false) AS mortgaged
      FROM homes WHERE registration = 'ready' AND substr(instance_date::VARCHAR, 1, 7) >= '${addMonths(counts.apartments.at(-1)!.month, -11)}'`) as unknown as ReadySale[];
    return { ...counts, ready };
  });
}

/** Sales since `from`, off-plan and ready apart, in the price bands the mortgage shares use. */
export function countRanges(sales: Pick<SaleRecord, "instance_date" | "property_type" | "registration" | "price_aed">[], from: string): PriceRanges {
  const ranges: PriceRanges = { apartments: PRICE_BANDS.map(() => ({ offPlan: 0, ready: 0 })), villas: PRICE_BANDS.map(() => ({ offPlan: 0, ready: 0 })) };
  for (const sale of sales) {
    if (sale.instance_date.slice(0, 7) < from) continue;
    ranges[sale.property_type === "apartment" ? "apartments" : "villas"][PRICE_BANDS.findLastIndex((start) => sale.price_aed >= start)]![sale.registration === "off-plan" ? "offPlan" : "ready"]++;
  }
  return ranges;
}

/** `sales` are all sales since 2015 without the unusually low prices, and `unusual` the ids of those. */
export async function writeMarket(input: string, sales: (ReportSale & Pick<SaleRecord, "price_aed">)[], unusual: Iterable<string>): Promise<void> {
  const { ready, ...counts } = await countMarket(input, resolve("data/processed/sales.history.parquet"), unusual);
  const to = counts.apartments.at(-1)!.month;
  const prices = (apartments: boolean) => buildPriceTrend(sales.filter((sale) => (sale.property_type === "apartment") === apartments), to);
  const figures: MarketFigures = { ...counts, prices: { apartments: prices(true), villas: prices(false) }, bands: countBands(ready), ranges: countRanges(sales, addMonths(to, -11)) };
  const areas = countAreas(ready);
  for (const [name, data] of [["market.json", figures], ["areaMortgages.json", areas]] as const) {
    const out = resolve("data/processed", name);
    await writeFile(`${out}.tmp`, JSON.stringify(data), "utf8");
    await rename(`${out}.tmp`, out);
  }
  console.log(`Counted the Dubai market for ${figures.apartments.length} months, ${figures.apartments[0]?.month} to ${figures.apartments.at(-1)?.month}, and mortgages in ${Object.keys(areas.places).length} areas.`);
  await writeReports(sales, to, /transactions_(\d{4}-\d{2}-\d{2})/.exec(input)?.[1] ?? "");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { from } = JSON.parse(await readFile(resolve("data/processed/sales.parquet.meta.json"), "utf8")) as { from: string };
  const sales = await withDuckDb((db) => rows(db, `SELECT * REPLACE (price_aed::DOUBLE AS price_aed, price_per_sqft::DOUBLE AS price_per_sqft, size_sqft::DOUBLE AS size_sqft)
    FROM read_parquet(${sqlString(resolve("data/processed/sales.history.parquet"))})`)) as unknown as (SaleRecord & { building_name: string })[];
  const unusual = findUnusualSales(sales, from);
  await writeMarket(newestExportGlob(resolve("data/raw"), await readdir(resolve("data/raw"))), sales.filter((sale) => !unusual.has(sale.transaction_id)), unusual.keys());
}
