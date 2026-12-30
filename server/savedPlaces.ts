// The key figures of every area and building with a page, for the page of saved places. They're
// the rows of the two lists. One file for each language has them all, so the browser picks the
// saved ones itself (see web/src/saved.ts).

import { pageMeta } from "./areaData";
import { arabicAreaList, areaList, getAreaPages, type AreaListRow } from "./areaPages";
import { buildingList, getBuildingPages } from "./buildingPages";

export type SavedRow = Omit<AreaListRow, "arabicName">;
export interface SavedPlaces { areas: SavedRow[]; buildings: SavedRow[] }

export async function savedPlaces(language: "en" | "ar"): Promise<SavedPlaces> {
  const areas = areaList(await getAreaPages());
  return {
    areas: (language === "ar" ? arabicAreaList(areas) : areas).map(({ arabicName: _name, ...row }) => row),
    buildings: buildingList(await getBuildingPages(), language === "ar"),
  };
}

export const savedData = async () => ({ meta: await pageMeta(), saved: true as const });
