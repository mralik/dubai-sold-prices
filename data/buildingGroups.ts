// Finds towers the Land Department lists without a project that look like one:
// "Sadaf 1", "Sadaf 2" and so on in one area. It only suggests. The groups in use
// are in server/projectGroups.json, which a person has read (see docs/features.md).

import { rows, sqlString, withDuckDb } from "./duckdb";
import { isGenericName, normalizeName } from "../server/buildings";
import { CODE_PLACES, NOT_GROUPS, PROJECT_GROUPS, SINGLE_HOMES } from "../server/projectGroups";

/** Every building the records list without a project, with its sales. */
export const unnamedTowers = (parquet: string): Promise<UnnamedTower[]> => withDuckDb(async (db) => (await rows(db, `SELECT building_name AS building, area_name_en AS area, count(*)::INT AS sales
  FROM read_parquet(${sqlString(parquet)}) WHERE project_name LIKE 'Unspecified%' AND trim(building_name) <> '' GROUP BY 1, 2`)) as unknown as UnnamedTower[]);

export interface UnnamedTower { building: string; area: string; sales: number }

/** "Marina Diamond - A" -> "marina diamond", or null when nothing marks it as one of several. */
export function seriesOf(name: string): string | null {
  const [, start] = /^(.*?)(?: (?:buildings?|bldg|tower|block|core|phase|t))*(?: (?:t|b|s|n|w|e)?\d{1,2}[a-z]?| [a-h])$/.exec(normalizeName(name)) ?? [];
  return start && /\p{L}{4}/u.test(start) ? start : null;
}

export interface GroupCandidate { series: string; area: string; towers: string[]; sales: number }

/** Series of two towers or more, most sales first. */
export function findSeries(towers: UnnamedTower[]): GroupCandidate[] {
  const found = new Map<string, GroupCandidate>();
  for (const { building, area, sales } of towers) {
    if (isGenericName(building)) continue;
    const series = seriesOf(building);
    if (!series) continue;
    // "Marina Diamond 5 (A)" is a part of number 5 of "Marina Diamond".
    const key = `${seriesOf(series) ?? series}|${area}`;
    const group = found.get(key) ?? { series: seriesOf(series) ?? series, area, towers: [], sales: 0 };
    group.sales += sales;
    if (!group.towers.includes(building.trim().toLowerCase())) group.towers.push(building.trim().toLowerCase());
    found.set(key, group);
  }
  return [...found.values()].filter((group) => new Set(group.towers.map(normalizeName)).size > 1).sort((a, b) => b.sales - a.sales || a.series.localeCompare(b.series));
}

/** Fewer coded sales than this in one area, are left as they are. */
const MIN_CODED = 20;

/** What a person should look at after an update: new series, new towers of a known group, and codes in a new place. */
export function namingNotes(towers: UnnamedTower[]): string[] {
  const grouped = new Set(PROJECT_GROUPS.flatMap((group) => group.buildings.map((name) => `${name}|${group.area}`)));
  const skipped = new Set(NOT_GROUPS.map(([series, area]) => `${series}|${area}`));
  // The importer has filled in the project of the grouped towers, so they are put back to find new ones beside them.
  const all = [...towers, ...PROJECT_GROUPS.flatMap((group) => group.buildings.map((building) => ({ building, area: group.area, sales: 0 })))];
  const notes = findSeries(all).filter(({ series, area }) => !skipped.has(`${series}|${area}`)).flatMap(({ series, area, towers: names }) => {
    const missing = names.filter((name) => !grouped.has(`${name}|${area}`));
    if (missing.length === 0) return [];
    return [`${missing.length === names.length ? "Possible new group" : "New towers of a known group"} in ${area}: ${missing.join(", ")} ("${series}"). Add ${missing.length > 1 ? "them" : "it"} to server/projectGroups.json, or the series to NOT_GROUPS.`];
  });
  const codes = new Map<string, number>();
  for (const { building, area, sales } of towers) if (isGenericName(building) && !CODE_PLACES[area] && !SINGLE_HOMES.includes(area)) codes.set(area, (codes.get(area) ?? 0) + sales);
  for (const [area, sales] of codes) if (sales >= MIN_CODED) notes.push(`${sales} sales in ${area} have only a code for a building. Add the area to CODE_PLACES in server/projectGroups.ts to make them findable.`);
  return notes;
}
