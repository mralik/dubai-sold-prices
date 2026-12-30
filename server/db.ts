// Local SQLite database in memory, using sql.js (SQLite compiled to WebAssembly).
// It runs the same SQL as Cloudflare D1. Importing this file makes it the
// database for every query (see database.ts). The Cloudflare Worker never imports it.

import { existsSync, readFileSync } from "node:fs";
import initSqlJs, { type Database, type SqlValue } from "sql.js";
import { query as runQuery, useDatabaseLoader } from "./database";
import { rows, sqlString, withDuckDb } from "../data/duckdb";
import { useFitSource } from "./buildingFits";
import { BUILDING_SCHEMA, canonicalBuilding, groupByBuilding } from "./buildings";
import { DATA_INFO, DATA_MODE, DLD_PARQUET_PATH } from "./dataMode";
import { buildHistory, HISTORY_SCHEMA, summarizePlace } from "./history";
import { computeRentFigures, createTable } from "../data/rentFigures";
import { RENT_SCHEMA, type RentPlace } from "./rents";
import { generateRents, generateSales } from "./sampleData";
import type { SaleRecord } from "./sampleData";

let dbPromise: Promise<Database> | null = null;

const SCHEMA = `
  CREATE TABLE sales (
    transaction_id TEXT PRIMARY KEY,
    instance_date  TEXT NOT NULL,
    area_name_en   TEXT NOT NULL,
    master_project TEXT NOT NULL,
    project_name   TEXT NOT NULL,
    property_type  TEXT NOT NULL,
    rooms          TEXT NOT NULL,
    registration   TEXT NOT NULL,
    size_sqft      REAL NOT NULL,
    price_aed      INTEGER NOT NULL,
    price_per_sqft REAL NOT NULL
  );
  CREATE INDEX idx_sales_area_date ON sales (area_name_en, instance_date);
  CREATE INDEX idx_sales_date ON sales (instance_date);
`;

async function createDb(): Promise<Database> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(SCHEMA);
  const insert = db.prepare(
    "INSERT INTO sales VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  db.run("BEGIN");
  const sales = DATA_MODE === "dld" ? await loadDldSales() : generateSales();
  for (const r of sales) {
    insert.run([
      r.transaction_id, r.instance_date, r.area_name_en, r.master_project ?? r.area_name_en, r.project_name, r.property_type,
      r.rooms, r.registration, r.size_sqft, r.price_aed, r.price_per_sqft,
    ]);
  }
  insert.free();
  db.run(HISTORY_SCHEMA);
  if (DATA_INFO.historyFrom) {
    const history = DATA_MODE === "dld"
      ? JSON.parse(readFileSync(new URL("../data/processed/history.json", import.meta.url), "utf8")) as Record<string, unknown>
      : buildHistory(sales);
    for (const [place, data] of Object.entries(history)) db.run("INSERT INTO price_history VALUES (?, ?)", [place, JSON.stringify(data)]);
  }
  db.run(BUILDING_SCHEMA);
  const { sales: buildingSales, history: buildingHistory } = loadBuildings(sales);
  for (const [building, data] of Object.entries(buildingSales)) db.run("INSERT INTO building_sales VALUES (?, 0, ?)", [building, JSON.stringify(data)]);
  for (const [building, data] of Object.entries(buildingHistory)) db.run("INSERT INTO price_history VALUES (?, ?)", [`building:${building}`, JSON.stringify(data)]);
  db.run(RENT_SCHEMA);
  if (DATA_INFO.rents) for (const [place, data] of Object.entries(await loadRents(sales))) db.run("INSERT INTO rent_figures VALUES (?, ?)", [place, JSON.stringify(data)]);
  db.run("COMMIT");
  return db;
}

function loadBuildings(sales: SaleRecord[]): { sales: Record<string, unknown>; history: Record<string, unknown> } {
  if (DATA_MODE === "dld") {
    const file = new URL("../data/processed/buildings.json", import.meta.url);
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as ReturnType<typeof loadBuildings> : { sales: {}, history: {} };
  }
  const { sales: recent, all } = groupByBuilding(sales.map((sale) => ({ ...sale, building_name: sale.project_name })), DATA_INFO.from);
  return { sales: recent, history: Object.fromEntries([...all].map(([key, list]) => [key, summarizePlace(list)])) };
}

async function loadRents(sales: SaleRecord[]): Promise<Record<string, RentPlace>> {
  if (DATA_MODE === "dld") return JSON.parse(readFileSync(new URL("../data/processed/rentFigures.json", import.meta.url), "utf8")) as Record<string, RentPlace>;
  const text = { area: "VARCHAR", master: "VARCHAR", project: "VARCHAR", type: "VARCHAR", rooms: "VARCHAR", size: "DOUBLE" };
  return withDuckDb(async (duckdb) => {
    await createTable(duckdb, "contracts", { ...text, start_date: "VARCHAR", kind: "VARCHAR", rent: "DOUBLE" }, generateRents(sales));
    await createTable(duckdb, "ready_sales", { ...text, id: "VARCHAR", date: "VARCHAR", building: "VARCHAR", price: "DOUBLE" }, sales.filter((sale) => sale.registration === "ready").map((sale) => ({
      id: sale.transaction_id, date: sale.instance_date, area: sale.area_name_en, master: sale.master_project ?? sale.area_name_en, project: sale.project_name, building: sale.project_name,
      type: sale.property_type, rooms: sale.rooms, price: sale.price_aed, size: sale.size_sqft,
    })));
    return computeRentFigures(duckdb, { from: DATA_INFO.rents!.windowFrom, to: DATA_INFO.rents!.windowTo }, (key) => canonicalBuilding(key) !== null);
  });
}

async function loadDldSales(): Promise<SaleRecord[]> {
  return withDuckDb(async (duckdb) => {
    const result = await rows(duckdb, `SELECT * FROM read_parquet(${sqlString(DLD_PARQUET_PATH)})`);
    return result.map((row) => ({
      transaction_id: String(row.transaction_id),
      instance_date: String(row.instance_date),
      area_name_en: String(row.area_name_en),
      master_project: String(row.master_project),
      project_name: String(row.project_name),
      property_type: String(row.property_type) as SaleRecord["property_type"],
      rooms: String(row.rooms) as SaleRecord["rooms"],
      registration: String(row.registration) as SaleRecord["registration"],
      size_sqft: Number(row.size_sqft),
      price_aed: Number(row.price_aed),
      price_per_sqft: Number(row.price_per_sqft),
    }));
  });
}

export function getDb(): Promise<Database> {
  dbPromise ??= createDb();
  return dbPromise;
}

async function nodeQuery<T>(sql: string, params: SqlValue[]): Promise<T[]> {
  const db = await getDb();
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    return rows;
  } finally {
    stmt.free();
  }
}

useDatabaseLoader(async () => ({ all: nodeQuery }));
useFitSource(async () => (await import("./buildingFitData")).packedFits());

/** Runs a read-only, parameterised query and returns rows as objects. */
export const query = runQuery;
