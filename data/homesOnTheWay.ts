// Works out how many off-plan homes sold in each area aren't handed over yet (see server/homesOnTheWay.ts):
//   data/processed/homesOnTheWay.json
//   data/processed/completions.json     the same for all of Dubai, by planned end year, for the market page
// and saves the official record of each building's project (see server/officialProjects.ts):
//   data/processed/officialProjects.json
// and the approved service charge of each building (see server/serviceCharges.ts):
//   data/processed/serviceCharges.json
// and the number of homes in each building (see server/buildingHomes.ts):
//   data/processed/buildingHomes.json
// and in each area, now and being built (see server/areaHomes.ts):
//   data/processed/areaHomes.json
// and the same charges and unfinished projects for offices and shops (see server/commercialExtras.ts):
//   data/processed/commercialExtras.json
//
//   tsx data/homesOnTheWay.ts     (npm run data:history, data:rents and data:update run this too)

import { existsSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { unpackCommercial, type CommercialFile } from "../server/commercial";
import { RECENT, type RentPlace } from "../server/rents";
import { readAreaHomes } from "./areaHomes";
import { readBuildingHomes } from "./buildingHomes";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { readProjectRegister } from "./projects";
import { readServiceCharges } from "./serviceCharges";

export async function writeHomesOnTheWay(): Promise<void> {
  // Loaded late: it needs the building files, which an update may just have written.
  const { buildCompletions, buildHomesOnTheWay, FINISHED_AFTER } = await import("../server/homesOnTheWay");
  type Sales = Parameters<typeof buildCompletions>[0];
  const file = (name: string) => resolve("data/processed", name);
  const { to } = JSON.parse(await readFile(file("sales.parquet.meta.json"), "utf8")) as { to: string };
  const { sales, rents } = await withDuckDb(async (db) => ({
    sales: await rows(db, `SELECT instance_date, area_name_en, master_project, project_name, registration, property_type FROM read_parquet(${sqlString(file("sales.history.parquet"))})`) as unknown as Sales,
    rents: existsSync(file("rents.parquet")) ? await rows(db, `SELECT lower(trim(project)) AS project, max(start_date, ${FINISHED_AFTER}) AS starts FROM read_parquet(${sqlString(file("rents.parquet"))}) WHERE trim(project) <> '' GROUP BY 1`) as { project: string; starts: string[] }[] : [],
  }));
  const figures = existsSync(file("rentFigures.json")) ? JSON.parse(await readFile(file("rentFigures.json"), "utf8")) as Record<string, RentPlace> : {};
  const rented = (place: string) => {
    const own = figures[place]?.rents;
    return own ? (own["any|any|new"]?.[RECENT]?.[0] ?? 0) + (own["any|any|renewed"]?.[RECENT]?.[0] ?? 0) || null : null;
  };
  const read = await readProjectRegister();
  if (!read) console.warn("No project register in data/raw/, so finished projects are found from the sales and rents alone.");
  const lastRents = new Map(rents.map(({ project, starts }) => [project, starts]));
  const found = buildHomesOnTheWay(sales, lastRents, to, rented, read?.register);
  const [charges, homes] = [await readServiceCharges(read?.official ?? null), await readBuildingHomes(read?.official ?? null)];
  // The same rules for offices and shops, once their sales are there (data/commercial.ts).
  const { buildCommercialExtras, CHARGE_USAGE } = await import("../server/commercialExtras");
  const commercial = existsSync(file("commercial.json")) ? JSON.parse(await readFile(file("commercial.json"), "utf8")) as CommercialFile : null;
  const chargesOf = (kind: "office" | "shop") => readServiceCharges(read?.official ?? null, { usage: CHARGE_USAGE[kind], sales: `property_usage_en='Commercial' AND lower(property_sub_type_en)=${sqlString(kind)}` });
  const extras = commercial && buildCommercialExtras(unpackCommercial(commercial), { to: commercial.to, register: read?.inAreas ?? null, charges: { office: await chargesOf("office"), shop: await chargesOf("shop") } });
  for (const [name, data] of [...(extras ? [["commercialExtras.json", extras] as const] : []), ["homesOnTheWay.json", found], ["officialProjects.json", read?.official ?? null], ["serviceCharges.json", charges], ["buildingHomes.json", homes], ["areaHomes.json", await readAreaHomes(to, rented)], ["completions.json", buildCompletions(sales, lastRents, to, read?.register ?? null)]] as const) {
    await writeFile(`${file(name)}.tmp`, JSON.stringify(data), "utf8");
    await rename(`${file(name)}.tmp`, file(name));
  }
  console.log(`Worked out the homes on the way for ${Object.keys(found).length} places.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await writeHomesOnTheWay();
