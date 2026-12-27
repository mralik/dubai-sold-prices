// What one building page needs, like areaData.ts for the area pages.

import { pageMeta } from "./areaData";
import { rentBuyHome } from "./rentOrBuy";
import { buildingStanding } from "./buildingStanding";
import { salesLinks } from "./salesRecords";
import { arabicBuildingPage, buildingList, getBuildingPages } from "./buildingPages";

/** One building, or the whole list when there's no slug. Null when the building has no page. */
export async function buildingData(slug: string | null, language: "en" | "ar") {
  const pages = await getBuildingPages();
  if (slug === null) return { meta: await pageMeta(), buildings: buildingList(pages, language === "ar") };
  const building = pages.find((item) => item.slug === slug);
  return building ? { meta: await pageMeta(), building: language === "ar" ? arabicBuildingPage(building) : building, rentBuy: await rentBuyHome(`building:${building.slug}`), sales: (await salesLinks()).get(building.slug) ?? null, ...await buildingStanding(building.slug, language) } : null;
}
