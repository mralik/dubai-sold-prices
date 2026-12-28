// Counts each building's homes from the Land Department's lists of units (data.dubai "Registered
// Freehold Real Estate Units") and buildings ("Building and Property Project Records", which has the villas).
// Both name the project by the id in the project register. The rules are in server/buildingHomes.ts.

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { BuildingHomes } from "../server/buildingHomes";
import { totalHomes, type BedroomCounts } from "../server/homeCounts";
import type { OfficialProjects } from "../server/officialProjects";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { newestBuildingsFile, newestExportGlob, newestProjectsFile, newestUnitsGlob } from "./rawFiles";

/** The units file writes a quote inside a value as \", unlike the other exports. */
export const unitsTable = (glob: string): string => `read_csv(${sqlString(glob)}, all_varchar=true, header=true, quote='"', escape='\\')`;

/** Hotel apartments are left out, because their sales aren't in the site's sales. */
export const KINDS = { apartments: "Flat", villas: "Villa" } as const;
export const BEDROOMS = "CASE WHEN rooms_en='Studio' THEN 0 WHEN regexp_matches(rooms_en, '^[0-9]+ (B/R|bed rooms)') THEN least(regexp_extract(rooms_en, '^[0-9]+')::INT, 5) ELSE 6 END";

/**
 * Makes the table `listed`: every unit and villa on the lists, counted by place, project, kind and bedrooms.
 * Homes that were never registered are left out where that means they weren't built: outside the register's
 * projects, and in finished projects whose other homes are registered. Remraam lists 7,324 of them. Single
 * rooms, which are mostly staff housing, get their own kind, so they're never counted as apartments.
 */
export async function listHomes(db: Parameters<Parameters<typeof withDuckDb>[0]>[0], units: string, buildings: string, register: string): Promise<void> {
  const list = (table: string) => `SELECT area_name_en AS area, coalesce(trim(master_project_en), '') AS master, coalesce(trim(project_name_en), '') AS name, try_cast(project_id AS DOUBLE)::BIGINT AS id,
    CASE WHEN rooms_en='Single Room' THEN 'Single Room' ELSE property_sub_type_en END AS kind, ${BEDROOMS} AS beds, coalesce(try_cast(is_registered AS DOUBLE) = 0, false) AS unregistered, count(*)::INT AS n FROM ${table}`;
  await db.run(`CREATE TEMP TABLE listed AS ${list(unitsTable(units))} GROUP BY ALL
    UNION ALL ${list(`read_csv(${sqlString(buildings)}, all_varchar=true, header=true)`)} WHERE property_sub_type_en='${KINDS.villas}' GROUP BY ALL`);
  await db.run(`DELETE FROM listed WHERE unregistered AND (id IS NULL
    OR id NOT IN (SELECT try_cast(project_id AS DOUBLE)::BIGINT FROM read_csv(${sqlString(register)}, all_varchar=true, header=true) WHERE project_id <> '')
    OR id IN (SELECT try_cast(project_id AS DOUBLE)::BIGINT FROM read_csv(${sqlString(register)}, all_varchar=true, header=true) JOIN listed ON id = try_cast(project_id AS DOUBLE)::BIGINT WHERE project_status='FINISHED' AND NOT unregistered))`);
}

/** Null unless all three files are in data/raw/. */
export async function readBuildingHomes(official: OfficialProjects | null, dir = resolve("data/raw")): Promise<BuildingHomes | null> {
  const names = existsSync(dir) ? await readdir(dir) : [];
  const [units, buildings, register] = [newestUnitsGlob(dir, names), newestBuildingsFile(dir, names), newestProjectsFile(dir, names)];
  if (!units || !buildings || !register || !official) return null;
  const { saleBuildings } = await import("../server/buildings");
  const { MAX_REGISTER_GAP, WHOLE_PROJECT } = await import("../server/buildingHomes");
  const { projects, homes, sales } = await withDuckDb(async (db) => {
    await listHomes(db, units.path, buildings.path, register.path);
    return {
      projects: await rows(db, `SELECT try_cast(project_number AS DOUBLE)::INT AS number, any_value(coalesce(try_cast(no_of_units AS DOUBLE), 0) + coalesce(try_cast(no_of_villas AS DOUBLE), 0))::INT AS registered, any_value(l.all)::INT AS listed
        FROM read_csv(${sqlString(register.path)}, all_varchar=true, header=true) JOIN (SELECT id, sum(n) AS "all" FROM listed WHERE id IS NOT NULL GROUP BY 1) l ON l.id = try_cast(project_id AS DOUBLE)::BIGINT GROUP BY 1`),
      homes: await rows(db, `SELECT try_cast(project_number AS DOUBLE)::INT AS number, kind, beds, sum(n)::INT AS n FROM read_csv(${sqlString(register.path)}, all_varchar=true, header=true) JOIN listed ON id = try_cast(project_id AS DOUBLE)::BIGINT
        WHERE kind IN ('${KINDS.apartments}', '${KINDS.villas}') GROUP BY ALL`),
      sales: await rows(db, `SELECT coalesce(project_name_en, '') AS project_name, coalesce(building_name_en, '') AS building_name, area_name_en, try_cast(project_number AS DOUBLE)::INT AS number, count(*)::INT AS n
        FROM read_csv(${sqlString(newestExportGlob(dir, names))}, all_varchar=true, header=true) WHERE trans_group_en='Sales' AND property_usage_en='Residential' AND project_number <> '' GROUP BY ALL`) as unknown as { project_name: string; building_name: string; area_name_en: string; number: number; n: number }[],
    };
  });
  const believable = new Set(projects.filter((row) => Math.abs(Number(row.listed) - Number(row.registered)) <= Number(row.registered) * MAX_REGISTER_GAP).map((row) => Number(row.number)));
  const counts = new Map<number, { apartments: BedroomCounts; villas: BedroomCounts }>();
  for (const row of homes) {
    const own = counts.get(Number(row.number)) ?? { apartments: [0, 0, 0, 0, 0, 0, 0], villas: [0, 0, 0, 0, 0, 0, 0] };
    own[row.kind === KINDS.villas ? "villas" : "apartments"][Number(row.beds)]! += Number(row.n);
    counts.set(Number(row.number), own);
  }
  // Which project a building is, and how much of the project's sales are in it.
  const sold = new Map<number, number>();
  const keys = new Map<string, Map<number, number>>();
  for (const row of sales) {
    sold.set(row.number, (sold.get(row.number) ?? 0) + row.n);
    for (const { key } of saleBuildings(row)) {
      const own = keys.get(key) ?? new Map<number, number>();
      own.set(row.number, (own.get(row.number) ?? 0) + row.n);
      keys.set(key, own);
    }
  }
  const found = [...keys].flatMap(([key, numbers]) => {
    const [[number, n] = [0, 0]] = numbers;
    const own = counts.get(number);
    return official.projects[key] && numbers.size === 1 && own && totalHomes(own) > 0 && believable.has(number) && n >= sold.get(number)! * WHOLE_PROJECT ? [[key, own] as const] : [];
  });
  return { asOf: units.exportedOn, villasAsOf: buildings.exportedOn, buildings: Object.fromEntries(found.sort(([a], [b]) => (a < b ? -1 : 1))) };
}
