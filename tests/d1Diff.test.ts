import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import initSqlJs from "sql.js";
import { afterEach, describe, expect, it } from "vitest";
import { diffImports } from "../data/d1Diff";
import { SCHEMA } from "../data/d1Schema";
import { sqlString, withDuckDb } from "../data/duckdb";

type Row = [id: string, date: string, area: string, price: number];

const tempDirs: string[] = [];
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** Writes rows to a Parquet file with the same columns as the real import. */
async function writeParquet(path: string, data: Row[]): Promise<void> {
  const values = data.map(([id, date, area, price]) =>
    `(${sqlString(id)}, DATE ${sqlString(date)}, ${sqlString(area)}, 'Master', 'Project', 'apartment', '1', 'ready', 700.0, ${price}, ${price / 700})`).join(", ");
  await withDuckDb(async (db) => {
    await db.run(`COPY (SELECT * FROM (VALUES ${values}) AS t(transaction_id, instance_date, area_name_en, master_project, project_name, property_type, rooms, registration, size_sqft, price_aed, price_per_sqft)) TO ${sqlString(path)} (FORMAT PARQUET)`);
  });
}

const insertSql = (data: Row[]) =>
  data.map(([id, date, area, price]) => `INSERT INTO sales VALUES ('${id}', '${date}', '${area}', 'Master', 'Project', 'apartment', '1', 'ready', 700.0, ${price}, ${price / 700});`).join("\n");

describe("monthly D1 change file", () => {
  it("turns the old data into exactly the new data", async () => {
    const dir = await mkdtemp(join(tmpdir(), "d1-diff-"));
    tempDirs.push(dir);
    const previous: Row[] = [
      ["A", "2025-11-10", "JVC", 900000], // month leaves the window
      ["B", "2025-12-05", "JVC", 1000000], // unchanged
      ["C", "2026-01-15", "Marina", 2000000], // price corrected
      ["E", "2026-02-01", "JVC", 1100000], // removed from the new export
    ];
    const current: Row[] = [
      ["B", "2025-12-05", "JVC", 1000000],
      ["C", "2026-01-15", "Marina", 2100000],
      ["D", "2026-11-20", "Marina", 3000000], // new month
      ["F", "2026-10-30", "JVC", 950000], // late registration in an older month
    ];
    await writeParquet(join(dir, "previous.parquet"), previous);
    await writeParquet(join(dir, "current.parquet"), current);
    const out = join(dir, "update.sql");

    const summary = await diffImports(join(dir, "previous.parquet"), join(dir, "current.parquet"), out);
    expect(summary).toEqual({ windowDelete: { before: "2025-12-05", rows: 1 }, deletes: 2, inserts: 3, writes: 6 });

    // Apply the change file to a database holding the old data.
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    db.run(SCHEMA);
    db.run(insertSql(previous));
    db.run(await readFile(out, "utf8"));
    const result = db.exec("SELECT transaction_id, instance_date, area_name_en, price_aed FROM sales ORDER BY transaction_id")[0]!.values;
    expect(result).toEqual(current.map(([id, date, area, price]) => [id, date, area, price]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  });
});
