// Writes the yearly price history as SQL for Cloudflare D1: data/d1/2-history.sql.
// It replaces every place row (buildings are in 3-buildings.sql), one row per place, so it only costs a few hundred writes.
//
//   npm run d1:history, then: npx tsx data/d1Load.ts --remote 2-history.sql

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { HISTORY_SCHEMA } from "../server/history";
import { sqlString } from "./duckdb";

/** D1 refuses statements over 100 KB. */
const MAX_STATEMENT_BYTES = 100_000;

export function historySql(history: Record<string, unknown>): string {
  const inserts = Object.entries(history).map(([place, data]) => {
    const statement = `INSERT INTO price_history (place, data) VALUES (${sqlString(place)}, ${sqlString(JSON.stringify(data))});`;
    if (Buffer.byteLength(statement) > MAX_STATEMENT_BYTES) throw new Error(`The history for ${place} is too large for one D1 statement.`);
    return statement;
  });
  return `${HISTORY_SCHEMA}DELETE FROM price_history WHERE place < 'building:' OR place >= 'building;';\n${inserts.join("\n")}\n`;
}

export function writeHistorySql(): number {
  const history = JSON.parse(readFileSync(new URL("./processed/history.json", import.meta.url), "utf8")) as Record<string, unknown>;
  const outDir = new URL("./d1/", import.meta.url);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL("2-history.sql", outDir), historySql(history));
  return Object.keys(history).length;
}
