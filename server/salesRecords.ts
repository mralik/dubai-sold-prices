// Every home sale of the last 12 months, place by place, for the page that lists them (/sales).
//
// Each place is one ready-made file that the browser filters and sorts by itself
// (written by data/cfPages.tsx), so looking around never reads the database.

import { pageMeta } from "./areaData";
import { findPlaces, getAreaPages } from "./areaPages";
import { arabicPlace } from "./arabic/names";
import { buildingPageFor, getBuildings } from "./buildingDirectory";
import { buildingKey, buildingName, canonicalBuilding, tidyName } from "./buildings";
import type { CommercialKind } from "./commercial";
import { getCommercial } from "./commercialData";
import { alsoInArabic } from "./commercialPages";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { isBlankPlaceName } from "./projectLabel";
import { SALE_ROOMS, SALE_TYPES, type AreaName, type SalesFile, type SalesPlace } from "./saleRows";
import type { SaleRecord } from "./sampleData";
import { slugFor } from "./slug";
import { isUnusual } from "./unusual";

type Sale = Pick<SaleRecord, "transaction_id" | "instance_date" | "area_name_en" | "master_project" | "project_name" | "property_type" | "rooms" | "registration" | "size_sqft" | "price_aed" | "price_per_sqft">;

const days = (from: string, date: string) => Math.round((Date.parse(date) - Date.parse(from)) / 86_400_000);

async function fileOf(slug: string, sales: Sale[]): Promise<SalesFile> {
  const from = `${DATA_INFO.from}-01`;
  const file: SalesFile = { slug, from, areas: [], projects: [], sales: [] };
  const areas = new Map<string, number>();
  const projects = new Map<string, number>();
  const sorted = [...sales].sort((a, b) => b.instance_date.localeCompare(a.instance_date) || b.transaction_id.localeCompare(a.transaction_id));
  for (const sale of sorted) {
    let area = areas.get(sale.area_name_en);
    if (area === undefined) {
      area = file.areas.push({ name: sale.area_name_en, arabicName: arabicPlace(sale.area_name_en) }) - 1;
      areas.set(sale.area_name_en, area);
    }
    let project = -1;
    if (!isBlankPlaceName(sale.project_name)) {
      const key = buildingKey(sale.project_name, sale.area_name_en);
      const known = projects.get(key);
      if (known === undefined) {
        const canonical = canonicalBuilding(key);
        const name = tidyName(canonical ? buildingName(canonical) : sale.project_name);
        const page = await buildingPageFor(key);
        project = file.projects.push({ slug: slugFor(name), name, arabicName: arabicPlace(name), ...(page ? { page: page.slug } : {}) }) - 1;
        projects.set(key, project);
      } else project = known;
    }
    file.sales.push([
      sale.transaction_id, days(from, sale.instance_date), area, project, SALE_TYPES.indexOf(sale.property_type), SALE_ROOMS.indexOf(sale.rooms),
      sale.registration === "off-plan" ? 1 : 0, sale.size_sqft, sale.price_aed, Math.round(sale.price_per_sqft * 100) / 100, isUnusual(sale.transaction_id) ? 1 : 0,
    ]);
  }
  return file;
}

interface Built { places: (Omit<SalesPlace, "name"> & { name: string; arabicName: string })[]; sales: Map<string, Sale[]> }

async function build(): Promise<Built> {
  const all = await query<Sale>("SELECT transaction_id, instance_date, area_name_en, master_project, project_name, property_type, rooms, registration, size_sqft, price_aed, price_per_sqft\nFROM sales");
  const pages = new Map((await getAreaPages()).map((page) => [`${page.kind}:${page.place}`, page]));
  const places: Built["places"] = [];
  const sales = new Map<string, Sale[]>();
  // The same places as the area pages, and the ones with too few sales for a page.
  for (const place of findPlaces(all)) {
    const page = pages.get(`${place.kind}:${place.place}`);
    const id = page?.slug ?? slugFor(place.name);
    if (place.sales.length === 0) continue;
    if (sales.has(id)) throw new Error(`Two places on the sales page have the same address: ${id}.`);
    sales.set(id, place.sales as Sale[]);
    places.push({ id, name: page?.name ?? place.name, arabicName: page?.arabicName ?? arabicPlace(place.name), within: page?.fullName ?? null, sales: place.sales.filter((sale) => !isUnusual(sale.transaction_id)).length, page: page !== undefined });
  }
  return { places, sales };
}

let built: Promise<Built> | null = null;
/** Worked out once, then kept. Not for the Cloudflare Worker: it reads every sale. */
const getBuilt = () => (built ??= build().catch((err: unknown) => {
  built = null;
  throw err;
}));

export const salesSlugs = async (): Promise<string[]> => (await getBuilt()).places.map((place) => place.id);

const files = new Map<string, Promise<SalesFile>>();
/** Null when there's no such place. */
export async function salesFile(slug: string): Promise<SalesFile | null> {
  const sales = (await getBuilt()).sales.get(slug);
  if (!sales) return null;
  if (!files.has(slug)) files.set(slug, fileOf(slug, sales));
  return files.get(slug)!;
}

type Named = { id: string; name: string; arabicName: string };
/** The areas of `all` that aren't in `here`, so a page can name an area it has no sales in. */
const missingFrom = (here: Named[], all: Named[], language: "en" | "ar"): AreaName[] => {
  const ids = new Set(here.map(({ id }) => id));
  return [...new Map(all.filter(({ id }) => !ids.has(id)).map(({ id, name, arabicName }) => [id, { id, name: language === "ar" ? arabicName : name }])).values()];
};

/** The page itself: the places to choose from, most sales first. */
export async function salesData(language: "en" | "ar") {
  const { places } = await getBuilt(), commercial = (await getCommercial()).places;
  return {
    meta: await pageMeta(), salesPlaces: places.map(({ arabicName, ...place }): SalesPlace => ({ ...place, name: language === "ar" ? arabicName : place.name })),
    elsewhere: missingFrom(places, [...commercial.office, ...commercial.shop], language),
  };
}

/** /commercial/sales: the places to choose from, most sales first. */
export async function commercialSalesData(language: "en" | "ar") {
  const { places } = await getCommercial();
  const inLanguage = (kind: CommercialKind): SalesPlace[] => places[kind].map(({ arabicName, ...place }) => ({ ...place, name: language === "ar" ? arabicName : place.name, ...(language === "ar" && { arabicWithin: alsoInArabic({ name: arabicName, fullName: place.within, subtitle: null }).fullName }) }));
  return { meta: await pageMeta(), commercialSales: { office: inLanguage("office"), shop: inLanguage("shop") }, elsewhere: missingFrom([...places.office, ...places.shop], (await getBuilt()).places, language) };
}

let links: Promise<Map<string, [area: string, building: string]>> | null = null;
/**
 * A building's page -> where the sales page lists it, if that shows exactly the sales its own page counts.
 * A tower inside a larger project isn't there: the records name only the project.
 */
export function salesLinks(): Promise<Map<string, [area: string, building: string]>> {
  return (links ??= findLinks().catch((err: unknown) => {
    links = null;
    throw err;
  }));
}

/** For each building on the sales page: the places that list it, and the sales they show. */
export async function salesListings(): Promise<{ area: string; slug: string; page?: string; ids: string[] }[]> {
  const result: { area: string; slug: string; page?: string; ids: string[] }[] = [];
  for (const area of await salesSlugs()) {
    const file = (await salesFile(area))!;
    const listed = new Map<string, string[]>();
    for (const sale of file.sales) {
      const slug = file.projects[sale[3]]?.slug;
      if (slug && !sale[10]) {
        const ids = listed.get(slug);
        if (ids) ids.push(sale[0]);
        else listed.set(slug, [sale[0]]);
      }
    }
    for (const { slug, page } of file.projects) result.push({ area, slug, ...(page ? { page } : {}), ids: listed.get(slug) ?? [] });
  }
  return result;
}

async function findLinks() {
  const expected = new Map((await getBuildings()).map((building) => [building.slug, new Set(building.sales.map((sale) => sale.transaction_id))]));
  const result = new Map<string, [string, string]>();
  for (const { area, slug, page, ids: here } of await salesListings()) {
    const ids = page && !result.has(page) ? expected.get(page) : undefined;
    if (ids && here.length === ids.size && here.every((id) => ids.has(id))) result.set(page!, [area, slug]);
  }
  return result;
}
