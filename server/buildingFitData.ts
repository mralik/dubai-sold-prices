// Prepares what each building's page says about prices, for lists of buildings that fit a
// budget (buildingFits.ts and the page that finds areas). It reads every sale, so it runs
// when the data is prepared, never on a visit.

import { percentile } from "./aggregate";
import { getAreaPages } from "./areaPages";
import { askableBuilding, getBuildings } from "./buildingDirectory";
import { countPrices, packFits, type FitArea, type FitBuilding, type FitHome, type FitSide, type PackedFits } from "./buildingFitRows";
import { getBuildingPages } from "./buildingPages";
import { COMMUNITIES } from "./communities";
import { query } from "./database";
import type { SaleRecord } from "./sampleData";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

type FitSale = Pick<SaleRecord, "price_aed" | "size_sqft">;
const middle = (values: number[]) => Math.round(percentile([...values].sort((a, b) => a - b), 0.5)!);

function sideFrom(sales: FitSale[]): FitSide | null {
  if (sales.length < LOW_SAMPLE_THRESHOLD) return null;
  const prices = sales.map((sale) => sale.price_aed);
  return { count: sales.length, median: middle(prices), size: middle(sales.map((sale) => sale.size_sqft)), prices: countPrices(prices) };
}

export async function findFits(): Promise<FitBuilding[]> {
  const places = new Map((await getBuildings()).map((place) => [place.slug, place]));
  const areaPages = await getAreaPages();
  const areaOf = (kind: "area" | "community", place: string): FitArea | null => {
    const page = areaPages.find((item) => item.kind === kind && item.place === place);
    return page ? { place: `${kind}:${place}`, slug: page.slug, name: page.name, arabicName: page.arabicName } : null;
  };
  // The sales of each community, to tell which buildings are in it.
  const inCommunity = new Map<string, string>();
  for (const sale of await query<Pick<SaleRecord, "transaction_id" | "master_project" | "project_name">>("SELECT transaction_id, master_project, project_name\nFROM sales")) {
    const community = COMMUNITIES.find((item) => item.values.includes(sale.master_project ?? "") || (item.projects ?? []).includes(sale.project_name));
    if (community) inCommunity.set(sale.transaction_id, community.name);
  }
  return (await getBuildingPages()).flatMap((page): FitBuilding[] => {
    const place = places.get(page.slug)!;
    const ask = askableBuilding(place.key, place.name, place.areaName);
    if (!ask) return [];
    const homes = page.homes.flatMap(({ type, rooms }): FitHome[] => {
      const alike = place.sales.filter((sale) => sale.property_type === type && sale.rooms === rooms);
      const [ready, offPlan] = (["ready", "off-plan"] as const).map((status) => sideFrom(alike.filter((sale) => sale.registration === status)));
      const row = page.rent?.rows.find((item) => item.type === type && item.rooms === rooms);
      return ready || offPlan ? [{ id: `${type}-${rooms}`, ready: ready!, offPlan: offPlan!, yield: ready ? row?.yield ?? null : null }] : [];
    });
    if (homes.length === 0) return [];
    const communities = COMMUNITIES.filter(({ name }) => place.sales.filter((sale) => inCommunity.get(sale.transaction_id) === name).length > place.sales.length / 2);
    const areas = [areaOf("area", place.area) ?? { place: `area:${place.area}`, slug: "", name: page.areaName, arabicName: page.arabicAreaName }, ...communities.flatMap(({ name }) => areaOf("community", name) ?? [])];
    return [{ slug: page.slug, name: page.name, arabicName: page.arabicName, ask, sales: page.sales, areas, service: page.service && { rate: page.service.rate, year: page.service.year, type: page.service.type }, homes, main: homes.find((home) => home.id === `${page.main?.type}-${page.main?.rooms}`)?.id ?? null }];
  });
}

let packed: Promise<PackedFits> | null = null;
/** Worked out once, then kept. */
export const packedFits = (): Promise<PackedFits> => (packed ??= findFits().then(packFits).catch((err: unknown) => {
  packed = null;
  throw err;
}));
