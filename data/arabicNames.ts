// Takes the official Arabic names of areas, projects and buildings from the DLD files:
//   data/processed/arabicNames.json   see server/arabic/names.ts
//
//   npm run data:arabic          (npm run data:update runs this too)

import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ArabicNames } from "../server/arabic/names";
import { hasArabic, matchKey, westernDigits } from "../server/arabic/letters";
import { isGenericName, normalizeName, tidyName, type BuildingIndex } from "../server/buildings";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { newestExportGlob, newestRentGlob } from "./rawFiles";

const digits = (text: string) => (westernDigits(text).match(/\d+/g) ?? []).sort().join(" ");

/** A usable name is in Arabic, isn't damaged ("?"), and has the same numbers as the English one. */
export function usableArabicName(english: string, arabic: string): string | null {
  const clean = arabic.replace(/\s+/g, " ").trim();
  if (!hasArabic(clean) || /[?\uFFFD]/.test(clean) || /[a-z]{2}/i.test(clean)) return null;
  return digits(english) === digits(clean) ? clean : null;
}

/** Standard spelling for area names: "الثانيه" -> "الثانية", "الاولى" -> "الأولى", "التجارى" -> "التجاري". */
export const tidyArabicArea = (name: string): string => name.split(" ").map((word) => word
  .replace(/^(ال)?اول(ى?)$/, "$1أول$2").replace(/(?<=...)ه$/, "ة").replace(/^على$/, "علي").replace(/رى$/, "ري")).join(" ");

export async function buildArabicNames(): Promise<void> {
  const dir = resolve("data/raw");
  const files = await readdir(dir);
  const read = (glob: string) => `read_csv(${sqlString(glob)}, all_varchar = true, union_by_name = true)`;
  const sales = read(newestExportGlob(dir, files));
  const rentGlob = newestRentGlob(dir, files);
  const index = JSON.parse(await readFile(resolve("data/processed/buildings.index.json"), "utf8")) as BuildingIndex;
  const known = new Map(index.map(([name]) => [normalizeName(name), name]));

  const pairs = (source: string, field: string) => `SELECT ${field}_en AS en, ${field}_ar AS ar, count(*)::DOUBLE AS n FROM ${source} WHERE ${field}_en IS NOT NULL AND ${field}_ar IS NOT NULL GROUP BY 1, 2`;
  const [areaRows, buildingRows, masterRows] = await withDuckDb(async (db) => [
    await rows(db, `SELECT en, ar, sum(n)::DOUBLE AS n FROM (${[pairs(sales, "area_name"), ...(rentGlob ? [pairs(read(rentGlob), "area_name")] : [])].join(" UNION ALL ")}) GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2`),
    // Building names are the more specific ones, so they come first.
    await rows(db, `SELECT * FROM (SELECT *, 0 AS source FROM (${pairs(sales, "building_name")}) UNION ALL SELECT *, 1 AS source FROM (${pairs(sales, "project_name")})) ORDER BY source, n DESC, en, ar`),
    await rows(db, `${pairs(sales, "master_project")} ORDER BY 3 DESC, 1, 2`),
  ]) as [Record<string, unknown>[], Record<string, unknown>[], Record<string, unknown>[]];

  const areas: Record<string, string> = {};
  for (const row of areaRows) {
    const name = usableArabicName(String(row.en), String(row.ar));
    if (name) areas[String(row.en)] ??= tidyArabicArea(name);
  }
  // Communities ("master projects"), such as The Greens.
  const communities: Record<string, string> = {};
  for (const row of masterRows) {
    const name = usableArabicName(String(row.en), String(row.ar));
    if (name) communities[String(row.en)] ??= name;
  }
  const buildings = new Map<string, string>();
  const owners = new Map<string, Set<string>>();
  for (const row of buildingRows) {
    const norm = normalizeName(String(row.en));
    if (!known.has(norm) || isGenericName(String(row.en))) continue;
    const name = usableArabicName(String(row.en), String(row.ar));
    if (!name) continue;
    if (!buildings.has(norm)) buildings.set(norm, name);
    const key = matchKey(name);
    owners.set(key, (owners.get(key) ?? new Set()).add(norm));
  }
  const names: ArabicNames = {
    areas,
    communities,
    buildings: [...buildings].map(([norm, arabic]) => [tidyName(known.get(norm)!), arabic]),
    shared: [...new Set([...buildings.values()].filter((name) => owners.get(matchKey(name))!.size > 1))],
  };
  const out = resolve("data/processed/arabicNames.json");
  await writeFile(`${out}.tmp`, JSON.stringify(names), "utf8");
  await rename(`${out}.tmp`, out);
  console.log(`Saved Arabic names for ${Object.keys(areas).length} areas and ${buildings.size.toLocaleString("en-US")} of ${known.size.toLocaleString("en-US")} buildings and projects. ${names.shared.length} are shared by several buildings.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildArabicNames().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
