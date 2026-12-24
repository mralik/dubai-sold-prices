// Cleans the DLD rent contracts (Ejari) into one row per rented home.
//
// Every row that's left out is counted under one reason, and the counts must
// add up to the number of rows in the export.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { addMonths } from "../server/plan";
import { rows, sqlIdentifier as q, sqlString as s, withDuckDb } from "./duckdb";

/** Earlier years have too few contracts. */
export const RENTS_FROM = "2013";
/** "One year", with room for a few days either way. Short lets cost more per year. */
export const MIN_DAYS = 350;
export const MAX_DAYS = 380;
/** Yearly rents outside this range are taken as typing mistakes. */
export const MIN_RENT = 10_000;
export const MAX_RENT = 5_000_000;

const COLUMNS = [
  "contract_id", "line_number", "no_of_prop", "contract_start_date", "contract_end_date", "annual_amount", "actual_area", "area_name_en", "master_project_en",
  "project_name_en", "ejari_bus_property_type_en", "ejari_property_type_en", "ejari_property_sub_type_en", "contract_reg_type_en", "property_usage_en", "load_timestamp",
];

export const REASONS = {
  not_residential: "Not residential",
  shared_space: "Shared space inside a home (\"virtual unit\")",
  not_a_home: "Labour camp, staff housing or another type that isn't a flat or villa",
  several_homes: "One contract for several homes",
  invalid_date: "No usable start or end date",
  before_range: `Starts before ${RENTS_FROM}`,
  after_range: "Starts after the last complete month",
  not_one_year: `Not a one-year contract (${MIN_DAYS} to ${MAX_DAYS} days)`,
  unsupported_rooms: "No bedroom count",
  unknown_registration: "Neither new nor renewed",
  missing_area: "No area",
  unlikely_rent: `Yearly rent under AED ${MIN_RENT.toLocaleString("en-US")} or over AED ${MAX_RENT.toLocaleString("en-US")}`,
  duplicate: "Repeated contract",
} as const;

export interface RentImport {
  total: number;
  kept: number;
  dropped: Record<string, number>;
  /** Last complete month in the export, or the last month asked for if that's earlier. */
  to: string;
  exportedOn: string;
}

export async function importRents(input: string, outputFile: string, lastMonth?: string): Promise<RentImport> {
  const output = resolve(outputFile);
  await mkdir(dirname(output), { recursive: true });
  return withDuckDb(async (db) => {
    const source = `read_csv(${s(input)}, header=true, all_varchar=true, null_padding=true, union_by_name=true)`;
    const found = new Set((await rows(db, `DESCRIBE SELECT * FROM ${source}`)).map((column) => String(column.column_name)));
    const missing = COLUMNS.filter((column) => !found.has(column));
    if (missing.length) throw new Error(`The rent export has changed. Missing columns: ${missing.join(", ")}`);

    const text = (name: string) => `trim(coalesce(${q(name)}, ''))`;
    const sub = `lower(${text("ejari_property_sub_type_en")})`;
    const type = text("ejari_property_type_en");
    const beds = `try_cast(regexp_extract(${sub}, '^([0-9]+) ?bed', 1) AS INTEGER)`;
    await db.run(`CREATE TEMP TABLE contracts AS SELECT
        ${text("contract_id")} AS contract_id, ${text("line_number")} AS line_number,
        try_cast(${q("no_of_prop")} AS INTEGER) AS homes,
        try_cast(${q("contract_start_date")} AS DATE) AS start_date, try_cast(${q("contract_end_date")} AS DATE) AS end_date,
        try_cast(${q("annual_amount")} AS DOUBLE) AS rent, try_cast(${q("actual_area")} AS DOUBLE) * 10.7639 AS size,
        ${text("area_name_en")} AS area, ${text("master_project_en")} AS master, ${text("project_name_en")} AS project,
        lower(${text("property_usage_en")}) AS usage, lower(${text("ejari_bus_property_type_en")}) AS unit_kind,
        CASE WHEN ${type} IN ('Flat', 'Studio') THEN 'apartment' WHEN ${type} IN ('Villa', 'Complex Villas') THEN 'villa' END AS type,
        CASE WHEN ${sub} = 'studio' THEN 'studio' WHEN ${beds} >= 5 THEN '5+' WHEN ${beds} >= 1 THEN ${beds}::VARCHAR END AS rooms,
        CASE lower(${text("contract_reg_type_en")}) WHEN 'new' THEN 'new' WHEN 'renew' THEN 'renewed' END AS kind,
        ${text("load_timestamp")} AS loaded
      FROM ${source}`);

    const [span] = await rows(db, "SELECT max(loaded) AS loaded, count(*) AS total FROM contracts");
    const exportedOn = String(span?.loaded ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exportedOn)) throw new Error("The rent export has no load date.");
    const complete = addMonths(exportedOn.slice(0, 7), -1);
    const to = lastMonth && lastMonth < complete ? lastMonth : complete;

    // The first reason that applies is the one counted.
    await db.run(`CREATE TEMP TABLE checked AS SELECT *, CASE
        WHEN usage <> 'residential' THEN 'not_residential'
        WHEN unit_kind = 'virtual unit' THEN 'shared_space'
        WHEN type IS NULL THEN 'not_a_home'
        WHEN homes IS NULL OR homes <> 1 THEN 'several_homes'
        WHEN start_date IS NULL OR end_date IS NULL OR end_date < start_date THEN 'invalid_date'
        WHEN strftime(start_date, '%Y') < ${s(RENTS_FROM)} THEN 'before_range'
        WHEN strftime(start_date, '%Y-%m') > ${s(to)} THEN 'after_range'
        WHEN date_diff('day', start_date, end_date) + 1 NOT BETWEEN ${MIN_DAYS} AND ${MAX_DAYS} THEN 'not_one_year'
        WHEN rooms IS NULL THEN 'unsupported_rooms'
        WHEN kind IS NULL THEN 'unknown_registration'
        WHEN area = '' THEN 'missing_area'
        WHEN rent IS NULL OR rent NOT BETWEEN ${MIN_RENT} AND ${MAX_RENT} THEN 'unlikely_rent'
        WHEN row_number() OVER (PARTITION BY contract_id, line_number ORDER BY start_date DESC) > 1 THEN 'duplicate'
      END AS reason FROM contracts`);
    const dropped: Record<string, number> = Object.fromEntries(Object.keys(REASONS).map((reason) => [reason, 0]));
    let kept = 0;
    for (const row of await rows(db, "SELECT reason, count(*) AS count FROM checked GROUP BY 1")) {
      if (row.reason === null) kept = Number(row.count);
      else dropped[String(row.reason)] = Number(row.count);
    }
    const total = Number(span!.total);
    const counted = kept + Object.values(dropped).reduce((sum, count) => sum + count, 0);
    if (counted !== total) throw new Error(`Rent rows don't add up: ${counted} counted, ${total} in the export.`);
    if (kept === 0) throw new Error("No usable rent contracts were found.");

    // A home under 100 or over 30,000 sq ft is a wrong size, so only the size is left out.
    await db.run(`COPY (SELECT contract_id, strftime(start_date, '%Y-%m-%d') AS start_date, area, master, project, type, rooms, kind, round(rent)::DOUBLE AS rent,
        CASE WHEN size BETWEEN 100 AND 30000 THEN round(size, 2) END AS size
      FROM checked WHERE reason IS NULL) TO ${s(output)} (FORMAT PARQUET, COMPRESSION ZSTD)`);
    const result: RentImport = { total, kept, dropped, to, exportedOn };
    await writeFile(`${output}.meta.json`, `${JSON.stringify(result, null, 2)}\n`, "utf8");
    return result;
  });
}
