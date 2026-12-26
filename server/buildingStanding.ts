// Where one building or project stands among the others in its official area, for the same
// kind of home: price per sq ft (ready and off-plan apart), new rent and yield. The others
// are the buildings that have a page, so each one can be looked up.

import { medianOf } from "./areaPages";
import { arabicHomes } from "./arabic/homes";
import { standingFrom, type Figure, type HomeStanding, type Standing } from "./areaStanding";
import { getBuildings, type BuildingPlace } from "./buildingDirectory";
import { getBuildingPages, type BuildingPage } from "./buildingPages";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

/** Fewer other buildings than this say little about where one stands. */
export const MIN_OTHER_BUILDINGS = 5;

const BUILDING_MEASURES = ["readyPsf", "offPlanPsf", "rent", "yield"] as const;
type BuildingMeasure = (typeof BUILDING_MEASURES)[number];

export interface ComparedBuilding { slug: string; name: string; arabicName: string; area: string; /** Its sales, to leave out buildings that share some. */ ids: Set<string>; homes: { id: string; home: string; figures: Partial<Record<BuildingMeasure, Figure>> }[] }

/** The figures of one building, each from at least 10 deals. */
export function comparedBuilding(place: Pick<BuildingPlace, "area" | "sales">, page: Pick<BuildingPage, "slug" | "name" | "arabicName" | "homes" | "rent">): ComparedBuilding {
  const homes = [...page.homes].sort((a, b) => b.all.count - a.all.count).map(({ type, rooms, home }) => {
    const alike = place.sales.filter((sale) => sale.property_type === type && sale.rooms === rooms);
    const psf = (registration: "ready" | "off-plan"): Figure | undefined => {
      const sales = alike.filter((sale) => sale.registration === registration);
      return sales.length < LOW_SAMPLE_THRESHOLD ? undefined : { value: medianOf(sales.map((sale) => sale.price_per_sqft)), count: sales.length, deals: "sales" };
    };
    const row = page.rent?.rows.find((item) => item.type === type && item.rooms === rooms);
    const contracts = row?.new.count ?? 0;
    const figures: Partial<Record<BuildingMeasure, Figure>> = {
      readyPsf: psf("ready"), offPlanPsf: psf("off-plan"),
      rent: row?.new.rent && contracts >= LOW_SAMPLE_THRESHOLD ? { value: row.new.rent, count: contracts, deals: "contracts" } : undefined,
      // A yield is only worked out from at least 10 ready sales and 10 new contracts.
      yield: row && row.yield !== null ? { value: row.yield, ...(row.sales.count <= contracts ? { count: row.sales.count, deals: "sales" as const } : { count: contracts, deals: "contracts" as const }) } : undefined,
    };
    return { id: `${type}-${rooms}`, home, figures };
  });
  return { slug: page.slug, name: page.name, arabicName: page.arabicName, area: place.area, ids: new Set(place.sales.map((sale) => sale.transaction_id)), homes };
}

const othersInArea = (own: ComparedBuilding, all: ComparedBuilding[]) => all.filter((other) => other.slug !== own.slug && other.area === own.area && ![...own.ids].some((id) => other.ids.has(id)));

/** For each kind of home, the two other buildings in the area closest in price per sq ft, ready with ready or off-plan with off-plan. */
export function closestBuildings(own: ComparedBuilding, all: ComparedBuilding[]): Record<string, string[]> {
  const others = othersInArea(own, all);
  return Object.fromEntries(own.homes.flatMap(({ id, figures }) => {
    const [measure] = (["readyPsf", "offPlanPsf"] as const).filter((item) => figures[item]).sort((a, b) => figures[b]!.count - figures[a]!.count);
    if (!measure) return [];
    const gap = (value: number) => Math.abs(value - figures[measure]!.value);
    const found = others.flatMap((other) => {
      const value = other.homes.find((item) => item.id === id)?.figures[measure]?.value;
      return value === undefined ? [] : [{ slug: other.slug, gap: gap(value) }];
    }).sort((a, b) => a.gap - b.gap).slice(0, 2);
    return found.length ? [[id, found.map((other) => other.slug)]] : [];
  }));
}

/** One entry for each kind of home that can be compared, the most sold first. */
export function standingAmong(own: ComparedBuilding, all: ComparedBuilding[], language: "en" | "ar"): HomeStanding[] {
  const others = othersInArea(own, all);
  return own.homes.flatMap(({ id, home, figures }): HomeStanding[] => {
    const standings = BUILDING_MEASURES.flatMap((measure): Standing[] => {
      const figure = figures[measure];
      if (!figure) return [];
      const found = others.flatMap((other) => {
        const value = other.homes.find((item) => item.id === id)?.figures[measure]?.value;
        return value === undefined ? [] : [{ slug: other.slug, name: language === "ar" ? other.arabicName : other.name, value }];
      });
      return standingFrom(measure, figure, found, MIN_OTHER_BUILDINGS);
    });
    return standings.length ? [{ id, home: language === "ar" ? arabicHomes(home, false) ?? home : home, standings }] : [];
  });
}

let built: Promise<ComparedBuilding[]> | null = null;
/** Built once, then kept. Not for the Cloudflare Worker. */
const getCompared = () => (built ??= Promise.all([getBuildings(), getBuildingPages()]).then(([places, pages]) => {
  const bySlug = new Map(pages.map((page) => [page.slug, page]));
  return places.flatMap((place) => { const page = bySlug.get(place.slug); return page ? [comparedBuilding(place, page)] : []; });
}).catch((err: unknown) => {
  built = null;
  throw err;
}));

export async function buildingStanding(slug: string, language: "en" | "ar"): Promise<{ standing: HomeStanding[]; closest: Record<string, string[]> }> {
  const all = await getCompared();
  const own = all.find((item) => item.slug === slug);
  return own ? { standing: standingAmong(own, all, language), closest: closestBuildings(own, all) } : { standing: [], closest: {} };
}
