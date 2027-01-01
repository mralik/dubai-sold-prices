// The area map: where each place with a page lies, and its price per sq ft,
// rent and yield for the same kind of home, so places can be compared fairly.
//
// Positions are single points from OpenStreetMap (areaPoints.json), not official
// boundaries. Each was checked to lie inside its official area.

import type { AreaPage } from "./areaPages";
import { arabicHomes } from "./arabic/homes";
import { arabicPlace } from "./arabic/names";
import { toMap } from "./mapFrame";
import { MAP_HOMES } from "./mapHomes";
import { pointFor } from "./mapPoint";
import shapes from "./mapShapes.json";
import type { PriceChange, PriceChanges } from "./priceChange";

export { pointFor };

/** The map's address, /areas/map. No area page may use it. */
export const MAP_SLUG = "map";

/** A kind of home needs prices in this many places to be offered. */
const MIN_PLACES = 5;

/** The figures the map can show. */
export type MapFigure = "readyPsf" | "offPlanPsf" | "rent" | "yield" | "change";

export interface MapFigures { /** Sales of this kind of home. */ sales: number; readySales: number; offPlanSales: number; /** Median price per sq ft. Null with fewer than 10 sales. */ readyPsf: number | null; offPlanPsf: number | null; rent: number | null; yield: number | null; /** Percent, on a year earlier. */ change: number | null; /** What the change compares. */ compared: Omit<PriceChange, "change"> | null; /** By figure: the place that ranks with exactly the same records. */ sameAs?: Partial<Record<MapFigure, string>> }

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

/** Places in the order that decides which one is ranked when two hold exactly the same sales: communities before official areas, whose names fewer people know, and the smaller of two first. */
export const byFamiliarity = (a: AreaPage, b: AreaPage): number => Number(a.kind === "area") - Number(b.kind === "area") || a.sales - b.sales;

/** What a figure was worked out from. The same text for two places means the same records. */
export function recordsBehind(page: AreaPage, key: string, change: PriceChange | null): Record<MapFigure, string | null> {
  const home = page.homes.find((item) => `${item.type}:${item.rooms}` === key)!;
  const rent = page.rent?.rows.find((row) => `${row.type}:${row.rooms}` === key)?.new;
  const side = (sales: typeof home.ready) => (sales.psf === null ? null : JSON.stringify(sales));
  const rented = rent ? JSON.stringify(rent) : null;
  return { readyPsf: side(home.ready), offPlanPsf: side(home.offPlan), rent: rented, yield: rented && side(home.ready) && rented + side(home.ready), change: change && JSON.stringify(change) };
}

/** Marks a figure that repeats another place's, such as Dubai Harbour's ready homes, which are all in Emaar Beachfront, so the list shows it once. */
function markRepeats(pages: AreaPage[], places: MapPlace[]): void {
  const bySlug = new Map(places.map((place) => [place.slug, place]));
  const seen = new Map<string, string>();
  for (const page of [...pages].sort(byFamiliarity)) {
    const place = bySlug.get(page.slug);
    for (const [key, figures] of Object.entries(place?.homes ?? {})) for (const [figure, records] of Object.entries(recordsBehind(page, key, figures.compared && { change: figures.change!, ...figures.compared })) as [MapFigure, string | null][]) {
      if (records === null) continue;
      const id = `${key}|${figure}|${records}`, first = seen.get(id);
      if (first) (figures.sameAs ??= {})[figure] = first;
      else seen.set(id, place!.name);
    }
  }
}

export interface AreaMap {
  homes: { key: string; label: string }[];
  places: MapPlace[];
  /** Places with a page but no known position. */
  missing: { slug: string; name: string }[];
  shapes: { land: string; roads: string };
}

const labelOf = (page: AreaPage, key: string) => page.homes.find((home) => `${home.type}:${home.rooms}` === key)?.home;

export function areaMap(pages: AreaPage[], language: "en" | "ar", changes: PriceChanges = {}): AreaMap {
  const arabic = language === "ar";
  const nameOf = (item: { name: string; arabicName: string }) => (arabic ? item.arabicName : item.name);
  const keys = MAP_HOMES.map(([type, rooms]) => `${type}:${rooms}`);
  const places = pages.flatMap((page): MapPlace[] => {
    const point = pointFor(page);
    if (!point) return [];
    const [x, y] = toMap(point.lat, point.lon);
    const homes = page.homes.filter((home) => keys.includes(`${home.type}:${home.rooms}`)).map((home): [string, MapFigures] => {
      const rent = page.rent?.rows.find((row) => row.type === home.type && row.rooms === home.rooms);
      const found = changes[`${page.kind}:${page.place}`]?.[`${home.type}:${home.rooms}`];
      return [`${home.type}:${home.rooms}`, { sales: home.all.count, readySales: home.ready.count, offPlanSales: home.offPlan.count, readyPsf: home.ready.psf, offPlanPsf: home.offPlan.psf, rent: rent?.new.rent ?? null, yield: rent?.yield ?? null, change: found?.change ?? null, compared: found ? { sales: found.sales, before: found.before, projects: found.projects } : null }];
    });
    return [{
      slug: page.slug, name: nameOf(page), subtitle: arabic ? page.subtitle && arabicPlace(page.subtitle) : page.fullName ?? page.subtitle, known: page.subtitle === null, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10,
      near: point.near ?? false, inside: page.inside.map(nameOf), homes: Object.fromEntries(homes),
    }];
  });
  markRepeats(pages, places);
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
