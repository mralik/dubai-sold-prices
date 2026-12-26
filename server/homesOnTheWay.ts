// Off-plan sales in projects that aren't handed over yet, for each area.
//
// The records don't say when a project is finished. A finished one shows up in them,
// though: its homes are sold as ready and rented out. Where both happen, the 5th ready
// sale and the 5th rent usually fall in the same month. So a project counts as
// unfinished until it has 5 of either. Worked out once from the yearly sales and the
// rents (data/homesOnTheWay.ts). It counts sales, not homes: one sold twice counts twice.

import { existsSync, readFileSync } from "node:fs";
import { buildingKey, tidyName } from "./buildings";
import { buildingPageFor } from "./buildingDirectory";
import { arabicPlace } from "./arabic/names";
import { COMMUNITY_DEFINITIONS } from "./communities";
import { DATA_MODE } from "./dataMode";
import { placeKey } from "./history";
import { addMonths } from "./plan";
import { isBlankPlaceName } from "./projectLabel";
import type { SaleRecord } from "./sampleData";

/** Ready sales, or rents, that show a project is finished. */
export const FINISHED_AFTER = 5;
/** Without an off-plan sale for this many months, an unfinished project may have stopped, so it's left out. */
export const QUIET_MONTHS = 24;
/** Fewer sales than this aren't worth a figure. */
export const MIN_ON_THE_WAY = 20;
const TOP_PROJECTS = 5;

export interface WaitingProject { name: string; area: string; sales: number; /** Year of its first off-plan sale. */ launch: number }
export interface OnTheWay {
  sales: number;
  projects: number;
  /** Sales by the year their project was first sold, oldest first. */
  launches: { year: number; sales: number }[];
  top: WaitingProject[];
  /** Homes on yearly rent contracts that started in the last 12 months, for scale. Null without rents. */
  rented: number | null;
}
/** Place ("area:Marsa Dubai") -> its figures. */
export type HomesOnTheWay = Record<string, OnTheWay>;

export type WaitingSale = Pick<SaleRecord, "instance_date" | "area_name_en" | "master_project" | "project_name" | "registration">;

const projectKey = (name: string) => name.trim().toLowerCase();
const push = <V>(map: Map<string, V[]>, key: string, value: V) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };

/** `lastRents` holds the start of each project's 5 latest rents, under its name in lower case. `to` is the last month of the records. */
export function buildHomesOnTheWay(all: WaitingSale[], lastRents: Map<string, string[]>, to: string, rented: (place: string) => number | null): HomesOnTheWay {
  const projects = new Map<string, WaitingSale[]>();
  for (const sale of all) if (!isBlankPlaceName(sale.project_name)) push(projects, projectKey(sale.project_name), sale);

  const active = `${addMonths(to, 1 - QUIET_MONTHS)}-01`;
  const places = new Map<string, Map<string, { launch: string; sales: WaitingSale[] }>>();
  for (const [key, own] of projects) {
    const offPlan = own.filter((sale) => sale.registration === "off-plan");
    if (offPlan.length === 0) continue;
    const dates = offPlan.map((sale) => sale.instance_date).sort();
    const launch = dates[0]!;
    const finished = own.filter((sale) => sale.registration === "ready" && sale.instance_date > launch).length >= FINISHED_AFTER
      || (lastRents.get(key) ?? []).filter((start) => start > launch).length >= FINISHED_AFTER;
    if (finished || dates.at(-1)! < active) continue;
    for (const sale of offPlan) {
      const communities = COMMUNITY_DEFINITIONS.filter((community) => community.values.includes(sale.master_project ?? "") || (community.projects ?? []).includes(sale.project_name));
      for (const place of [placeKey({ kind: "area", name: sale.area_name_en }), ...communities.map(({ name }) => placeKey({ kind: "community", name }))]) {
        if (!places.has(place)) places.set(place, new Map());
        const waiting = places.get(place)!;
        if (!waiting.has(key)) waiting.set(key, { launch, sales: [] });
        waiting.get(key)!.sales.push(sale);
      }
    }
  }

  return Object.fromEntries([...places].sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([place, waiting]): [string, OnTheWay][] => {
    const list = [...waiting].map(([key, { launch, sales }]) => ({ key, name: sales[0]!.project_name.trim(), area: sales[0]!.area_name_en, sales: sales.length, launch: Number(launch.slice(0, 4)) }));
    const total = list.reduce((sum, project) => sum + project.sales, 0);
    if (total < MIN_ON_THE_WAY) return [];
    const years = new Map<number, number>();
    for (const project of list) years.set(project.launch, (years.get(project.launch) ?? 0) + project.sales);
    return [[place, {
      sales: total, projects: list.length,
      launches: [...years].sort(([a], [b]) => a - b).map(([year, sales]) => ({ year, sales })),
      top: list.sort((a, b) => b.sales - a.sales || (a.key < b.key ? -1 : 1)).slice(0, TOP_PROJECTS).map(({ name, area, sales, launch }) => ({ name, area, sales, launch })),
      rented: rented(place),
    }]];
  }));
}

/** Empty until data/homesOnTheWay.ts has run, and with the sample data, which covers too few years. */
export function loadHomesOnTheWay(): HomesOnTheWay {
  const file = new URL("../data/processed/homesOnTheWay.json", import.meta.url);
  return DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as HomesOnTheWay : {};
}

export type OnTheWayFigures = Omit<OnTheWay, "top"> & { top: { name: string; sales: number; launch: number; /** The project's own page, if it has one. */ page: string | null }[] };

/** One place's figures, with names and links for its page. */
export async function onTheWay(place: string, language: "en" | "ar"): Promise<OnTheWayFigures | null> {
  const found = loadHomesOnTheWay()[place];
  if (!found) return null;
  const top = await Promise.all(found.top.map(async ({ name, area, sales, launch }) => ({ name: language === "ar" ? arabicPlace(name) : tidyName(name), sales, launch, page: (await buildingPageFor(buildingKey(name, area)))?.slug ?? null })));
  return { ...found, top };
}
