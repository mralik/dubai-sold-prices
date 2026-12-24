// Writes the rent figures as SQL for Cloudflare D1: data/d1/4-rents.sql.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { RENT_SCHEMA, type RentPlace } from "../server/rents";
import { inserts } from "./d1Buildings";
import { sqlString } from "./duckdb";

export function rentSql(figures: Record<string, RentPlace>): string {
  const values = Object.entries(figures).map(([place, data]) => `(${sqlString(place)},${sqlString(JSON.stringify(data))})`);
  return `${[`${RENT_SCHEMA}DELETE FROM rent_figures;`, ...inserts("rent_figures (place, data)", values)].join("\n")}\n`;
}

/** Number of rows, or null when the rent files haven't been built. */
export function writeRentSql(): number | null {
  const file = new URL("./processed/rentFigures.json", import.meta.url);
  if (!existsSync(file)) return null;
  const figures = JSON.parse(readFileSync(file, "utf8")) as Record<string, RentPlace>;
  const outDir = new URL("./d1/", import.meta.url);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL("4-rents.sql", outDir), rentSql(figures));
  return Object.keys(figures).length;
}
