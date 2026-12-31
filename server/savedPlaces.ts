// The key figures of every area and building with a page, for the page of saved places. They're
// the rows of the two lists, with the prices of each kind of home. One file for each language has them all, so the browser picks the
// saved ones itself (see web/src/saved.ts).

import { pageMeta } from "./areaData";
import { arabicHomes } from "./arabic/homes";
import { arabicAreaList, areaList, getAreaPages, type AreaListRow, type AreaPage } from "./areaPages";
import { ANY_VILLA } from "./buildingFitRows";
import { buildingList, getBuildingPages } from "./buildingPages";
import { anyVillaName, villasByArea } from "./findArea";

/** Median prices of ready and off-plan sales, null with fewer than 10, the gross yield of ready homes, and the number of ready and off-plan sales. */
export type HomeFigures = [ready: number | null, offPlan: number | null, grossYield: number | null, readySales: number, offPlanSales: number];
export interface SavedRow extends Omit<AreaListRow, "arabicName"> {
  /** Every kind of home with a price, for places saved for one of them. */
  homes: Record<string, HomeFigures>;
}
export interface SavedPlaces { areas: SavedRow[]; buildings: SavedRow[]; /** "apartment-1" is "1-bed apartments". */ names: Record<string, string> }

export async function savedPlaces(language: "en" | "ar"): Promise<SavedPlaces> {
  const [areaPages, buildingPages] = [await getAreaPages(), await getBuildingPages()];
  const areas = areaList(areaPages);
  const names: Record<string, string> = {};
  const homesOf = ({ homes, rent }: Pick<AreaPage, "homes" | "rent">) => Object.fromEntries(homes.flatMap(({ type, rooms, home, ready, offPlan }): [string, HomeFigures][] => {
    if (ready.median === null && offPlan.median === null) return [];
    const id = `${type}-${rooms}`;
    names[id] ??= language === "ar" ? arabicHomes(home, false) ?? home : home;
    return [[id, [ready.median, offPlan.median, rent?.rows.find((row) => row.type === type && row.rooms === rooms)?.yield ?? null, ready.count, offPlan.count]]];
  }));
  // Every villa together, as in the finder. It has no yield: that needs the same bedrooms on both sides.
  const allVillas = await villasByArea();
  const villasOf = (slug: string): Record<string, HomeFigures> => {
    const [ready, offPlan] = allVillas.get(slug) ?? [];
    if (!ready || !offPlan || (ready.median === null && offPlan.median === null)) return {};
    names[ANY_VILLA] ??= anyVillaName(language);
    return { [ANY_VILLA]: [ready.median, offPlan.median, null, ready.count, offPlan.count] };
  };
  return {
    areas: (language === "ar" ? arabicAreaList(areas) : areas).map(({ arabicName: _name, ...row }, i) => ({ ...row, homes: { ...homesOf(areaPages[i]!), ...villasOf(areaPages[i]!.slug) } })),
    buildings: buildingList(buildingPages, language === "ar").map((row, i) => ({ ...row, homes: homesOf(buildingPages[i]!) })),
    names,
  };
}

export const savedData = async () => ({ meta: await pageMeta(), saved: true as const });
