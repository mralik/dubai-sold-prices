// Off-plan sales in projects that aren't handed over yet, for each area.
//
// Whether a project is finished comes from the Land Department's project register
// (data/projects.ts), with its progress and planned end date. A few projects aren't in
// it. The sales and rents show those as finished once homes are sold as ready and rented
// out, so they count as unfinished until they have 5 of either. This agreed with the
// register for 98% of projects in December 2026. Worked out once from the yearly sales
// and the rents (data/homesOnTheWay.ts). It counts sales, not homes: one sold twice
// counts twice.

import { existsSync, readFileSync } from "node:fs";
import { percentile } from "./aggregate";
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

/** A project in the Land Department's register. `planned` is its planned end date, which can change. */
export interface RegisteredProject { state: "finished" | "building" | "stopped"; progress: number | null; planned: string | null }
/** `asOf` is the day the register was exported. Projects are under their names in lower case. */
export interface ProjectRegister { asOf: string; projects: Map<string, RegisteredProject> }

export interface WaitingProject { name: string; area: string; sales: number; /** Year of its first off-plan sale. */ launch: number; /** Percent complete, rounded down. Null when it isn't in the register. */ progress: number | null; /** Month of its planned end date. */ planned: string | null }
export interface Planned {
  asOf: string;
  /** Projects here that are in the register. The rest are judged from their sales and rents. */
  registered: number;
  /** Median progress in percent, to the nearest whole number. Null with fewer than 3 projects. */
  middle: number | null;
  /** Sales by the year their project is planned to end: those already past first, then each year, then those without a date. */
  ends: { year: number | "past" | "none"; sales: number }[];
}
export interface OnTheWay {
  sales: number;
  projects: number;
  /** Sales by the year their project was first sold, oldest first. */
  launches: { year: number; sales: number }[];
  top: WaitingProject[];
  /** Null without a register. */
  planned: Planned | null;
  /** Homes on yearly rent contracts that started in the last 12 months, for scale. Null without rents. */
  rented: number | null;
}
/** Place ("area:Marsa Dubai") -> its figures. */
export type HomesOnTheWay = Record<string, OnTheWay>;

export type WaitingSale = Pick<SaleRecord, "instance_date" | "area_name_en" | "master_project" | "project_name" | "registration">;

type KeyOf = (sale: Pick<WaitingSale, "project_name" | "area_name_en">) => string;
const projectKey: KeyOf = ({ project_name }) => project_name.trim().toLowerCase();
/** For offices and shops, where two towers in different areas are both called Capital One. */
export const projectInArea: KeyOf = (sale) => `${projectKey(sale)}|${sale.area_name_en}`;
const push = <V>(map: Map<string, V[]>, key: string, value: V) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };

/** Rounded down, so nothing unfinished reads as 100%. */
const wholePercent = (progress: number | null | undefined): number | null => (progress === null || progress === undefined ? null : Math.floor(progress));

function plannedEnds(list: { sales: number; project: RegisteredProject | undefined }[], asOf: string): Planned {
  const ends = new Map<number | "past" | "none", number>();
  for (const { sales, project } of list) {
    const year = !project?.planned ? "none" : project.planned < asOf ? "past" : Number(project.planned.slice(0, 4));
    ends.set(year, (ends.get(year) ?? 0) + sales);
  }
  const order = (year: number | "past" | "none") => (year === "past" ? 0 : year === "none" ? Infinity : year);
  const progress = list.flatMap(({ project }) => project?.progress ?? []);
  return { asOf, registered: list.filter(({ project }) => project).length, middle: progress.length < 3 ? null : Math.round(percentile(progress.sort((a, b) => a - b), 0.5)!), ends: [...ends].sort(([a], [b]) => order(a) - order(b)).map(([year, sales]) => ({ year, sales })) };
}

/** The projects that aren't finished yet, with their off-plan sales. */
function waitingProjects<Sale extends WaitingSale>(all: Sale[], lastRents: Map<string, string[]>, to: string, register: ProjectRegister | null, keyOf: KeyOf): { key: string; launch: string; sales: Sale[] }[] {
  const projects = new Map<string, Sale[]>();
  for (const sale of all) if (!isBlankPlaceName(sale.project_name)) push(projects, keyOf(sale), sale);
  const active = `${addMonths(to, 1 - QUIET_MONTHS)}-01`;
  return [...projects].flatMap(([key, own]) => {
    const sales = own.filter((sale) => sale.registration === "off-plan");
    if (sales.length === 0) return [];
    const dates = sales.map((sale) => sale.instance_date).sort();
    const launch = dates[0]!;
    const official = register?.projects.get(key);
    const finished = official ? official.state !== "building" : own.filter((sale) => sale.registration === "ready" && sale.instance_date > launch).length >= FINISHED_AFTER
      || (lastRents.get(key) ?? []).filter((start) => start > launch).length >= FINISHED_AFTER;
    return finished || dates.at(-1)! < active ? [] : [{ key, launch, sales }];
  });
}

/** `lastRents` holds the start of each project's 5 latest rents, under its name in lower case. `to` is the last month of the records. */
export function buildHomesOnTheWay(all: WaitingSale[], lastRents: Map<string, string[]>, to: string, rented: (place: string) => number | null, register: ProjectRegister | null = null, keyOf: KeyOf = projectKey): HomesOnTheWay {
  const places = new Map<string, Map<string, { launch: string; sales: WaitingSale[] }>>();
  for (const { key, launch, sales: offPlan } of waitingProjects(all, lastRents, to, register, keyOf)) {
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
    const known = (key: string) => register?.projects.get(key);
    const years = new Map<number, number>();
    for (const project of list) years.set(project.launch, (years.get(project.launch) ?? 0) + project.sales);
    return [[place, {
      sales: total, projects: list.length,
      launches: [...years].sort(([a], [b]) => a - b).map(([year, sales]) => ({ year, sales })),
      top: list.sort((a, b) => b.sales - a.sales || (a.key < b.key ? -1 : 1)).slice(0, TOP_PROJECTS).map(({ key, name, area, sales, launch }) => ({ name, area, sales, launch, progress: wholePercent(known(key)?.progress), planned: known(key)?.planned?.slice(0, 7) ?? null })),
      planned: register && plannedEnds(list.map(({ key, sales }) => ({ sales, project: known(key) })), register.asOf),
      rented: rented(place),
    }]];
  }));
}

/** All of Dubai: off-plan sales in unfinished projects, and those projects, by planned end year. */
export interface CityCompletions { sales: number; projects: number; planned: Planned; /** Projects by the same years. */ projectEnds: Planned["ends"] }
/** A project with both kinds of home counts once in each. */
export interface Completions { all: CityCompletions; apartments: CityCompletions; villas: CityCompletions }

/** The same projects as on the area pages. Null without a register, which has the dates. */
export function buildCompletions(all: (WaitingSale & Pick<SaleRecord, "property_type">)[], lastRents: Map<string, string[]>, to: string, register: ProjectRegister | null, keyOf: KeyOf = projectKey): Completions | null {
  if (!register) return null;
  const waiting = waitingProjects(all, lastRents, to, register, keyOf);
  const count = (counts: (type: string) => boolean): CityCompletions => {
    const list = waiting.map(({ key, sales }) => ({ project: register.projects.get(key), sales: sales.filter((sale) => counts(sale.property_type)).length })).filter(({ sales }) => sales > 0);
    return { sales: list.reduce((sum, { sales }) => sum + sales, 0), projects: list.length, planned: plannedEnds(list, register.asOf), projectEnds: plannedEnds(list.map(({ project }) => ({ project, sales: 1 })), register.asOf).ends };
  };
  return { all: count(() => true), apartments: count((type) => type === "apartment"), villas: count((type) => type !== "apartment") };
}

/** Null without a register, and with the sample data. */
export function loadCompletions(): Completions | null {
  const file = new URL("../data/processed/completions.json", import.meta.url);
  return DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as Completions | null : null;
}

/** Empty until data/homesOnTheWay.ts has run, and with the sample data, which covers too few years. */
export function loadHomesOnTheWay(): HomesOnTheWay {
  const file = new URL("../data/processed/homesOnTheWay.json", import.meta.url);
  return DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as HomesOnTheWay : {};
}

export type OnTheWayFigures = Omit<OnTheWay, "top"> & { top: { name: string; sales: number; launch: number; progress: number | null; planned: string | null; /** The project's own page, if it has one. */ page: string | null }[] };

/** One place's figures, with names and links for its page. */
export async function onTheWay(place: string, language: "en" | "ar"): Promise<OnTheWayFigures | null> {
  const found = loadHomesOnTheWay()[place];
  if (!found) return null;
  const top = await Promise.all(found.top.map(async ({ name, area, ...project }) => ({ name: language === "ar" ? arabicPlace(name) : tidyName(name), ...project, page: (await buildingPageFor(buildingKey(name, area)))?.slug ?? null })));
  return { ...found, top };
}
