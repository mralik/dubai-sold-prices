// The figures behind the pages that compare areas, or buildings: one kind of home, in 2 to 4 places.
//
// They're the same figures as on each place's own page, so the two always agree.

import { areaHomes } from "./areaHomes";
import { pageMeta } from "./areaData";
import { arabicHomes } from "./arabic/homes";
import { arabicPeriod } from "./arabic/write";
import { getAreaPages, type AreaHome, type AreaPage, type AreaSide } from "./areaPages";
import { getBuildings } from "./buildingDirectory";
import { getBuildingPages } from "./buildingPages";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { partialYear, placeKey, yearsBetween, type History, type PlaceHistory } from "./history";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

/** Sales and median price for each year. The price is null with fewer than 10 sales. */
export type CompareYear = [count: number, price: number | null];

export interface CompareHome {
  /** "apartment-1" */
  id: string;
  home: string;
  sales: number;
  ready: AreaSide;
  offPlan: AreaSide;
  /** New contracts. Null with too few of them. */
  rent: { count: number; median: number } | null;
  yield: number | null;
  /** One entry for each of `years`. Left out when no year has a price. */
  years: { ready?: CompareYear[]; offPlan?: CompareYear[] };
}

/** How many homes an area has, from its own page. `per100` is null with too few apartments in settled projects. */
export interface CompareStock { now: number; building: number; per100: number | null; sold: number; dubai: number }

export interface ComparePlace { slug: string; name: string; /** The long form of an area's short name, or the area a building is in. */ detail: string | null; sales: number; offPlan: number; homes: CompareHome[]; /** Null where the official lists have too few homes, and for buildings. */ stock: CompareStock | null }

export type CompareKind = "areas" | "buildings";

export interface AreaComparison { kind: CompareKind; years: string[]; partial: History["partial"]; places: ComparePlace[] }

const homeId = (home: { type: string; rooms: string }) => `${home.type}-${home.rooms}`;

function yearlyPrices(history: PlaceHistory | undefined, key: string, years: string[]): CompareYear[] | undefined {
  const figures = history?.[key] ?? {};
  const line = years.map((year): CompareYear => {
    const [count, price] = figures[year] ?? [0, 0];
    return [count, count < LOW_SAMPLE_THRESHOLD ? null : price];
  });
  return line.some(([, price]) => price !== null) ? line : undefined;
}

type Page = Pick<AreaPage, "slug" | "name" | "sales" | "offPlan" | "rent"> & { homes: AreaHome[]; detail: string | null };

function stockIn(place: string): CompareStock | null {
  const homes = areaHomes(place);
  const sum = (counts: number[]) => counts.reduce((total, count) => total + count, 0);
  return homes && { now: sum(homes.now), building: sum(homes.building), per100: homes.per100, sold: homes.sold, dubai: homes.dubai };
}

function placeFrom(page: Page, history: PlaceHistory | undefined, years: string[], stock: CompareStock | null = null): ComparePlace {
  return {
    stock,
    slug: page.slug, name: page.name, detail: page.detail, sales: page.sales, offPlan: page.offPlan,
    homes: page.homes.map(({ type, rooms, home, all, ready, offPlan }) => {
      const row = page.rent?.rows.find((item) => item.type === type && item.rooms === rooms);
      return {
        id: homeId({ type, rooms }), home, sales: all.count, ready, offPlan,
        rent: row?.new.rent ? { count: row.new.count, median: row.new.rent } : null, yield: row?.yield ?? null,
        years: { ready: yearlyPrices(history, `${type}|${rooms}|ready`, years), offPlan: yearlyPrices(history, `${type}|${rooms}|off-plan`, years) },
      };
    }),
  };
}

type Names = Map<string, { name: string; detail: string | null }>;

async function build(kind: CompareKind): Promise<AreaComparison & { arabic: Names }> {
  const { historyFrom, to } = DATA_INFO;
  const years = historyFrom ? yearsBetween(historyFrom, to.slice(0, 4)) : [];
  const rows = historyFrom ? await query<{ place: string; data: string }>(`SELECT place, data FROM price_history WHERE place ${kind === "areas" ? "NOT LIKE" : "LIKE"} 'building:%'`) : [];
  const history = new Map(rows.map((row) => [row.place, JSON.parse(row.data) as PlaceHistory]));
  const common = { kind, years, partial: partialYear(to) };
  if (kind === "areas") {
    const pages = await getAreaPages();
    return {
      ...common, arabic: new Map(pages.map((page) => [page.slug, { name: page.arabicName, detail: null }])),
      places: pages.map((page) => placeFrom({ ...page, detail: page.fullName }, history.get(placeKey({ kind: page.kind, name: page.place })), years, stockIn(placeKey({ kind: page.kind, name: page.place })))),
    };
  }
  const pages = await getBuildingPages();
  const keys = new Map((await getBuildings()).map((building) => [building.slug, building.key]));
  return {
    ...common, arabic: new Map(pages.map((page) => [page.slug, { name: page.arabicName, detail: page.arabicAreaName }])),
    places: pages.map((page) => placeFrom({ ...page, detail: page.areaName }, history.get(placeKey({ kind: "building", name: keys.get(page.slug)! })), years)),
  };
}

const built: Partial<Record<CompareKind, ReturnType<typeof build>>> = {};
/** Built once, then kept. Not for the Cloudflare Worker: it reads every sale. */
const getComparison = (kind: CompareKind) => (built[kind] ??= build(kind).catch((err: unknown) => {
  delete built[kind];
  throw err;
}));

export async function compareData(language: "en" | "ar", kind: CompareKind = "areas") {
  const { arabic, ...all } = await getComparison(kind);
  if (language === "en") return { meta: await pageMeta(), compare: all };
  const compare: AreaComparison = {
    ...all, partial: all.partial && { ...all.partial, label: arabicPeriod(all.partial.label) },
    places: all.places.map((place) => ({
      ...place, ...arabic.get(place.slug)!,
      homes: place.homes.map((home) => ({ ...home, home: arabicHomes(home.home, false) ?? home.home })),
    })),
  };
  return { meta: await pageMeta(), compare };
}
