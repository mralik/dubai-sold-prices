// The area map: where each place with a page lies, and its price per sq ft,
// rent and yield for the same kind of home, so places can be compared fairly.
//
// Positions are single points from OpenStreetMap (areaPoints.json), not official
// boundaries. Each was checked to lie inside its official area.

import type { AreaPage } from "./areaPages";
import { arabicHomes } from "./arabic/homes";
import { onMap, toMap } from "./mapFrame";
import points from "./areaPoints.json";
import shapes from "./mapShapes.json";

/** The map's address, /areas/map. No area page may use it. */
export const MAP_SLUG = "map";

const MAP_HOMES = [["apartment", "studio"], ["apartment", "1"], ["apartment", "2"], ["apartment", "3"], ["villa", "3"], ["villa", "4"]] as const;
/** A kind of home needs prices in this many places to be offered. */
const MIN_PLACES = 5;

export interface MapFigures { /** Sales of this kind of home. */ sales: number; psf: number; rent: number | null; yield: number | null }

export interface MapPlace {
  slug: string;
  name: string;
  subtitle: string | null;
  /** False for official names few people use, which are labelled last. */
  known: boolean;
  x: number;
  y: number;
  /** OpenStreetMap doesn't have the place itself, so the point is its larger area's. */
  near: boolean;
  /** Places inside this one that have their own circle. Their sales count here too. */
  inside: string[];
  /** By kind of home. Missing with fewer than 10 sales. */
  homes: Record<string, MapFigures>;
}

export interface AreaMap {
  homes: { key: string; label: string }[];
  places: MapPlace[];
  /** Places with a page but no known position. */
  missing: { slug: string; name: string }[];
  shapes: { land: string; roads: string };
}

type AreaPoint = { lat: number; lon: number; osm: string; near?: boolean };
const POINTS = points.points as Record<string, AreaPoint>;

/** The sample data uses everyday names where the official data has others. */
const SAMPLE_PLACES: Record<string, string> = {
  "Downtown Dubai": "area:Burj Khalifa", "Dubai Marina": "area:Marsa Dubai", "Jumeirah Village Circle": "area:Al Barsha South Fourth", "Jumeirah Lake Towers": "community:JLT",
  "Dubai Hills Estate": "area:Hadaeq Sheikh Mohammed Bin Rashid", "Dubai Creek Harbour": "area:Al Khairan First", "Arabian Ranches": "area:Wadi Al Safa 6", "DAMAC Hills 2": "community:Damac Hills 2",
  "International City": "area:Al Warsan First", "Al Barsha": "area:Al Barsha First", "Mohammed Bin Rashid City": "area:Al Merkadh", "Dubai South": "area:Madinat Al Mataar",
};

export function pointFor(page: Pick<AreaPage, "kind" | "place">): AreaPoint | null {
  const point = POINTS[`${page.kind}:${page.place}`] ?? POINTS[SAMPLE_PLACES[page.place] ?? ""];
  return point && onMap(point.lat, point.lon) ? point : null;
}

const labelOf = (page: AreaPage, key: string) => page.homes.find((home) => `${home.type}:${home.rooms}` === key)?.home;

export function areaMap(pages: AreaPage[], language: "en" | "ar"): AreaMap {
  const arabic = language === "ar";
  const nameOf = (item: { name: string; arabicName: string }) => (arabic ? item.arabicName : item.name);
  const keys = MAP_HOMES.map(([type, rooms]) => `${type}:${rooms}`);
  const places = pages.flatMap((page): MapPlace[] => {
    const point = pointFor(page);
    if (!point) return [];
    const [x, y] = toMap(point.lat, point.lon);
    const homes = page.homes.filter((home) => keys.includes(`${home.type}:${home.rooms}`)).map((home): [string, MapFigures] => {
      const rent = page.rent?.rows.find((row) => row.type === home.type && row.rooms === home.rooms);
      return [`${home.type}:${home.rooms}`, { sales: home.all.count, psf: home.psf, rent: rent?.new.rent ?? null, yield: rent?.yield ?? null }];
    });
    return [{
      slug: page.slug, name: nameOf(page), subtitle: page.fullName ?? page.subtitle, known: page.subtitle === null, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10,
      near: point.near ?? false, inside: page.inside.map(nameOf), homes: Object.fromEntries(homes),
    }];
  });
  return {
    homes: keys.filter((key) => places.filter((place) => place.homes[key]).length >= MIN_PLACES).map((key) => {
      const label = pages.map((page) => labelOf(page, key)).find(Boolean)!;
      return { key, label: arabic ? arabicHomes(label, false) ?? label : label };
    }),
    places,
    missing: pages.filter((page) => !pointFor(page)).map((page) => ({ slug: page.slug, name: nameOf(page) })),
    shapes: { land: shapes.land, roads: shapes.roads },
  };
}
