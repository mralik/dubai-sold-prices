// A page for each of the busiest buildings and projects: /buildings/princess-tower,
// or /ar/buildings/princess-tower in Arabic. Made in advance like the area pages.

import { getAreaPages, homesFrom, latestFirst, medianOf, sideOf, trendsFor, type AreaHome, type AreaLink, type AreaListRow, type AreaPage } from "./areaPages";
import { arabicHomes } from "./arabic/homes";
import { hasArabic } from "./arabic/letters";
import { arabicPlace, knownNames } from "./arabic/names";
import { arabicHome, arabicLink, arabicQuestion, arabicRent, arabicTrends } from "./areaPages";
import { askableBuilding, getBuildings, linkTo, readsAs, type BuildingLink, type BuildingPlace, type BuildingSale } from "./buildingDirectory";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import type { ResolvedPlace } from "./placeLabels";
import type { QueryPlan } from "./plan";
import { isProjectGroup } from "./projectGroups";
import { loadBuildingHomes, salesPer100 } from "./buildingHomes";
import type { HomesFigures } from "./homeCounts";
import { officialProject, type OfficialFigures } from "./officialProjects";
import { serviceCharge } from "./serviceCharges";
import { formatAsking, priceQuestion } from "./priceCheck";
import { rentsForSales } from "./rents";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";
import { isUnusual } from "./unusual";

const LATEST_SALES = 10;
const MAX_OTHERS = 8;

/** Price per sq ft here and in the rest of the area, for the same kind of home and the same side of the market. */
export interface AreaComparison { home: string; registration: "ready" | "off-plan"; here: number; hereSales: number; area: number; areaSales: number }

export interface BuildingPage extends BuildingLink {
  areaName: string;
  arabicAreaName: string;
  /** The area's own page. */
  areaPage: AreaLink | null;
  official: string | null;
  /** The Land Department's record of its project, when it has exactly one. */
  project: OfficialFigures | null;
  /** The approved service charge, when the official list has a clear one. */
  service: ReturnType<typeof serviceCharge>;
  period: { from: string; to: string };
  sales: number;
  offPlan: number;
  ready: number;
  homes: AreaHome[];
  otherSales: number;
  main: AreaHome | null;
  mainYield: number | null;
  /** The number of homes by bedrooms, and sales per 100 homes. Null when the registers don't agree. */
  stock: HomesFigures | null;
  comparison: AreaComparison | null;
  latest: Pick<BuildingSale, "transaction_id" | "instance_date" | "property_type" | "rooms" | "registration" | "size_sqft" | "price_aed" | "price_per_sqft">[];
  trends: AreaPage["trends"];
  rent: AreaPage["rent"];
  /** Its towers, with a question that opens the sales of each, and the name people use when it isn't the official one. */
  parts: { name: string; count: number; ask?: string; known?: string }[];
  /** True when the official records don't name the project, and we grouped its towers (server/projectGroups.ts). */
  grouped?: true;
  /** Buildings in the same area with the closest price per sq ft for the same home. */
  others: BuildingLink[];
  questions: string[];
}

const alike = (sale: Pick<BuildingSale, "property_type" | "rooms">, home: Pick<AreaHome, "type" | "rooms">) => sale.property_type === home.type && sale.rooms === home.rooms;
/** How far apart two homes' prices per sq ft are, ready with ready or off-plan with off-plan. The kind sold most here comes first. */
export function priceGap(own: AreaHome | null, other: AreaHome | null): number {
  if (!own || !other) return 9;
  const kinds = own.offPlan.count > own.ready.count ? (["offPlan", "ready"] as const) : (["ready", "offPlan"] as const);
  const kind = kinds.find((item) => own[item].psf && other[item].psf);
  return kind ? Math.abs(Math.log(other[kind].psf! / own[kind].psf!)) : 9;
}

const psf = (sales: { price_per_sqft: number }[]) => medianOf(sales.map((sale) => sale.price_per_sqft));

const planFor = (key: string, type: string, rooms: string): QueryPlan => ({
  status: "ok", unsupportedReason: "", areas: [], communities: [], buildings: [key],
  propertyType: type as QueryPlan["propertyType"], rooms: rooms as QueryPlan["rooms"], registration: "any",
  dateFrom: DATA_INFO.from, dateTo: DATA_INFO.to, metric: "median_price", groupBy: "none",
});

type AreaSale = Pick<BuildingSale, "transaction_id" | "property_type" | "rooms" | "registration" | "price_per_sqft"> & { area_name_en: string };

function compare(place: BuildingPlace, main: AreaHome | null, inArea: AreaSale[]): AreaComparison | null {
  if (!main) return null;
  const registration = main.ready.count >= main.offPlan.count ? "ready" as const : "off-plan" as const;
  const fits = (sale: Pick<BuildingSale, "property_type" | "rooms" | "registration">) => alike(sale, main) && sale.registration === registration;
  const own = new Set(place.sales.map((sale) => sale.transaction_id));
  const here = place.sales.filter(fits);
  const rest = inArea.filter((sale) => fits(sale) && !own.has(sale.transaction_id));
  if (here.length < LOW_SAMPLE_THRESHOLD || rest.length < LOW_SAMPLE_THRESHOLD) return null;
  return { home: main.home, registration, here: psf(here), hereSales: here.length, area: psf(rest), areaSales: rest.length };
}

function questionsFor(place: BuildingPlace, ask: string | null, main: AreaHome | null, hasYield: boolean, newRent: number | null): string[] {
  if (!main || !ask) return [];
  const one = main.home.replace(/s$/, "");
  return [
    priceQuestion(main, ask),
    ...(newRent ? [`Is ${formatAsking(Math.round(newRent))} a fair rent for a ${one} in ${ask}?`] : []),
    ...(hasYield ? [`Rental yield for ${main.home} in ${ask}`] : []),
    `${ask} prices month by month`,
  ].filter((text) => readsAs(text, place.key));
}

/** Numbered towers by their number, as people look for them. Others with the most sales first. */
export function inOrder<Part extends { name: string; count: number }>(parts: Part[], area: string): Part[] {
  const label = (part: Part) => knownNames(part.name, area)?.[0] ?? part.name;
  const numbered = parts.every((part) => /\d/.test(label(part)));
  return [...parts].sort((a, b) => (numbered ? label(a).localeCompare(label(b), "en", { numeric: true, sensitivity: "base", ignorePunctuation: true }) : 0) || b.count - a.count);
}

/** Buildings needed before one is compared with the middle of them. */
const MIN_COMPARED = 20;

function stockOf(key: string, ready: number): HomesFigures | null {
  const all = loadBuildingHomes();
  const own = all?.buildings[key];
  if (!all || !own) return null;
  return { ...own, asOf: all.asOf < all.villasAsOf ? all.asOf : all.villasAsOf, per100: salesPer100(own, officialProject(key), ready, DATA_INFO.to.slice(0, 7)), usual: null };
}

export async function buildBuildingPages(): Promise<BuildingPage[]> {
  const [places, areaPages] = await Promise.all([getBuildings(), getAreaPages()]);
  const inArea = new Map<string, AreaSale[]>();
  for (const sale of await query<AreaSale>("SELECT transaction_id, area_name_en, property_type, rooms, registration, price_per_sqft\nFROM sales")) {
    if (isUnusual(sale.transaction_id)) continue;
    const list = inArea.get(sale.area_name_en);
    if (list) list.push(sale);
    else inArea.set(sale.area_name_en, [sale]);
  }
  const areaPageOf = (official: string): AreaLink | null => {
    const page = areaPages.find((item) => item.kind === "area" && item.place === official) ?? areaPages.find((item) => item.kind === "community" && item.official.length === 1 && item.official[0] === official && !item.parent);
    return page ? { slug: page.slug, name: page.name, arabicName: page.arabicName } : null;
  };
  const pages: (BuildingPage & { area: string })[] = [];
  for (const place of places) {
    const ask = askableBuilding(place.key, place.name, place.areaName);
    const homes = homesFrom(place.sales, (home) => {
      const text = ask && `${home} in ${ask}`;
      return text && readsAs(text, place.key) ? text : null;
    }, ask ? { name: ask, fits: (text) => readsAs(text, place.key) } : null);
    const [main = null] = [...homes].sort((a, b) => b.all.count - a.all.count);
    const resolved: ResolvedPlace = { kind: "building", name: place.key, label: place.name, index: 0, values: [place.key] };
    const rent = await rentsForSales(planFor(place.key, "any", "any"), [resolved]);
    const mainRent = rent?.rows.find((row) => row.type === main?.type && row.rooms === main.rooms);
    const offPlan = sideOf(place.sales.filter((sale) => sale.registration === "off-plan")).count;
    const areaPage = areaPageOf(place.area);
    const grouped = isProjectGroup(place.name, place.area);
    pages.push({
      ...linkTo(place), area: place.area,
      areaName: areaPage?.name ?? place.areaName, arabicAreaName: areaPage?.arabicName ?? arabicPlace(place.areaName), areaPage,
      official: place.area === (areaPage?.name ?? place.areaName) ? null : place.area,
      project: officialProject(place.key),
      service: serviceCharge(place.key, place.sales.map((sale) => sale.property_type)),
      period: { from: DATA_INFO.from, to: DATA_INFO.to },
      sales: place.sales.length, offPlan, ready: place.sales.length - offPlan,
      homes, otherSales: place.sales.length - homes.reduce((sum, home) => sum + home.all.count, 0),
      main, mainYield: mainRent?.yield ?? null, comparison: compare(place, main, inArea.get(place.area) ?? []),
      latest: latestFirst(place.sales).slice(0, LATEST_SALES),
      trends: await trendsFor(homes, (home) => planFor(place.key, home.type, home.rooms), resolved),
      rent, parts: inOrder(place.parts.filter((part) => part.count > 0), place.area).map(({ key, name, count }) => {
        const question = askableBuilding(key, name, place.areaName);
        const known = knownNames(name, place.area)?.[0];
        return { name, count, ...(question ? { ask: question } : {}), ...(known ? { known } : {}) };
      }),
      ...(grouped ? { grouped: true as const } : {}),
      stock: stockOf(place.key, place.sales.length - offPlan),
      others: [], questions: questionsFor(place, ask, main, mainRent?.yield != null, mainRent?.new.rent ?? null),
    });
  }
  const rates = pages.flatMap((page) => page.stock?.per100 ?? []);
  const usual = rates.length >= MIN_COMPARED ? { per100: Math.round(medianOf(rates)! * 10) / 10, buildings: rates.length } : null;
  return pages.map(({ area, ...page }) => ({
    ...page, stock: page.stock?.per100 != null ? { ...page.stock, usual } : page.stock,
    others: pages.filter((other) => other.area === area && other.slug !== page.slug)
      .map((other) => ({ other, same: other.main?.type === page.main?.type && other.main?.rooms === page.main?.rooms, gap: priceGap(page.main, other.main) }))
      .sort((a, b) => Number(b.same) - Number(a.same) || a.gap - b.gap).slice(0, MAX_OTHERS)
      .map(({ other: { slug, name, arabicName } }) => ({ slug, name, arabicName })),
  }));
}

let built: Promise<BuildingPage[]> | null = null;
/** Built once, then kept. Not for the Cloudflare Worker. */
export function getBuildingPages(): Promise<BuildingPage[]> {
  built ??= buildBuildingPages().catch((err: unknown) => {
    built = null;
    throw err;
  });
  return built;
}

/** The list of buildings has the same columns as the list of areas. */
export const buildingList = (pages: BuildingPage[], arabic: boolean): Omit<AreaListRow, "arabicName">[] => pages.map(({ slug, name, arabicName, areaName, arabicAreaName, sales, main, mainYield }) => ({
  slug, name: arabic ? arabicName : name, fullName: null, subtitle: arabic ? arabicAreaName : areaName, sales,
  home: main && (arabic ? arabicHomes(main.home, false) ?? main.home : main.home), ready: main?.ready.median ?? null, offPlan: main?.offPlan.median ?? null, yield: mainYield,
}));

/** A page in Arabic, with the same figures. Names without an Arabic form stay in English. */
export function arabicBuildingPage(page: BuildingPage): BuildingPage {
  return {
    ...page,
    name: page.arabicName, areaName: page.arabicAreaName, areaPage: page.areaPage && arabicLink(page.areaPage), official: page.official && arabicPlace(page.official),
    homes: page.homes.map(arabicHome), main: page.main && arabicHome(page.main),
    comparison: page.comparison && { ...page.comparison, home: arabicHomes(page.comparison.home, false) ?? page.comparison.home },
    trends: arabicTrends(page.trends), rent: arabicRent(page.rent),
    parts: page.parts.map(({ name, count, ask, known }) => ({
      name: arabicPlace(name), count, ...(ask ? { ask: [arabicQuestion(ask)].find(hasArabic) ?? ask } : {}), ...(known ? { known: knownNames(name, page.official ?? page.areaName)?.[1] ?? known } : {}),
    })), others: page.others.map(arabicLink),
    questions: page.questions.map(arabicQuestion).filter(hasArabic),
  };
}
