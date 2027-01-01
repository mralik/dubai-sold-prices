// Reads the Land Department's list of approved service charges (data.dubai "Owners
// Association Service Charges") and matches it to the buildings in the sales. The rule is in server/serviceCharges.ts.

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { OfficialProjects } from "../server/officialProjects";
import type { Budget, ServiceCharges } from "../server/serviceCharges";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { newestChargesFile, newestExportGlob, newestProjectsFile } from "./rawFiles";

/** Priced by the space or paid once, or money the building earns, so not part of the charge per sq ft. */
export const NOT_IN_RATE = ["Parking", "Meter Installation", "Income"];

/** Added up as exact decimals. Ordinary fractions give a slightly different sum each time, enough to round 17.55 both ways. */
const COST = "service_cost::DECIMAL(18, 4)";

/** A placeholder the list files many unrelated buildings under. */
const NO_PROJECT = /beta verification/i;

/** The budgets to use, as the list calls them, and the sales whose buildings they're matched to. */
const HOMES = { usage: "Residential", sales: "property_usage_en='Residential'" };

/** Null without a list in data/raw/. */
export async function readServiceCharges(official: OfficialProjects | null, { usage, sales: sold } = HOMES, dir = resolve("data/raw")): Promise<ServiceCharges | null> {
  const names = existsSync(dir) ? await readdir(dir) : [];
  const [file, register] = [newestChargesFile(dir, names), newestProjectsFile(dir, names)];
  if (!file || !register) return null;
  const { buildingKey, saleBuildings } = await import("../server/buildings");
  const { matchCharges } = await import("../server/serviceCharges");
  const { list, costs, sales } = await withDuckDb(async (db) => ({
    list: await rows(db, `SELECT property_group_id AS id, any_value(property_group_name_en) AS name, any_value(project_name) AS project_name, any_value(project_id)::INT AS project, coalesce(any_value(master_community_name_en), '') AS community, budget_year::INT AS year,
          coalesce(sum(${COST}) FILTER (WHERE trim(service_category_name_en) NOT IN (${NOT_IN_RATE.map(sqlString).join(", ")})), 0)::DOUBLE AS rate,
          count(DISTINCT trim(service_category_name_en)) FILTER (WHERE trim(service_category_name_en) IN ('Management Services', 'Maintenance', 'Reserved Fund')) = 3 AS complete,
          coalesce(sum(${COST}) FILTER (WHERE trim(service_category_name_en) = 'Shared Services'), 0)::DOUBLE AS shared
        FROM read_csv(${sqlString(file.path)}, all_varchar=true, header=true) WHERE usage_name_en=${sqlString(usage)} GROUP BY property_group_id, budget_year`),
    costs: await rows(db, `SELECT property_group_id AS id, budget_year::INT AS year, trim(service_category_name_en) AS item, sum(${COST})::DOUBLE AS cost FROM read_csv(${sqlString(file.path)}, all_varchar=true, header=true)
        WHERE usage_name_en=${sqlString(usage)} AND trim(service_category_name_en) NOT IN (${NOT_IN_RATE.map(sqlString).join(", ")}) GROUP BY ALL`),
    sales: await rows(db, `SELECT DISTINCT coalesce(project_name_en, '') AS project_name, coalesce(building_name_en, '') AS building_name, t.area_name_en, try_cast(p.project_id AS DOUBLE)::INT AS project
        FROM read_csv(${sqlString(newestExportGlob(dir, names))}, all_varchar=true, header=true) t LEFT JOIN read_csv(${sqlString(register.path)}, all_varchar=true, header=true) p ON try_cast(p.project_number AS DOUBLE) = try_cast(t.project_number AS DOUBLE)
        WHERE trans_group_en='Sales' AND ${sold}`) as unknown as { project_name: string; building_name: string; area_name_en: string; project: number | null }[],
  }));
  // The same tidying as the buildings' keys, without the area.
  const tidy = (name: unknown) => buildingKey(String(name ?? ""), "").slice(0, -1);
  const known = (row: Record<string, unknown>) => Number(row.project) !== -1 && !NO_PROJECT.test(String(row.project_name));
  const items = new Map<string, Record<string, number>>();
  for (const { id, year, item, cost } of costs) items.set(`${id}|${year}`, { ...items.get(`${id}|${year}`), [String(item)]: Number(cost) });
  const budgets = list.map((row): Budget => ({
    id: String(row.id), name: String(row.name ?? ""), names: [row.name, ...(known(row) ? [row.project_name] : [])].map(tidy).filter(Boolean),
    project: known(row) ? Number(row.project) : null, community: String(row.community).trim().toLowerCase(), year: Number(row.year), rate: Number(row.rate), full: Boolean(row.complete) && Number(row.shared) <= Number(row.rate) / 2, items: items.get(`${row.id}|${row.year}`),
  }));
  const buildings = new Map<string, Set<number>>();
  for (const row of sales) for (const { key } of saleBuildings(row)) {
    const own = buildings.get(key) ?? new Set();
    if (row.project !== null) own.add(Number(row.project));
    buildings.set(key, own);
  }
  // Buildings under construction don't pay yet.
  const ready = [...buildings].filter(([key]) => official?.projects[key]?.state !== "building").map(([key, projects]) => ({ key, projects: [...projects] }));
  const found = matchCharges(ready, budgets, Number(file.exportedOn.slice(0, 4)) - 1);
  return { asOf: file.exportedOn, buildings: Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1))) };
}
