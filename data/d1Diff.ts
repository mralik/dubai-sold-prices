// Writes the changes between two imports as one SQL file for Cloudflare D1, so a
// monthly data refresh loads only what changed instead of every row again.
// On D1's free plan each row written (inserted or deleted) counts towards
// 100,000 rows a day; a monthly refresh is usually 30,000–40,000.
//
//   tsx data/d1Diff.ts <previous.parquet> <current.parquet>
//   -> data/d1/update.sql, then: npx tsx data/d1Load.ts --remote update.sql
//
// Rows whose month left the 12-month window are deleted with one range delete.
// Other removed or changed rows are deleted by their full primary key (area,
// date, transaction ID), so D1 reads one row per delete, not the whole table.

import { mkdirSync, writeFileSync } from "node:fs";
import { rows, sqlString, withDuckDb } from "./duckdb";

const DAILY_WRITE_LIMIT = 100_000;
const ROWS_PER_INSERT = 150;
const COLUMNS = ["transaction_id", "instance_date", "area_name_en", "master_project", "project_name", "property_type", "rooms", "registration", "size_sqft", "price_aed", "price_per_sqft"] as const;

const literal = (value: unknown): string => {
  if (value === null || value === undefined) return "''";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "0";
  return `'${String(value).replaceAll("'", "''")}'`;
};
const rowValues = (row: Record<string, unknown>) =>
  `(${COLUMNS.map((column) => literal(column === "price_aed" ? Math.round(Number(row[column])) : column.endsWith("_sqft") ? Number(row[column]) : row[column])).join(",")})`;

export interface DiffSummary {
  windowDelete: { before: string; rows: number } | null;
  deletes: number;
  inserts: number;
  writes: number;
}

export async function diffImports(previousPath: string, currentPath: string, outFile: string): Promise<DiffSummary> {
  return withDuckDb(async (db) => {
    const prev = `read_parquet(${sqlString(previousPath)})`;
    const cur = `read_parquet(${sqlString(currentPath)})`;
    const cols = COLUMNS.join(", ");
    const [range] = await rows(db, `SELECT min(instance_date) AS first FROM ${cur}`);
    const newFirst = String(range!.first).slice(0, 10);

    // Months that dropped out of the window: one range delete in D1.
    const [dropped] = await rows(db, `SELECT count(*) AS n FROM ${prev} WHERE instance_date < ${sqlString(newFirst)}`);
    const windowRows = Number(dropped!.n);

    // Inside the new window: rows that disappeared or changed are deleted by key.
    const removed = await rows(db, `
      SELECT area_name_en, instance_date, transaction_id FROM ${prev} p
      WHERE p.instance_date >= ${sqlString(newFirst)}
        AND NOT EXISTS (SELECT 1 FROM ${cur} c WHERE ${COLUMNS.map((c) => `c.${c} IS NOT DISTINCT FROM p.${c}`).join(" AND ")})`);
    // New or changed rows are inserted.
    const added = await rows(db, `
      SELECT ${cols} FROM ${cur} c
      WHERE NOT EXISTS (SELECT 1 FROM ${prev} p WHERE ${COLUMNS.map((col) => `p.${col} IS NOT DISTINCT FROM c.${col}`).join(" AND ")})
      ORDER BY transaction_id`);

    const statements: string[] = [];
    if (windowRows > 0) statements.push(`DELETE FROM sales WHERE instance_date < ${literal(newFirst)};`);
    for (const row of removed) {
      statements.push(`DELETE FROM sales WHERE area_name_en = ${literal(row.area_name_en)} AND instance_date = ${literal(row.instance_date)} AND transaction_id = ${literal(row.transaction_id)};`);
    }
    for (let i = 0; i < added.length; i += ROWS_PER_INSERT) {
      statements.push(`INSERT INTO sales (${COLUMNS.join(",")}) VALUES\n${added.slice(i, i + ROWS_PER_INSERT).map(rowValues).join(",\n")};`);
    }
    writeFileSync(outFile, `${statements.join("\n")}\n`);
    return {
      windowDelete: windowRows > 0 ? { before: newFirst, rows: windowRows } : null,
      deletes: removed.length,
      inserts: added.length,
      writes: windowRows + removed.length + added.length,
    };
  });
}

const [previousPath, currentPath] = process.argv.slice(2);
if (previousPath && currentPath) {
  const outDir = new URL("./d1/", import.meta.url);
  mkdirSync(outDir, { recursive: true });
  const outFile = new URL("update.sql", outDir).pathname;
  const summary = await diffImports(previousPath, currentPath, outFile);
  console.log(`Wrote data/d1/update.sql:`);
  if (summary.windowDelete) console.log(`  delete ${summary.windowDelete.rows.toLocaleString("en-US")} rows before ${summary.windowDelete.before} (left the 12-month window)`);
  console.log(`  delete ${summary.deletes.toLocaleString("en-US")} removed or changed rows`);
  console.log(`  insert ${summary.inserts.toLocaleString("en-US")} new or changed rows`);
  console.log(`  about ${summary.writes.toLocaleString("en-US")} rows written in D1 (free plan: ${DAILY_WRITE_LIMIT.toLocaleString("en-US")} a day)`);
  if (summary.writes > DAILY_WRITE_LIMIT * 0.95) {
    console.error("Too many writes for one day on the free plan. Split the file, or load it over two days.");
    process.exitCode = 1;
  }
}
