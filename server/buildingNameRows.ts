// The buildings without a page of their own, and the small form their file has.
// The browser reads this too, so nothing here may use the database.

import { slugFor } from "./slug";

export interface NamedBuilding {
  name: string;
  arabicName: string;
  /** Its place in `areas`. */
  area: number;
  sales: number;
  /** Where the sales page lists exactly these sales. */
  at?: [area: string, building: string];
  /** Otherwise a question about it, and the same in Arabic when it reads the same. */
  ask?: [english: string, arabic: string | null];
  /** The page of the project it belongs to, or its own area page. */
  part?: { slug: string; name: string; arabicName: string; area?: true };
  /** The name people use for it, when it isn't the official one. */
  known?: [english: string, arabic: string];
  /** The home sold most and its median prices, each with at least 10 sales. */
  main?: { home: string; arabicHome: string; ready: number | null; offPlan: number | null };
}

export interface BuildingNames { areas: [name: string, arabicName: string][]; buildings: NamedBuilding[] }

/** Most questions are only the name, so 1 stands for that. A number under `at` is a place in `places`. */
type Row = [name: string, arabicName: string | 0, area: number, sales: number, part: number, at: number, ask?: string | 1, arabicAsk?: string | 0 | 1];
export interface PackedNames { areas: BuildingNames["areas"]; places: string[]; parts: NonNullable<NamedBuilding["part"]>[]; rows: Row[]; known: Record<number, [english: string, arabic: string]>; homes: [english: string, arabic: string][]; mains: Record<number, [home: number, ready: number | null, offPlan: number | null]> }

export function packNames({ areas, buildings }: BuildingNames): PackedNames {
  const places: string[] = [];
  const parts = new Map<string, { index: number; part: NonNullable<NamedBuilding["part"]> }>();
  const rows = buildings.map(({ name, arabicName, area, sales, at, ask, part }): Row => {
    let partIndex = -1;
    if (part) {
      const key = `${part.area ?? ""}:${part.slug}`;
      const known = parts.get(key) ?? { index: parts.size, part };
      parts.set(key, known);
      partIndex = known.index;
    }
    let place = -1;
    if (at) {
      if (at[1] !== slugFor(name)) throw new Error(`${name} has another address on the sales page.`);
      place = places.indexOf(at[0]);
      if (place < 0) place = places.push(at[0]) - 1;
    }
    const row: Row = [name, arabicName === name ? 0 : arabicName, area, sales, partIndex, place];
    if (ask) row.push(ask[0] === name ? 1 : ask[0], ask[1] === null ? 0 : ask[1] === arabicName ? 1 : ask[1]);
    return row;
  });
  const homes: PackedNames["homes"] = [];
  const mains: PackedNames["mains"] = {};
  for (const [i, { main }] of buildings.entries()) {
    if (!main) continue;
    const index = homes.findIndex(([english]) => english === main.home);
    mains[i] = [index >= 0 ? index : homes.push([main.home, main.arabicHome]) - 1, main.ready, main.offPlan];
  }
  const known = Object.fromEntries(buildings.flatMap((item, i) => (item.known ? [[i, item.known]] : [])));
  return { areas, places, parts: [...parts.values()].map(({ part }) => part), rows, known, homes, mains };
}

export function unpackNames({ areas, places, parts, rows, known, homes, mains }: PackedNames): BuildingNames {
  return {
    areas,
    buildings: rows.map(([name, arabic, area, sales, part, place, ask, arabicAsk], i) => {
      const arabicName = arabic === 0 ? name : arabic;
      return {
        name, arabicName, area, sales,
        ...(place >= 0 ? { at: [places[place]!, slugFor(name)] as [string, string] } : {}),
        ...(ask ? { ask: [ask === 1 ? name : ask, arabicAsk === 1 ? arabicName : arabicAsk || null] as [string, string | null] } : {}),
        ...(part >= 0 ? { part: parts[part]! } : {}),
        ...(known[i] ? { known: known[i] } : {}),
        ...(mains[i] ? { main: { home: homes[mains[i][0]]![0], arabicHome: homes[mains[i][0]]![1], ready: mains[i][1], offPlan: mains[i][2] } } : {}),
      };
    }),
  };
}
