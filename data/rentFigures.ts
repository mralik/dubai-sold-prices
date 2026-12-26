// Works out the rents and ready-sale prices of every place in advance.
// The sample data and the real data both go through this, so they can't drift apart.

import { COMMUNITY_DEFINITIONS } from "../server/communities";
import { buildingKey, normalizeName, saleBuildings } from "../server/buildings";
import { ALL_PLACES, placeKey } from "../server/history";
import { SPREAD_POINTS } from "../server/rentCheck";
import { INITIAL_SALE_SQL, MIN_SHIFT } from "../server/initialSales";
import { RECENT, type RentPlace } from "../server/rents";
import { LOW_SAMPLE_THRESHOLD } from "../server/thresholds";
import type { DuckDBConnection } from "@duckdb/node-api";
import { rows, sqlString } from "./duckdb";

interface Names { area: string; master: string; project: string; building?: string }

function areaAndCommunities({ area, master, project }: Names): string[] {
  const name = normalizeName(project);
  const communities = COMMUNITY_DEFINITIONS.filter((community) => community.values.includes(master) || (name !== "" && (community.projects ?? []).some((value) => normalizeName(value) === name)));
  return [ALL_PLACES, placeKey({ kind: "area", name: area }), ...communities.map((community) => placeKey({ kind: "community", name: community.name }))];
}

/** Rent records name the project but not the building, so a contract counts for the building only when both share a name. */
const contractPlaces = (row: Names) => [...areaAndCommunities(row), ...(row.project ? [placeKey({ kind: "building", name: buildingKey(row.project, row.area) })] : [])];
const salePlaces = (row: Names) => [...areaAndCommunities(row), ...saleBuildings({ building_name: row.building ?? "", project_name: row.project, area_name_en: row.area }).map(({ key }) => placeKey({ kind: "building", name: key }))];

/** Loads objects into a table through one JSON literal. */
export async function createTable(db: DuckDBConnection, name: string, columns: Record<string, string>, data: object[]): Promise<void> {
  await db.run(`CREATE TEMP TABLE ${name} AS SELECT unnest(from_json(${sqlString(JSON.stringify(data))}, ${sqlString(JSON.stringify([columns]))}), recursive := true)`);
}

async function linkPlaces(db: DuckDBConnection, table: string, keys: string[], placesOf: (row: Names) => string[]): Promise<void> {
  const names = await rows(db, `SELECT DISTINCT ${keys.join(", ")} FROM ${table}`) as unknown as Names[];
  await createTable(db, `${table}_places`, Object.fromEntries([...keys, "place"].map((key) => [key, "VARCHAR"])),
    names.flatMap((row) => [...new Set(placesOf(row))].map((place) => ({ ...row, place }))));
}

/**
 * Needs two tables: contracts (start_date, area, master, project, type, rooms, kind, rent, size)
 * and ready_sales (id, date, area, master, project, building, type, rooms, price, size).
 * `known` limits building rows to names the question reader can find.
 */
export async function computeRentFigures(db: DuckDBConnection, window: { from: string; to: string }, known: (building: string) => boolean): Promise<Record<string, RentPlace>> {
  const saleKeys = ["area", "master", "project", "building"];
  const rentKeys = ["area", "master", "project"];
  await linkPlaces(db, "contracts", rentKeys, contractPlaces);
  await linkPlaces(db, "ready_sales", saleKeys, salePlaces);

  // Each record counts towards its calendar year, and towards the 12-month window when it falls inside it.
  const periods = (date: string) => `unnest(CASE WHEN substr(${date}, 1, 7) BETWEEN ${sqlString(window.from)} AND ${sqlString(window.to)} THEN [substr(${date}, 1, 4), '${RECENT}'] ELSE [substr(${date}, 1, 4)] END)`;
  const sets = (extra: string) => ["type, rooms", "type", "rooms", ""].map((part) => `(place, period${extra}${part ? `, ${part}` : ""})`).join(", ");
  const places: Record<string, RentPlace> = {};
  const place = (key: string) => (places[key] ??= { rents: {}, sales: {} });
  const whole = (value: unknown) => Math.round(Number(value));

  const rents = await rows(db, `SELECT place, period, kind, coalesce(type, 'any') AS type, coalesce(rooms, 'any') AS rooms, count(*) AS n,
      median(rent) AS rent, median(rent / size) AS psf, median(size) AS size, quantile_cont(rent, 0.25) AS low, quantile_cont(rent, 0.75) AS high
    FROM (SELECT p.place, ${periods("c.start_date")} AS period, c.kind, c.type, c.rooms, c.rent, c.size FROM contracts c JOIN contracts_places p USING (${rentKeys.join(", ")}))
    GROUP BY GROUPING SETS (${sets(", kind")})`);
  for (const row of rents) {
    const count = Number(row.n);
    const figures = (place(String(row.place)).rents[`${row.type}|${row.rooms}|${row.kind}`] ??= {});
    // Too few for a median, so only the count is stored.
    figures[String(row.period)] = count < LOW_SAMPLE_THRESHOLD ? [count]
      : [count, whole(row.rent), whole(row.psf ?? 0), whole(row.size ?? 0), ...(row.period === RECENT ? [whole(row.low), whole(row.high)] : [])];
  }
  const steps = Array.from({ length: SPREAD_POINTS }, (_, i) => i / (SPREAD_POINTS - 1));
  const spreads = await rows(db, `SELECT p.place, c.kind, c.type, c.rooms,
      CAST(to_json(CASE WHEN count(*) <= ${SPREAD_POINTS} THEN list(c.rent::DOUBLE ORDER BY c.rent) ELSE quantile_cont(c.rent::DOUBLE, [${steps.join(", ")}]) END) AS VARCHAR) AS points
    FROM contracts c JOIN contracts_places p USING (${rentKeys.join(", ")})
    WHERE substr(c.start_date, 1, 7) BETWEEN ${sqlString(window.from)} AND ${sqlString(window.to)} AND c.type IS NOT NULL AND c.rooms IS NOT NULL
    GROUP BY ALL HAVING count(*) >= ${LOW_SAMPLE_THRESHOLD} ORDER BY ALL`);
  for (const row of spreads) (place(String(row.place)).spread ??= {})[`${row.type}|${row.rooms}|${row.kind}`] = (JSON.parse(String(row.points)) as number[]).map(whole);
  const sales = await rows(db, `SELECT place, period, coalesce(type, 'any') AS type, coalesce(rooms, 'any') AS rooms, count(*) AS n, median(price) AS price, median(size) AS size, median(price / size) AS psf
    FROM (SELECT p.place, ${periods("s.date")} AS period, s.type, s.rooms, s.price, s.size FROM ready_sales s JOIN ready_sales_places p USING (${saleKeys.join(", ")}))
    GROUP BY GROUPING SETS (${sets("")})`);
  for (const row of sales) {
    const found = places[String(row.place)];
    if (!found) continue;
    const count = Number(row.n);
    (found.sales[`${row.type}|${row.rooms}`] ??= {})[String(row.period)] = count < LOW_SAMPLE_THRESHOLD ? [count] : [count, whole(row.price), whole(row.size), whole(row.psf)];
  }

  // Where "initial sales" clearly move the recent price, the price without them. The rule is the one in server/initialSales.ts.
  const initial = await rows(db, `SELECT p.place, s.type, s.rooms, count(*) FILTER (is_initial) AS n, count(*) AS total, median(s.price) AS every,
      median(s.price) FILTER (NOT is_initial) AS price, median(s.size) FILTER (NOT is_initial) AS size, median(s.price / s.size) FILTER (NOT is_initial) AS psf
    FROM (SELECT *, ${INITIAL_SALE_SQL("id")} AS is_initial FROM ready_sales) s JOIN ready_sales_places p USING (${saleKeys.join(", ")})
    WHERE substr(s.date, 1, 7) BETWEEN ${sqlString(window.from)} AND ${sqlString(window.to)} AND s.type IS NOT NULL AND s.rooms IS NOT NULL
    GROUP BY ALL HAVING n >= ${LOW_SAMPLE_THRESHOLD} AND total - n >= ${LOW_SAMPLE_THRESHOLD} AND abs(price / every - 1) > ${MIN_SHIFT} ORDER BY ALL`);
  for (const row of initial) {
    const found = places[String(row.place)];
    if (found) (found.initial ??= {})[`${row.type}|${row.rooms}`] = [Number(row.n), Number(row.total) - Number(row.n), whole(row.price), whole(row.size), whole(row.psf)];
  }

  // A building with too few contracts in every period has nothing to show.
  const hasRents = (figures: RentPlace) => Object.values(figures.rents).some((byPeriod) => Object.values(byPeriod).some((figure) => figure.length > 1));
  return Object.fromEntries(Object.entries(places)
    .filter(([key, figures]) => !key.startsWith("building:") || (known(key.slice("building:".length)) && hasRents(figures)))
    .sort(([a], [b]) => (a < b ? -1 : 1)));
}
