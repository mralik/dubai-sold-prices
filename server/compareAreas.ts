// The figures behind the pages that compare areas, or buildings: one kind of home, in 2 to 4 places.
//
// They're the same figures as on each place's own page, so the two always agree.

import { areaHomes } from "./areaHomes";
import { pageMeta } from "./areaData";
import { arabicHomes } from "./arabic/homes";
import { arabicPeriod } from "./arabic/write";
import { getAreaPages, medianOf, type AreaHome, type AreaPage, type AreaSide } from "./areaPages";
import { getBuildings, type BuildingPlace } from "./buildingDirectory";
import { getBuildingPages, type BuildingPage } from "./buildingPages";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { partialYear, placeKey, yearsBetween, type History, type PlaceHistory } from "./history";
import type { OfficialProject } from "./officialProjects";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";
import { yieldAfterCharges, type ChargeFor } from "./yields";

/** Sales and median price for each year. The price is null with fewer than 10 sales. */
export type CompareYear = [count: number, price: number | null];

/** Null figures are left out, to keep the page small. */
export interface CompareSide extends AreaSide {
  /** The usual range of prices: the middle half of sales. */
  range?: [from: number, to: number];
  /** Median size in sq ft, for apartments in buildings. A villa's recorded size can be its plot. */
  size?: number;
}

export interface CompareHome {
  /** "apartment-1" */
  id: string;
  home: string;
  sales: number;
  ready: CompareSide;
  offPlan: CompareSide;
  /** New contracts. Null with too few of them. */
  rent: { count: number; median: number } | null;
  yield: number | null;
  /** The yield once the building's service charge is paid, when it has one, to one decimal. */
  afterCharges?: number;
  /** One entry for each of `years`. Left out when no year has a price. */
  years: { ready?: CompareYear[]; offPlan?: CompareYear[] };
}

/** How many homes an area has, from its own page. `per100` is null with too few apartments in settled projects. */
export interface CompareStock { now: number; building: number; per100: number | null; sold: number; dubai: number }

export interface ComparePlace { slug: string; name: string; /** The long form of an area's short name, or the area a building is in. */ detail: string | null; sales: number; offPlan: number; homes: CompareHome[]; /** Null where the official lists have too few homes, and for buildings. */ stock: CompareStock | null;
  /** Of a building, when the official lists have one. */
  service?: ChargeFor; project?: OfficialProject }

export type CompareKind = "areas" | "buildings";

export interface AreaComparison { kind: CompareKind; years: string[]; partial: History["partial"]; places: ComparePlace[]; /** The days the lists of service charges and projects were exported. */ listed?: { charges?: string; projects?: string } }

const homeId = (home: { type: string; rooms: string }) => `${home.type}-${home.rooms}`;

function yearlyPrices(history: PlaceHistory | undefined, key: string, years: string[]): CompareYear[] | undefined {
  const figures = history?.[key] ?? {};
  const line = years.map((year): CompareYear => {
    const [count, price] = figures[year] ?? [0, 0];
    return [count, count < LOW_SAMPLE_THRESHOLD ? null : price];
  });
  return line.some(([, price]) => price !== null) ? line : undefined;
}

type Page = Pick<AreaPage, "slug" | "name" | "sales" | "offPlan" | "rent"> & { homes: AreaHome[]; detail: string | null } & Partial<Pick<BuildingPage, "service" | "project">>;

function stockIn(place: string): CompareStock | null {
  const homes = areaHomes(place);
  const sum = (counts: number[]) => counts.reduce((total, count) => total + count, 0);
  return homes && { now: sum(homes.now), building: sum(homes.building), per100: homes.per100, sold: homes.sold, dubai: homes.dubai };
}

/** The median size of a building's apartments. Null for other homes, and where there's no median price. */
function sizeOf(building: BuildingPlace | undefined, { type, rooms }: AreaHome, registration: "ready" | "off-plan"): number | null {
  if (!building || type !== "apartment") return null;
  const sizes = building.sales.filter((sale) => sale.property_type === type && sale.rooms === rooms && sale.registration === registration).map((sale) => sale.size_sqft);
  return sizes.length < LOW_SAMPLE_THRESHOLD ? null : medianOf(sizes);
}

function placeFrom(page: Page, history: PlaceHistory | undefined, years: string[], { stock = null, building }: { stock?: CompareStock | null; building?: BuildingPlace } = {}): ComparePlace {
  const { service, project } = page;
  const sideFor = (home: AreaHome, side: "ready" | "offPlan"): CompareSide => {
    const range = home.ranges[side]?.price;
    const size = sizeOf(building, home, side === "ready" ? "ready" : "off-plan");
    return { ...home[side], ...(range ? { range } : {}), ...(size ? { size } : {}) };
  };
  return {
    stock,
    ...(service ? { service: { rate: service.rate, year: service.year, type: service.type } } : {}),
    ...(project ? { project: project.state === "building" ? { state: project.state, progress: project.progress, planned: project.planned, past: project.past } : { state: project.state, finished: project.finished } } : {}),
    slug: page.slug, name: page.name, detail: page.detail, sales: page.sales, offPlan: page.offPlan,
    homes: page.homes.map((item) => {
      const { type, rooms, home, all } = item;
      const row = page.rent?.rows.find((own) => own.type === type && own.rooms === rooms);
      const afterCharges = row ? yieldAfterCharges(row, service) : null;
      return {
        id: homeId({ type, rooms }), home, sales: all.count, ready: sideFor(item, "ready"), offPlan: sideFor(item, "offPlan"),
        rent: row?.new.rent ? { count: row.new.count, median: row.new.rent } : null, yield: row?.yield ?? null, ...(afterCharges !== null ? { afterCharges: Number(afterCharges.toFixed(1)) } : {}),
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
      places: pages.map((page) => placeFrom({ ...page, homes: [...page.homes, ...(page.villas ? [page.villas] : [])], detail: page.fullName }, history.get(placeKey({ kind: page.kind, name: page.place })), years, { stock: stockIn(placeKey({ kind: page.kind, name: page.place })) })),
    };
  }
  const pages = await getBuildingPages();
  const buildings = new Map((await getBuildings()).map((building) => [building.slug, building]));
  const charges = pages.find((page) => page.service)?.service?.asOf, projects = pages.find((page) => page.project)?.project?.asOf;
  return {
    ...common, listed: { charges, projects }, arabic: new Map(pages.map((page) => [page.slug, { name: page.arabicName, detail: page.arabicAreaName }])),
    places: pages.map((page) => {
      const building = buildings.get(page.slug)!;
      return placeFrom({ ...page, detail: page.areaName }, history.get(placeKey({ kind: "building", name: building.key })), years, { building });
    }),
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
