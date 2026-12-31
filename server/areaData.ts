// What one area page needs: its figures, and the coverage shown in the header and footer.

import app from "./app";
import { areaHomes } from "./areaHomes";
import { areaMap, MAP_SLUG } from "./areaMap";
import { areaSpot } from "./areaSpot";
import { areaStanding } from "./areaStanding";
import { onTheWay } from "./homesOnTheWay";
import { mortgagesIn } from "./mortgages";
import { commercialPagesAt } from "./commercialData";
import { placeKey } from "./history";
import { loadOffPlanHistory } from "./offPlanHistory";
import { loadPriceChanges } from "./priceChange";
import { rentBuyHome } from "./rentOrBuy";
import { arabicAreaList, arabicAreaPage, areaList, getAreaPages } from "./areaPages";

let meta: Promise<Record<string, unknown>> | null = null;
/** /api/meta without the long lists, which these pages don't use. */
export const pageMeta = () => (meta ??= Promise.resolve(app.request("/api/meta")).then(async (response) => {
  const { areas: _areas, examples: _examples, arabicExamples: _arabic, areaPages: _pages, ...rest } = await response.json() as Record<string, unknown>;
  return rest;
}));

/** One area, the map, or the whole list when there's no slug. Null when the area has no page. */
export async function areaData(slug: string | null, language: "en" | "ar") {
  const pages = await getAreaPages();
  if (slug === null) return { meta: await pageMeta(), rows: language === "ar" ? arabicAreaList(areaList(pages)) : areaList(pages) };
  if (slug === MAP_SLUG) return { meta: await pageMeta(), map: areaMap(pages, language, await loadPriceChanges()) };
  const page = pages.find((item) => item.slug === slug);
  if (!page) return null;
  const place = placeKey({ kind: page.kind, name: page.place });
  return { spot: areaSpot(page, pages, language), mortgages: mortgagesIn(place), homes: areaHomes(place), commercial: await commercialPagesAt(place), onTheWay: await onTheWay(place, language), wait: loadOffPlanHistory()?.wait ?? null, meta: await pageMeta(), page: language === "ar" ? arabicAreaPage(page) : page, rentBuy: await rentBuyHome(`area:${page.slug}`), standing: areaStanding(page, pages, await loadPriceChanges(), language) };
}
