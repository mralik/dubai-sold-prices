// The Land Department's record of the project behind each building's page: how far it
// is, when it's planned to end, or when it was finished. Matched by project number in
// data/projects.ts. A building whose sales carry more than one number has none here.

import { existsSync, readFileSync } from "node:fs";
import { DATA_MODE } from "./dataMode";

/** Months are "YYYY-MM". */
export type OfficialProject =
  | { state: "building"; /** Percent complete, rounded down. */ progress: number | null; planned: string | null; /** The planned date was over when the register was exported. */ past: boolean }
  /** `finished` is null when the date is missing, or when homes sold as ready long before it. */
  | { state: "finished"; finished: string | null };
/** `asOf` is the day the register was exported. Projects are under their building keys, such as "princess tower|Marsa Dubai". */
export interface OfficialProjects { asOf: string; projects: Record<string, OfficialProject> }

let loaded: OfficialProjects | null | undefined;
/** Null without a register, and with the sample data. */
export function loadOfficialProjects(): OfficialProjects | null {
  if (loaded !== undefined) return loaded;
  const file = new URL("../data/processed/officialProjects.json", import.meta.url);
  return loaded = DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as OfficialProjects | null : null;
}

export type OfficialFigures = OfficialProject & { asOf: string };

export function officialProject(key: string, all = loadOfficialProjects()): OfficialFigures | null {
  const own = all?.projects[key];
  return all && own ? { ...own, asOf: all.asOf } : null;
}
