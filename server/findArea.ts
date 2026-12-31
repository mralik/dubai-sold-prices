// The figures behind the page that finds areas for a goal, a home and a budget.
//
// For each area and kind of home: what homes sold and rented for, as evenly
// spaced points from the lowest to the highest, so the page can tell how many
// fit a budget. The page sorts them itself (web/src/findArea.ts) and reads no
// database rows. Medians and yields are the ones on each area's own page.

import { percentile } from "./aggregate";
import { pageMeta } from "./areaData";
import { arabicHomes } from "./arabic/homes";
import { arabicPlace } from "./arabic/names";
import { findPlaces, getAreaPages, type AreaPage } from "./areaPages";
import { ANY_VILLA, countPrices, packPrices } from "./buildingFitRows";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { placeKey } from "./history";
import { loadHomesOnTheWay, type HomesOnTheWay, type OnTheWay } from "./homesOnTheWay";
import { loadOffPlanHistory } from "./offPlanHistory";
import { loadPriceChanges, type PriceChanges } from "./priceChange";
import { grossYield, RECENT, type RentPlace } from "./rents";
import type { SaleRecord } from "./sampleData";
import { slugFor } from "./slug";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";
import { isUnusual } from "./unusual";

/** Points kept from the lowest price to the highest. */
const POINTS = 21;
/** Fewer deals than this are too few to put an area on a shortlist. */
export const MIN_DEALS = 20;

export interface FindSide { count: number; median: number; /** Median size in sq ft. */ size: number; /** From the lowest to the highest, evenly spaced. */ points: number[]; /** How many of these sales are also in each smaller place inside. */ inside?: Record<string, number> }

export interface FindHome {
  /** "apartment-1" */
  id: string;
  home: string;
  ready: FindSide | null;
  offPlan: FindSide | null;
  /** New one-year contracts. */
  rent: FindSide | null;
  yield: number | null;
  /** Today's rents for finished homes here against the off-plan price. An off-plan home earns nothing until it's handed over. */
  offPlanYield: number | null;
  /** Price per sq ft on a year earlier, in percent. */
  change: number | null;
}

export interface FindPlace { slug: string; name: string; /** The long form of a short name, or what an official area mostly holds. */ detail: string | null; sales: number; offPlan: number; /** Off-plan sales not handed over yet, and yearly rent contracts for scale. */ onTheWay: Pick<OnTheWay, "sales" | "rented"> | null; /** Smaller places whose sales are mostly in here, or that hold most of the sales here. */ inside: string[]; /** False for a place too small or too mixed to have its own page. Its sales are still on the sales page. */ page: boolean; homes: FindHome[] }

type FindSale = Pick<SaleRecord, "transaction_id" | "area_name_en" | "master_project" | "project_name" | "property_type" | "rooms" | "registration" | "price_aed" | "size_sqft">;

const inOrder = (values: number[]) => [...values].sort((a, b) => a - b);

export function spreadOf(values: number[], points = POINTS): number[] {
  const sorted = inOrder(values);
  return Array.from({ length: points }, (_, i) => Math.round(percentile(sorted, i / (points - 1))!));
}

function sideFrom(sales: FindSale[], inside: Map<string, Set<string>>): FindSide | null {
  if (sales.length < MIN_DEALS) return null;
  const prices = sales.map((sale) => sale.price_aed);
  const shared = [...inside].flatMap(([slug, ids]): [string, number][] => { const both = sales.filter((sale) => ids.has(sale.transaction_id)).length; return both ? [[slug, both]] : []; });
  return {
    count: sales.length, median: Math.round(percentile(inOrder(prices), 0.5)!), size: Math.round(percentile(inOrder(sales.map((sale) => sale.size_sqft)), 0.5)!), points: spreadOf(prices),
    ...(shared.length ? { inside: Object.fromEntries(shared) } : {}),
  };
}

/** The same rule and safeguards as a ready home's yield, with the off-plan price. */
function offPlanYield(sales: FindSale[], rents: RentPlace | undefined, key: string): number | null {
  if (sales.length < MIN_DEALS) return null;
  const middle = (of: (sale: FindSale) => number) => percentile(inOrder(sales.map(of)), 0.5)!;
  const result = grossYield(rents?.rents[`${key}|new`]?.[RECENT], [sales.length, middle((sale) => sale.price_aed), middle((sale) => sale.size_sqft), middle((sale) => sale.price_aed / sale.size_sqft)]);
  return "value" in result ? result.value : null;
}

function rentFrom(rents: RentPlace | undefined, key: string): FindSide | null {
  const [count = 0, median = 0, , size = 0] = rents?.rents[key]?.[RECENT] ?? [];
  const all = rents?.spread?.[key];
  return count < MIN_DEALS || !all?.length ? null : { count, median, size: Math.round(size), points: spreadOf(all) };
}

type Inside = Map<string, Set<string>>;

/** Every villa in a place, ready and off-plan apart. No rent or yield: those need the same bedrooms on both sides. */
function anyVillas(sales: FindSale[], inside: Inside): FindHome[] {
  const villas = sales.filter((sale) => sale.property_type === "villa");
  const [ready, offPlan] = (["ready", "off-plan"] as const).map((status) => sideFrom(villas.filter((sale) => sale.registration === status), inside));
  return ready || offPlan ? [{ id: ANY_VILLA, home: anyVillaName("en"), ready: ready!, offPlan: offPlan!, rent: null, yield: null, offPlanYield: null, change: null }] : [];
}

function placeFrom(page: AreaPage, sales: FindSale[], rents: RentPlace | undefined, changes: PriceChanges, waiting: HomesOnTheWay, inside: Inside): FindPlace {
  const found = waiting[placeKey({ kind: page.kind, name: page.place })];
  return {
    slug: page.slug, name: page.name, detail: page.fullName ?? page.subtitle, sales: page.sales, offPlan: page.offPlan, onTheWay: found ? { sales: found.sales, rented: found.rented } : null, inside: [...inside.keys()], page: true,
    homes: [...page.homes.flatMap(({ type, rooms, home }) => {
      const alike = sales.filter((sale) => sale.property_type === type && sale.rooms === rooms);
      const offPlan = alike.filter((sale) => sale.registration === "off-plan");
      const found: FindHome = {
        id: `${type}-${rooms}`, home,
        ready: sideFrom(alike.filter((sale) => sale.registration === "ready"), inside), offPlan: sideFrom(offPlan, inside),
        rent: rentFrom(rents, `${type}|${rooms}|new`),
        yield: page.rent?.rows.find((row) => row.type === type && row.rooms === rooms)?.yield ?? null,
        offPlanYield: offPlanYield(offPlan, rents, `${type}|${rooms}`),
        change: changes[`${page.kind}:${page.place}`]?.[`${type}:${rooms}`]?.change ?? null,
      };
      return found.ready || found.offPlan || found.rent ? [found] : [];
    }), ...anyVillas(sales, inside)],
  };
}

interface Listed { slug: string; kind: "area" | "community"; page: AreaPage | null; name: string; sales: FindSale[]; ids: Set<string> }

/** The smaller communities that share a place's sales: most of the community is here, or it holds most of the place. */
function insideOf(place: Listed, all: Listed[]): Inside {
  return new Map(all.flatMap((other): [string, Set<string>][] => {
    if (other === place || other.kind !== "community" || (place.kind === "community" && other.sales.length >= place.sales.length)) return [];
    const both = other.sales.filter((sale) => place.ids.has(sale.transaction_id)).length;
    return both > 0 && both * 2 >= Math.min(other.sales.length, place.sales.length) ? [[other.slug, other.ids]] : [];
  }));
}

async function build() {
  const pages = await getAreaPages();
  const sales = (await query<FindSale & { price_per_sqft: number }>("SELECT transaction_id, area_name_en, master_project, project_name, property_type, rooms, registration, price_aed, price_per_sqft, size_sqft\nFROM sales")).filter((sale) => !isUnusual(sale.transaction_id));
  const rows = DATA_INFO.rents ? await query<{ place: string; data: string }>("SELECT place, data FROM rent_figures") : [];
  const rents = new Map(rows.map((row) => [row.place, JSON.parse(row.data) as RentPlace]));
  const changes = await loadPriceChanges();
  const waiting = loadHomesOnTheWay();
  const listed = findPlaces(sales).map((place): Listed => {
    const page = pages.find((item) => item.kind === place.kind && item.place === place.place) ?? null;
    const own = place.sales as unknown as FindSale[];
    return { slug: page?.slug ?? slugFor(place.name), kind: place.kind, page, name: place.name, sales: own, ids: new Set(own.map((sale) => sale.transaction_id)) };
  });
  const places = listed.flatMap((place): FindPlace[] => {
    const inside = insideOf(place, listed);
    if (place.page) return [placeFrom(place.page, place.sales, rents.get(placeKey({ kind: place.kind, name: place.page.place })), changes, waiting, inside)];
    // Sales with no bedroom count don't make a page, but enough villas can still be found by price.
    const homes = anyVillas(place.sales, inside);
    return homes.length ? [{ slug: place.slug, name: place.name, detail: null, sales: place.sales.length, offPlan: place.sales.filter((sale) => sale.registration === "off-plan").length, onTheWay: null, inside: [...inside.keys()], page: false, homes }] : [];
  });
  const prices: FindPrices = Object.fromEntries(places.map((place) => {
    const own = listed.find((item) => item.slug === place.slug)!.sales;
    const packed = (home: FindHome, status: "ready" | "off-plan") => packPrices(countPrices(own.filter((sale) => sale.registration === status && (home.id === ANY_VILLA ? sale.property_type === "villa" : `${sale.property_type}-${sale.rooms}` === home.id)).map((sale) => sale.price_aed)));
    return [place.slug, Object.fromEntries(place.homes.filter((home) => home.ready || home.offPlan).map((home) => [home.id, [home.ready ? packed(home, "ready") : 0, home.offPlan ? packed(home, "off-plan") : 0]]))];
  }));
  const villas = new Map(listed.filter((place) => place.page).map(({ slug, sales: own }) => [slug, (["ready", "off-plan"] as const).map((status): VillaSide => {
    const sold = own.filter((sale) => sale.property_type === "villa" && sale.registration === status).map((sale) => sale.price_aed);
    return { count: sold.length, median: sold.length < LOW_SAMPLE_THRESHOLD ? null : Math.round(percentile(inOrder(sold), 0.5)!) };
  }) as [VillaSide, VillaSide]]));
  return { places, prices, villas, arabicNames: new Map(places.map((place) => [place.slug, pages.find((page) => page.slug === place.slug)?.arabicName ?? arabicPlace(place.name)])), subtitles: new Map(pages.map((page) => [page.slug, page.subtitle])) };
}

/** Every price of each home, ready and off-plan, packed (buildingFitRows.ts). A file of its own, loaded once someone sets a minimum price. */
export type FindPrices = Record<string, Record<string, [ready: number[] | 0, offPlan: number[] | 0]>>;

let built: ReturnType<typeof build> | null = null;
/** Built once, then kept. Not for the Cloudflare Worker: it reads every sale. */
const getPlaces = () => (built ??= build().catch((err: unknown) => {
  built = null;
  throw err;
}));

export interface VillaSide { count: number; /** Null with fewer than 10 sales. */ median: number | null }
/** Every villa in each area with a page, ready then off-plan, for the saved places. Like the other prices there, it needs 10 sales, not the finder's 20. */
export const villasByArea = async (): Promise<Map<string, [ready: VillaSide, offPlan: VillaSide]>> => (await getPlaces()).villas;
export const anyVillaName = (language: "en" | "ar") => (language === "ar" ? "فلل بأي عدد من غرف النوم" : "villas, any bedrooms");

export const findPrices = async (): Promise<FindPrices> => (await getPlaces()).prices;

export async function findData(language: "en" | "ar") {
  const { places, arabicNames, subtitles } = await getPlaces();
  if (language === "en") return { meta: await pageMeta(), find: places, offPlanHistory: loadOffPlanHistory() };
  const find = places.map((place): FindPlace => {
    const subtitle = subtitles.get(place.slug);
    return { ...place, name: arabicNames.get(place.slug)!, detail: subtitle ? arabicPlace(subtitle) : null, homes: place.homes.map((home) => ({ ...home, home: home.id === ANY_VILLA ? anyVillaName("ar") : arabicHomes(home.home, false) ?? home.home })) };
  });
  return { meta: await pageMeta(), find, offPlanHistory: loadOffPlanHistory() };
}
