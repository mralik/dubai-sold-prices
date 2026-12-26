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
import { getAreaPages, type AreaPage } from "./areaPages";
import { COMMUNITIES } from "./communities";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { placeKey } from "./history";
import { loadHomesOnTheWay, type HomesOnTheWay, type OnTheWay } from "./homesOnTheWay";
import { loadOffPlanHistory } from "./offPlanHistory";
import { loadPriceChanges, type PriceChanges } from "./priceChange";
import { grossYield, RECENT, type RentPlace } from "./rents";
import type { SaleRecord } from "./sampleData";
import { isUnusual } from "./unusual";

/** Points kept from the lowest price to the highest. */
const POINTS = 21;
/** Fewer deals than this are too few to put an area on a shortlist. */
export const MIN_DEALS = 20;

export interface FindSide { count: number; median: number; /** Median size in sq ft. */ size: number; /** From the lowest to the highest, evenly spaced. */ points: number[] }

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

export interface FindPlace { slug: string; name: string; /** The long form of a short name, or what an official area mostly holds. */ detail: string | null; sales: number; offPlan: number; /** Off-plan sales not handed over yet, and yearly rent contracts for scale. */ onTheWay: Pick<OnTheWay, "sales" | "rented"> | null; /** Places that share sales with this one. */ overlaps: string[]; homes: FindHome[] }

type FindSale = Pick<SaleRecord, "transaction_id" | "area_name_en" | "master_project" | "project_name" | "property_type" | "rooms" | "registration" | "price_aed" | "size_sqft">;

const inOrder = (values: number[]) => [...values].sort((a, b) => a - b);

export function spreadOf(values: number[], points = POINTS): number[] {
  const sorted = inOrder(values);
  return Array.from({ length: points }, (_, i) => Math.round(percentile(sorted, i / (points - 1))!));
}

function sideFrom(sales: FindSale[]): FindSide | null {
  if (sales.length < MIN_DEALS) return null;
  const prices = sales.map((sale) => sale.price_aed);
  return { count: sales.length, median: Math.round(percentile(inOrder(prices), 0.5)!), size: Math.round(percentile(inOrder(sales.map((sale) => sale.size_sqft)), 0.5)!), points: spreadOf(prices) };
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

function placeFrom(page: AreaPage, sales: FindSale[], rents: RentPlace | undefined, changes: PriceChanges, waiting: HomesOnTheWay, overlaps: string[]): FindPlace {
  const found = waiting[placeKey({ kind: page.kind, name: page.place })];
  return {
    slug: page.slug, name: page.name, detail: page.fullName ?? page.subtitle, sales: page.sales, offPlan: page.offPlan, onTheWay: found ? { sales: found.sales, rented: found.rented } : null, overlaps,
    homes: page.homes.flatMap(({ type, rooms, home }) => {
      const alike = sales.filter((sale) => sale.property_type === type && sale.rooms === rooms);
      const offPlan = alike.filter((sale) => sale.registration === "off-plan");
      const found: FindHome = {
        id: `${type}-${rooms}`, home,
        ready: sideFrom(alike.filter((sale) => sale.registration === "ready")), offPlan: sideFrom(offPlan),
        rent: rentFrom(rents, `${type}|${rooms}|new`),
        yield: page.rent?.rows.find((row) => row.type === type && row.rooms === rooms)?.yield ?? null,
        offPlanYield: offPlanYield(offPlan, rents, `${type}|${rooms}`),
        change: changes[`${page.kind}:${page.place}`]?.[`${type}:${rooms}`]?.change ?? null,
      };
      return found.ready || found.offPlan || found.rent ? [found] : [];
    }),
  };
}

async function build() {
  const pages = await getAreaPages();
  const sales = (await query<FindSale>("SELECT transaction_id, area_name_en, master_project, project_name, property_type, rooms, registration, price_aed, size_sqft\nFROM sales")).filter((sale) => !isUnusual(sale.transaction_id));
  const rows = DATA_INFO.rents ? await query<{ place: string; data: string }>("SELECT place, data FROM rent_figures") : [];
  const rents = new Map(rows.map((row) => [row.place, JSON.parse(row.data) as RentPlace]));
  const changes = await loadPriceChanges();
  const waiting = loadHomesOnTheWay();
  const places = pages.map((page) => {
    const community = page.kind === "community" ? COMMUNITIES.find((item) => item.name === page.place) : undefined;
    const own = sales.filter((sale) => (community ? community.values.includes(sale.master_project ?? "") || (community.projects ?? []).includes(sale.project_name) : sale.area_name_en === page.place));
    const overlaps = [...page.inside.map((item) => item.slug), ...pages.filter((other) => other.inside.some((item) => item.slug === page.slug)).map((other) => other.slug)];
    return placeFrom(page, own, rents.get(placeKey({ kind: page.kind, name: page.place })), changes, waiting, overlaps);
  });
  return { places, arabicNames: new Map(pages.map((page) => [page.slug, page.arabicName])), subtitles: new Map(pages.map((page) => [page.slug, page.subtitle])) };
}

let built: ReturnType<typeof build> | null = null;
/** Built once, then kept. Not for the Cloudflare Worker: it reads every sale. */
const getPlaces = () => (built ??= build().catch((err: unknown) => {
  built = null;
  throw err;
}));

export async function findData(language: "en" | "ar") {
  const { places, arabicNames, subtitles } = await getPlaces();
  if (language === "en") return { meta: await pageMeta(), find: places, offPlanHistory: loadOffPlanHistory() };
  const find = places.map((place): FindPlace => {
    const subtitle = subtitles.get(place.slug);
    return { ...place, name: arabicNames.get(place.slug)!, detail: subtitle ? arabicPlace(subtitle) : null, homes: place.homes.map((home) => ({ ...home, home: arabicHomes(home.home, false) ?? home.home })) };
  });
  return { meta: await pageMeta(), find, offPlanHistory: loadOffPlanHistory() };
}
