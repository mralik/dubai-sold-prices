// Writes the building tables as SQL for Cloudflare D1: data/d1/3-buildings.sql.
// Buildings share price_history with places, under keys that start with "building:".

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { BUILDING_SCHEMA } from "../server/buildings";
import { HISTORY_SCHEMA } from "../server/history";
import type { BuildingFile } from "./buildings";
import { sqlString } from "./duckdb";

/** D1 refuses statements over 100 KB, so long lists are split and small rows share a statement. */
const MAX_STATEMENT_BYTES = 90_000;
const MAX_PART_BYTES = 60_000;

/** Splits a list so each part's JSON stays under the limit. */
export function splitParts<T>(list: T[], maxBytes = MAX_PART_BYTES): T[][] {
  const parts: T[][] = [[]];
  let size = 2;
  for (const item of list) {
    const bytes = Buffer.byteLength(JSON.stringify(item)) + 1;
    if (size + bytes > maxBytes && parts.at(-1)!.length > 0) {
      parts.push([]);
      size = 2;
    }
    parts.at(-1)!.push(item);
    size += bytes;
  }
  return parts;
}

export function inserts(into: string, rows: string[]): string[] {
  const statements: string[] = [];
  let batch: string[] = [];
  let size = 0;
  const flush = () => {
    if (batch.length) statements.push(`INSERT INTO ${into} VALUES\n${batch.join(",\n")};`);
    batch = [];
    size = 0;
  };
  for (const row of rows) {
    const bytes = Buffer.byteLength(row) + 2;
    if (bytes > MAX_STATEMENT_BYTES) throw new Error(`One row is too large for a D1 statement: ${row.slice(0, 80)}`);
    if (size + bytes > MAX_STATEMENT_BYTES) flush();
    batch.push(row);
    size += bytes;
  }
  flush();
  return statements;
}

export function buildingSql(data: BuildingFile): { sql: string; rows: number } {
  const sales = Object.entries(data.sales).flatMap(([key, list]) => splitParts(list).map((part, i) => `(${sqlString(key)},${i},${sqlString(JSON.stringify(part))})`));
  const history = Object.entries(data.history).map(([key, figures]) => `(${sqlString(`building:${key}`)},${sqlString(JSON.stringify(figures))})`);
  const sql = [
    `${HISTORY_SCHEMA}${BUILDING_SCHEMA}DELETE FROM building_sales;`,
    // A range, not LIKE, so only the building rows are read.
    "DELETE FROM price_history WHERE place >= 'building:' AND place < 'building;';",
    ...inserts("building_sales (building, part, data)", sales),
    ...inserts("price_history (place, data)", history),
  ].join("\n");
  return { sql: `${sql}\n`, rows: sales.length + history.length };
}

export function writeBuildingSql(): number {
  const data = JSON.parse(readFileSync(new URL("./processed/buildings.json", import.meta.url), "utf8")) as BuildingFile;
  const outDir = new URL("./d1/", import.meta.url);
  mkdirSync(outDir, { recursive: true });
  const { sql, rows } = buildingSql(data);
  writeFileSync(new URL("3-buildings.sql", outDir), sql);
  return rows;
}
