// Reads the Land Department's project register (data.dubai "Real Estate Projects"): whether
// each project is finished, how far it is and its planned end date.
//
// The register names projects in Arabic, so it's joined to the sales by project number.
// Its developer names aren't used: every row repeats the master developer's name.

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { ProjectRegister, RegisteredProject } from "../server/homesOnTheWay";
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

/** Null without a register in data/raw/. */
export async function readProjectRegister(dir = resolve("data/raw")): Promise<ProjectRegister | null> {
  const names = existsSync(dir) ? await readdir(dir) : [];
  const file = newestProjectsFile(dir, names);
  if (!file) return null;
  const found = await withDuckDb((db) => rows(db, `WITH register AS (SELECT try_cast(project_number AS DOUBLE)::INT AS number, project_status AS status, try_cast(percent_completed AS DOUBLE) AS progress, substr(project_end_date, 1, 10) AS planned
        FROM read_csv(${sqlString(file.path)}, all_varchar=true, header=true)),
      named AS (SELECT DISTINCT lower(trim(project_name_en)) AS project, try_cast(project_number AS DOUBLE)::INT AS number
        FROM read_csv(${sqlString(newestExportGlob(dir, names))}, all_varchar=true, header=true) WHERE trans_group_en='Sales' AND trim(project_name_en) <> '' AND project_number <> '')
    SELECT project, any_value(status) AS status, any_value(progress)::DOUBLE AS progress, any_value(planned) AS planned
      FROM named LEFT JOIN register USING (number) GROUP BY project HAVING count(DISTINCT named.number) = 1`));
  const known = found.filter((row) => row.status !== null);
  if (known.length < found.length * 0.8) throw new Error(`Only ${known.length} of ${found.length} projects in the sales are in the project register. The files may not belong together.`);
  return {
    asOf: file.exportedOn,
    projects: new Map(known.map((row) => [String(row.project), { state: stateOf(String(row.status)), progress: row.progress === null ? null : Number(row.progress), planned: row.planned ? String(row.planned) : null }])),
  };
}
