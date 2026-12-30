// Which buildings and projects have a page, and at what address.
//
// A project and its towers are listed separately in the sales data. They share
// one page, the project's, so the same sales never fill two pages.

import { arabicPlace } from "./arabic/names";
import { AREAS } from "./areas";
import { buildingKey, buildingName, buildingSlugIsShared, normalizeName } from "./buildings";
import { COMMUNITIES } from "./communities";
import { query } from "./database";
import { demoPlan } from "./demoPlanner";
import { displayName } from "./displayName";
import { PROJECT_GROUPS } from "./projectGroups";
import type { SaleRecord } from "./sampleData";
import { slugFor } from "./slug";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";
import { isUnusual } from "./unusual";

/** Sales in the last 12 months a building needs for a page. At least 10 must be of one kind of home. */
export const MIN_PAGE_SALES = 30;
/** With this share of its sales inside a larger project, a building is part of that project. */
const PART_SHARE = 0.95;

export type BuildingSale = Pick<SaleRecord, "transaction_id" | "instance_date" | "property_type" | "rooms" | "registration" | "size_sqft" | "price_aed" | "price_per_sqft">;

export interface BuildingPlace {
  key: string;
  slug: string;
  name: string;
  /** The official area. */
  area: string;
  areaName: string;
  sales: BuildingSale[];
  /** Towers of this project with sales of their own, however few. A second name of the project itself has a count of 0. */
  parts: { key: string; name: string; count: number }[];
}

export const areaDisplay = (official: string): string => displayName(official, AREAS.find((area) => area.name === official)?.aliases ?? []);

/** True when the name on its own is read as this building, and nothing else. */
export const readsAs = (text: string, key: string): boolean => {
  const plan = demoPlan(text);
  return plan.status === "ok" && plan.buildings?.length === 1 && plan.buildings[0] === key && plan.areas.length + plan.communities.length === 0;
};

/** The name a question can use, or null when the reader would take it for something else. */
export const askableBuilding = (key: string, name: string, areaName: string): string | null =>
  [name, `${name} in ${areaName}`].find((text) => readsAs(text, key)) ?? null;

const hasEnoughAlike = (sales: BuildingSale[]) => {
  const counts = new Map<string, number>();
  for (const sale of sales) counts.set(`${sale.property_type}|${sale.rooms}`, (counts.get(`${sale.property_type}|${sale.rooms}`) ?? 0) + (sale.rooms === "unknown" ? 0 : 1));
  return Math.max(0, ...counts.values()) >= LOW_SAMPLE_THRESHOLD;
};

export async function loadSales(): Promise<Map<string, BuildingSale[]>> {
  const found = new Map<string, BuildingSale[]>();
  for (const row of await query<{ building: string; data: string }>("SELECT building, data\nFROM building_sales")) {
    const list = found.get(row.building) ?? [];
    for (const [id, date, , , type, rooms, registration, size, price, psf] of JSON.parse(row.data) as [string, string, string, string, string, string, string, number, number, number][]) {
      if (isUnusual(id)) continue;
      list.push({ transaction_id: id, instance_date: date, property_type: type as SaleRecord["property_type"], rooms: rooms as SaleRecord["rooms"], registration: registration as SaleRecord["registration"], size_sqft: size, price_aed: price, price_per_sqft: psf });
    }
    found.set(row.building, list);
  }
  return found;
}

export async function findBuildings(): Promise<BuildingPlace[]> {
  const byArea = new Map<string, { key: string; name: string; sales: BuildingSale[] }[]>();
  for (const [key, sales] of await loadSales()) {
    const area = key.slice(key.indexOf("|") + 1);
    byArea.set(area, [...(byArea.get(area) ?? []), { key, name: buildingName(key), sales }]);
  }
  // A community has an area page already, with the same sales.
  const communities = new Set(COMMUNITIES.flatMap((community) => [community.name, ...community.aliases]).map(normalizeName));
  const places: BuildingPlace[] = [];
  for (const [area, buildings] of byArea) {
    const areaName = areaDisplay(area);
    // Projects before their towers. With the same sales under two names, the one a question understands comes first.
    const ordered = buildings.filter(({ sales }) => sales.length > 0)
      .map((item) => ({ ...item, askable: item.sales.length >= LOW_SAMPLE_THRESHOLD && readsAs(item.name, item.key) }))
      .sort((a, b) => b.sales.length - a.sales.length || Number(b.askable) - Number(a.askable) || a.name.length - b.name.length || a.key.localeCompare(b.key));
    const kept: (BuildingPlace & { ids: Set<string>; page: boolean })[] = [];
    for (const { key, name, sales } of ordered) {
      const whole = kept.find(({ ids }) => sales.filter((sale) => ids.has(sale.transaction_id)).length >= sales.length * PART_SHARE);
      if (whole) {
        // The same building under a second name isn't a tower of its own.
        if (sales.length < whole.sales.length * PART_SHARE) whole.parts.push({ key, name, count: sales.length });
        else whole.parts.push({ key, name, count: 0 });
        continue;
      }
      if (sales.length < LOW_SAMPLE_THRESHOLD) continue;
      const plain = slugFor(name);
      kept.push({
        key, name, area, areaName, sales, parts: [], ids: new Set(sales.map((sale) => sale.transaction_id)),
        slug: buildingSlugIsShared(key) ? `${plain}-${slugFor(areaName)}` : plain,
        page: plain !== "" && sales.length >= MIN_PAGE_SALES && hasEnoughAlike(sales) && !communities.has(normalizeName(name)),
      });
    }
    // Every tower of a project we grouped ourselves is named, however few its sales.
    for (const group of PROJECT_GROUPS.filter((item) => item.area === area)) {
      const whole = kept.find(({ key }) => key === buildingKey(group.name, area));
      const towers = new Set(group.buildings.map(normalizeName));
      if (whole) whole.parts = buildings.filter(({ key }) => towers.has(key.slice(0, key.indexOf("|")))).map(({ key, name, sales }) => ({ key, name, count: sales.length }));
    }
    places.push(...kept.filter(({ page }) => page).map(({ ids: _ids, page: _page, ...place }) => place));
  }
  places.sort((a, b) => b.sales.length - a.sales.length || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  const slugs = new Set(places.map((place) => place.slug));
  if (slugs.size !== places.length) throw new Error("Two building pages have the same address.");
  return places;
}

let found: Promise<BuildingPlace[]> | null = null;
/** Worked out once, then kept. Not for the Cloudflare Worker: it reads every sale. */
export function getBuildings(): Promise<BuildingPlace[]> {
  found ??= findBuildings().catch((err: unknown) => {
    found = null;
    throw err;
  });
  return found;
}

export interface BuildingLink { slug: string; name: string; arabicName: string; /** Where the sales page lists exactly this building's sales. Only known to the Worker. */ salesAt?: [area: string, building: string] }
export const linkTo = ({ slug, name }: { slug: string; name: string }): BuildingLink => ({ slug, name, arabicName: arabicPlace(name) });

/** Building -> the slug and name of its page. A tower leads to its project's page. */
export type BuildingPageIndex = Record<string, [slug: string, name: string, sales?: [area: string, building: string]]>;

export async function buildingPageIndex(): Promise<BuildingPageIndex> {
  return Object.fromEntries((await getBuildings()).flatMap(({ key, slug, name, parts }) => [key, ...parts.map((part) => part.key)].map((item): [string, [string, string]] => [item, [slug, name]])));
}

let index: Promise<BuildingPageIndex> | null = null;
/** The page about a building, if it has one. The Worker gets the index with its bundle (worker/setup.ts). */
export async function buildingPageFor(key: string): Promise<BuildingLink | null> {
  const injected = (globalThis as { __BUILDING_PAGES__?: BuildingPageIndex }).__BUILDING_PAGES__;
  const [slug, name, sales] = (injected ?? await (index ??= buildingPageIndex()))[key] ?? [];
  return slug && name ? { ...linkTo({ slug, name }), ...(sales ? { salesAt: sales } : {}) } : null;
}
