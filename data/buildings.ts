// Builds the per-building files from the history import (data/history.ts runs this):
//   data/processed/buildings.index.json   names and areas, most sales first
//   data/processed/buildings.json         recent sales and yearly figures per building
// Unusual sales stay in the recent list, so the app can show them, but not in the yearly figures.

import { rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { groupByBuilding, type BuildingData } from "../server/buildings";
import { summarizePlace, type PlaceHistory } from "../server/history";
import type { SaleRecord } from "../server/sampleData";

export type BuildingFile = Pick<BuildingData, "sales"> & { history: Record<string, PlaceHistory> };

async function save(name: string, data: unknown): Promise<void> {
  const out = resolve("data/processed", name);
  await writeFile(`${out}.tmp`, JSON.stringify(data), "utf8");
  await rename(`${out}.tmp`, out);
}

export async function writeBuildingFiles(sales: (SaleRecord & { building_name: string })[], recentFrom: string, unusual: Set<string>): Promise<number> {
  const { index, sales: recent, all } = groupByBuilding(sales, recentFrom);
  const history = Object.fromEntries([...all].map(([key, list]) => [key, summarizePlace(list.filter((sale) => !unusual.has(sale.transaction_id)))]));
  await save("buildings.json", { sales: recent, history } satisfies BuildingFile);
  await save("buildings.index.json", index);
  return index.length;
}
