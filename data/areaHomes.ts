// Counts the homes in each area and community from the Land Department's lists of units and
// buildings, with the project register for which projects are finished. The rules are in server/areaHomes.ts.

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { AllAreaHomes, AreaHomes } from "../server/areaHomes";
import { MAX_PER_100, SETTLED_MONTHS } from "../server/buildingHomes";
import { COMMUNITY_DEFINITIONS } from "../server/communities";
import { placeKey } from "../server/history";
import { MIN_HOMES } from "../server/homeCounts";
import { QUIET_MONTHS } from "../server/homesOnTheWay";
import { addMonths } from "../server/plan";
import { KINDS, listHomes } from "./buildingHomes";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { stateOf } from "./projects";
import { newestBuildingsFile, newestExportGlob, newestProjectsFile, newestUnitsGlob } from "./rawFiles";

/** `to` is the last month of sales, and `rented` gives a place's yearly rent contracts. Null unless all the files are in data/raw/. */
export async function readAreaHomes(to: string, rented: (place: string) => number | null, dir = resolve("data/raw")): Promise<AllAreaHomes | null> {
  const names = existsSync(dir) ? await readdir(dir) : [];
  const [units, buildings, register] = [newestUnitsGlob(dir, names), newestBuildingsFile(dir, names), newestProjectsFile(dir, names)];
  if (!units || !buildings || !register) return null;
  // The site's own sales, so the figures here agree with the rest of the page. The raw export adds the project's number.
  const { homes, projects } = await withDuckDb(async (db) => ({
    homes: await listHomes(db, units.path, buildings.path, register.path).then(() => rows(db, `SELECT area, master, name, id, kind, beds, sum(n)::INT AS n FROM listed WHERE kind IN ('${KINDS.apartments}', '${KINDS.villas}') GROUP BY ALL`)) as unknown as { area: string; master: string; name: string; id: bigint | null; kind: string; beds: number; n: number }[],
    projects: await rows(db, `WITH sold AS (SELECT try_cast(raw.project_number AS DOUBLE)::INT AS number, s.registration, s.property_type, s.instance_date::VARCHAR AS day, s.project_name, s.master_project FROM read_parquet(${sqlString(resolve("data/processed/sales.history.parquet"))}) s
          JOIN read_csv(${sqlString(newestExportGlob(dir, names))}, all_varchar=true, header=true) raw USING (transaction_id) WHERE raw.project_number <> ''),
        counts AS (SELECT number, mode(project_name) AS name, mode(master_project) AS master, max(day) FILTER (WHERE registration='off-plan') AS last_off_plan, count(*) FILTER (WHERE registration='ready' AND property_type='apartment' AND day >= '${addMonths(to, -11)}-01')::INT AS ready FROM sold GROUP BY 1)
      SELECT try_cast(project_id AS DOUBLE)::BIGINT AS id, project_status AS status, substr(completion_date, 1, 7) AS finished, name, coalesce(master, '') AS master, last_off_plan, coalesce(ready, 0)::INT AS ready
      FROM read_csv(${sqlString(register.path)}, all_varchar=true, header=true) LEFT JOIN counts ON number = try_cast(project_number AS DOUBLE)::INT`) as unknown as { id: bigint; status: string; finished: string | null; name: string | null; master: string; last_off_plan: string | null; ready: number }[],
  }));
  const known = new Map(projects.map((project) => [Number(project.id), project]));
  const active = `${addMonths(to, 1 - QUIET_MONTHS)}-01`;
  /** Apartments only: the records often have a villa's resale as a sale of land. */
  const total = new Map<number, number>();
  for (const { id, kind, n } of homes) if (id !== null && kind === KINDS.apartments) total.set(Number(id), (total.get(Number(id)) ?? 0) + n);
  /** Finished two years ago, and without a whole building sold bit by bit. */
  const settled = (id: number) => {
    const project = known.get(id)!;
    return project.finished !== null && project.finished <= addMonths(to, -SETTLED_MONTHS) && (total.get(id)! < MIN_HOMES || (project.ready / total.get(id)!) * 100 <= MAX_PER_100);
  };

  type Count = Omit<AreaHomes, "projects" | "sold" | "rented"> & { unfinished: Set<number>; sold: number };
  const places = new Map<string, Count>();
  const dubai = { settled: 0, sold: 0 };
  for (const { area, master, name, id: listed, kind, beds, n } of homes) {
    const id = listed === null ? null : Number(listed);
    const project = id === null ? undefined : known.get(id);
    const state = project ? stateOf(project.status) : "finished";
    if (state === "stopped" || (state === "building" && (project!.last_off_plan ?? "") < active)) continue;
    const old = kind === KINDS.apartments && project !== undefined && state === "finished" && settled(id!);
    // A project's sales are shared out by its homes, for the few projects in two places.
    const sold = old ? (project.ready * n) / total.get(id!)! : 0;
    if (old) { dubai.settled += n; dubai.sold += sold; }
    const masters = [master, project?.master ?? ""].filter(Boolean);
    const communities = COMMUNITY_DEFINITIONS.filter((community) => masters.some((item) => community.values.includes(item)) || (community.projects ?? []).some((item) => item === name || item === project?.name));
    for (const place of [placeKey({ kind: "area", name: area }), ...communities.map((community) => placeKey({ kind: "community", name: community.name }))]) {
      const own = places.get(place) ?? { now: [0, 0, 0, 0, 0, 0, 0], building: [0, 0, 0, 0, 0, 0, 0], unfinished: new Set<number>(), settled: 0, sold: 0 };
      own[state === "building" ? "building" : "now"][beds]! += n;
      if (state === "building") own.unfinished.add(id!);
      if (old) { own.settled += n; own.sold += sold; }
      places.set(place, own);
    }
  }
  return {
    asOf: units.exportedOn < buildings.exportedOn ? units.exportedOn : buildings.exportedOn,
    dubai: { settled: dubai.settled, sold: Math.round(dubai.sold) },
    places: Object.fromEntries([...places].sort(([a], [b]) => (a < b ? -1 : 1)).map(([place, { unfinished, sold, ...own }]) => [place, { ...own, projects: unfinished.size, sold: Math.round(sold), rented: rented(place) }])),
  };
}
