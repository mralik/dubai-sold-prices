// Reads the Land Department's project register (data.dubai "Real Estate Projects"): whether
// each project is finished, how far it is and its planned end date.
//
// The register names projects in Arabic, so it's joined to the sales by project number.
// Its developer names aren't used: every row repeats the master developer's name.

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { ProjectRegister, RegisteredProject } from "../server/homesOnTheWay";
import type { OfficialProject, OfficialProjects } from "../server/officialProjects";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { newestExportGlob, newestProjectsFile } from "./rawFiles";

/** What each official status means here. The register's own spelling is "FRIEZED". */
export function stateOf(status: string): RegisteredProject["state"] {
  if (status === "FINISHED") return "finished";
  // "NOT_STARTED" is called "under construction" in the register's Arabic column, so it isn't shown as a status.
  if (["ACTIVE", "NOT_STARTED", "PENDING", "CONDITIONAL_ACTIVATING"].includes(status)) return "building";
  if (/^(FRIEZED|FREEZED|FROZEN)$|CANCEL/.test(status)) return "stopped";
  throw new Error(`The project register has a new status, "${status}". Decide what it means in data/projects.ts.`);
}

/** A finished project's date is left out when 5 homes had sold as ready this many months before it. */
const TOO_EARLY = 6;

interface NamedProject {
  project_name: string; building_name: string; area_name_en: string; number: number;
  status: string | null; progress: number | null; planned: string | null;
  /** Null when it isn't believable. */
  finished: string | null;
}

/** Every value of `key` that belongs to exactly one project number, with that project. */
function single(all: NamedProject[], keys: (row: NamedProject) => string[]): Map<string, NamedProject> {
  const found = new Map<string, NamedProject | null>();
  for (const row of all) for (const key of keys(row)) {
    const known = found.get(key);
    found.set(key, known === undefined || known?.number === row.number ? row : null);
  }
  return new Map([...found].filter((entry): entry is [string, NamedProject] => entry[1] !== null));
}

/** Null without a register in data/raw/. */
export async function readProjectRegister(dir = resolve("data/raw")): Promise<{ register: ProjectRegister; /** The same by name and area, for offices and shops. */ inAreas: ProjectRegister; official: OfficialProjects } | null> {
  const names = existsSync(dir) ? await readdir(dir) : [];
  const file = newestProjectsFile(dir, names);
  if (!file) return null;
  // Loaded late, like the other building files (see data/homesOnTheWay.ts).
  const { saleBuildings } = await import("../server/buildings");
  const { projectInArea } = await import("../server/homesOnTheWay");
  const all = await withDuckDb((db) => rows(db, `WITH sales AS (SELECT coalesce(project_name_en, '') AS project_name, coalesce(building_name_en, '') AS building_name, area_name_en, try_cast(project_number AS DOUBLE)::INT AS number, reg_type_en, substr(instance_date, 1, 10) AS sold
        FROM read_csv(${sqlString(newestExportGlob(dir, names))}, all_varchar=true, header=true) WHERE trans_group_en='Sales' AND project_number <> ''),
      ready AS (SELECT number, sold FROM sales WHERE reg_type_en='Existing Properties' QUALIFY row_number() OVER (PARTITION BY number ORDER BY sold) = 5),
      register AS (SELECT try_cast(project_number AS DOUBLE)::INT AS number, project_status AS status, try_cast(percent_completed AS DOUBLE) AS progress, substr(project_end_date, 1, 10) AS planned, substr(completion_date, 1, 10) AS finished
        FROM read_csv(${sqlString(file.path)}, all_varchar=true, header=true))
    SELECT project_name, building_name, area_name_en, number, any_value(status) AS status, any_value(progress)::DOUBLE AS progress, any_value(planned) AS planned,
        CASE WHEN any_value(ready.sold) IS NULL OR any_value(ready.sold)::DATE >= any_value(finished)::DATE - INTERVAL ${TOO_EARLY} MONTH THEN any_value(finished) END AS finished
      FROM (SELECT DISTINCT project_name, building_name, area_name_en, number FROM sales) LEFT JOIN register USING (number) LEFT JOIN ready USING (number) GROUP BY ALL`)) as unknown as NamedProject[];
  const projects = [...single(all, (row) => (row.project_name.trim() ? [row.project_name.trim().toLowerCase()] : []))];
  const found = [...single(all, (row) => (row.project_name.trim() ? [projectInArea(row)] : []))].filter(([, row]) => row.status !== null);
  const known = projects.filter(([, row]) => row.status !== null);
  if (known.length < projects.length * 0.8) throw new Error(`Only ${known.length} of ${projects.length} projects in the sales are in the project register. The files may not belong together.`);
  const buildings = [...single(all, (row) => saleBuildings(row).map(({ key }) => key))].flatMap(([key, row]): [string, OfficialProject][] => {
    const state = row.status === null ? "stopped" : stateOf(row.status);
    if (state === "stopped") return [];
    return [[key, state === "finished" ? { state, finished: row.finished?.slice(0, 7) ?? null }
      : { state, progress: row.progress === null ? null : Math.floor(row.progress), planned: row.planned?.slice(0, 7) ?? null, past: row.planned !== null && row.planned < file.exportedOn }]];
  });
  const asRegister = (list: typeof known): ProjectRegister => ({ asOf: file.exportedOn, projects: new Map(list.map(([name, row]) => [name, { state: stateOf(row.status!), progress: row.progress, planned: row.planned }])) });
  return {
    register: asRegister(known), inAreas: asRegister(found),
    official: { asOf: file.exportedOn, projects: Object.fromEntries(buildings.sort(([a], [b]) => (a < b ? -1 : 1))) },
  };
}
