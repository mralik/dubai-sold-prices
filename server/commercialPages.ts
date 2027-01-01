// The office and shop pages: /commercial, /commercial/offices and /commercial/offices/business-bay.
//
// Everything is worked out from the list of sales, with no database, so the live site serves finished
// files (data/cfPages.tsx) and the same code runs on the real records and on made-up ones.

import { arabicTrends, findPlaces, latestFirst, medianOf, type AreaLink } from "./areaPages";
import { hasArabic } from "./arabic/letters";
import { arabicPlace } from "./arabic/names";
import { isGenericName, normalizeName, saleBuildings, tidyName } from "./buildings";
import { COMMERCIAL_KINDS, COMMERCIAL_PAGE, KIND_SLUGS, SIZE_BANDS, unpackCommercial, type CommercialFile, type CommercialKind, type CommercialSale } from "./commercial";
import type { CommercialExtras } from "./commercialExtras";
import type { CityCompletions, OnTheWayFigures } from "./homesOnTheWay";
import { partialYear, yearsBetween, type History } from "./history";
import { percentile } from "./percentile";
import { saleMatchesPlace } from "./placeLabels";
import { projectSubtitle, salePlaceName } from "./projectLabel";
import type { SalesFile, SalesPlace } from "./saleRows";
import { slugFor } from "./slug";
import { lastYears, MIN_YEARS, type ServiceCharge } from "./serviceCharges";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

/** Buildings on an area's page, areas beside it, and the newest sales. */
const MAX_NEAR = 8;
const LATEST = 10;

type Range = [from: number, to: number];
/** One figure: the median and the usual range, which is the middle half. */
export interface Figure { median: number; range: Range }
/** Ready or off-plan sales. The figures are null with fewer than 10. */
export interface CommercialSide { count: number; psf: Figure | null; price: Figure | null; size: Figure | null }

export interface SizeRow { from: number; /** Null for the largest. */ to: number | null; ready: CommercialSide; offPlan: CommercialSide }

export interface CommercialBuilding {
  name: string;
  arabicName: string;
  /** Its name on the page of sales. */
  slug: string;
  count: number;
  offPlan: number;
  readyPsf: number | null;
  offPlanPsf: number | null;
}

export interface CommercialLatest { id: string; date: string; name: string | null; arabicName: string | null; offPlan: boolean; size: number; price: number; psf: number }

/** Buildings here with ready sales and an approved service charge, most sales first. */
export interface CommercialCharges {
  asOf: string;
  /** Buildings with ready sales, with a charge or not. */
  buildings: number;
  rows: ({ slug: string; name: string; arabicName: string; sales: number } & ServiceCharge)[];
}
/** A project's `page` is its name on the page of sales, when it sold in the 12 months. */
export type CommercialWaiting = Omit<OnTheWayFigures, "top"> & { top: (OnTheWayFigures["top"][number] & { arabicName: string })[] };

/** The figures an area's page and the page of all Dubai share. */
interface Figures {
  kind: CommercialKind;
  period: { from: string; to: string };
  sales: number;
  ready: CommercialSide;
  offPlan: CommercialSide;
  /** The registered prices of the counted sales together, in AED. */
  value: number;
  /** Sales that are listed but not counted. */
  leftOut: number;
  sizes: SizeRow[];
  /** Median price per sq ft by year. Null without two years to compare. */
  trend: History | null;
}

export interface CommercialArea extends Figures, AreaLink {
  /** "area:Business Bay", the key that the homes' pages use. */
  key: string;
  /** The long form of a short name, or what people call an official area: Barsha Heights for Al Thanyah First. */
  fullName: string | null;
  /** "mostly Meydan One, Sobha Hartland", for an official name with no one common name. */
  subtitle: string | null;
  /** Official areas, when the name isn't one. */
  official: string[];
  buildingCount: number;
  buildings: CommercialBuilding[];
  latest: CommercialLatest[];
  /** Null when no building here has one. */
  charges: CommercialCharges | null;
  /** Off-plan sales in unfinished projects. Null with too few sales or projects. */
  onTheWay: CommercialWaiting | null;
  /** The page of homes here. */
  homes: string | null;
  /** The page of the other kind here. */
  other: string | null;
  /** Other areas with the most sales of this kind. */
  near: AreaLink[];
}

export interface CommercialAreaRow {
  /** Null when the area has no page. */
  slug: string | null;
  /** Its name on the page of sales. */
  salesSlug: string;
  name: string;
  arabicName: string;
  fullName: string | null;
  subtitle: string | null;
  sales: number;
  buildings: number;
  ready: number | null;
  offPlan: number | null;
}

export interface CommercialOverview extends Figures {
  areas: CommercialAreaRow[];
  /** Areas with too few sales to list, and their sales. */
  otherAreas: number;
  otherSales: number;
  /** Off-plan sales in unfinished projects in all of Dubai, by planned end year. */
  completions: CityCompletions | null;
  months: { month: string; ready: number; offPlan: number }[];
}

export interface Commercial {
  period: { from: string; to: string };
  overview: Record<CommercialKind, CommercialOverview>;
  pages: Record<CommercialKind, CommercialArea[]>;
  /** For the page of sales: the places to choose from, and each place's sales. The file named "all" has every one. */
  places: Record<CommercialKind, (SalesPlace & { arabicName: string })[]>;
  files: Record<CommercialKind, Map<string, SalesFile>>;
}

export const ALL_AREAS = "all";

const figureOf = (values: number[]): Figure | null => {
  if (values.length < LOW_SAMPLE_THRESHOLD) return null;
  const sorted = values.sort((a, b) => a - b);
  const at = (share: number) => Math.round(percentile(sorted, share)!);
  return { median: at(0.5), range: [at(0.25), at(0.75)] };
};
const sideOf = (sales: CommercialSale[]): CommercialSide => ({
  count: sales.length, psf: figureOf(sales.map((sale) => sale.price_per_sqft)), price: figureOf(sales.map((sale) => sale.price_aed)), size: figureOf(sales.map((sale) => sale.size_sqft)),
});
const split = (sales: CommercialSale[]) => ({ ready: sales.filter((sale) => sale.registration === "ready"), offPlan: sales.filter((sale) => sale.registration === "off-plan") });

/** The same letters without spaces, and with one spelling of "centre". */
const letters = (name: string) => normalizeName(name).replace(/center/g, "centre").replace(/ /g, "");

/** A name in capitals in normal case. Initials stay as they are: "AG Tower", "HDS Tower", "Business Avenue AA1". */
export function tidyOfficeName(name: string): string {
  const words = name.replace(/\s+/g, " ").trim().split(" ");
  const tidy = tidyName(name).split(" ");
  const isInitials = (word: string) => /^[A-Z]{1,3}\d+$/.test(word) || /^[B-DF-HJ-NP-TV-XZ]{2,4}$/.test(word) || (/^[A-Z]{2}$/.test(word) && !/^(?:AL|EL|AT|BY|OF|IN|ON|TO|LA|LE|DE|ST|DU|MY)$/.test(word));
  return tidy.length === words.length ? tidy.map((word, i) => (isInitials(words[i]!) ? words[i]! : word)).join(" ") : tidy.join(" ");
}

/** What each building or project is called. */
export interface Named { key: string; name: string; arabicName: string }

/**
 * The project comes first, as it does for homes. Where the records call its only building something else, that
 * name follows: "AG Tower (Gold Tower)". Both are official, and people may know either.
 */
export function nameBuildings(sales: CommercialSale[], arabic: CommercialFile["arabic"]): Map<string, Named> {
  const found = new Map<string, { key: string; own: string; buildings: Set<string> }>();
  const bySale = new Map<string, string>();
  for (const sale of sales) {
    const [own] = saleBuildings(sale);
    // "Building 3" with no project could be anywhere.
    if (!own) continue;
    bySale.set(sale.transaction_id, own.key);
    const item = found.get(own.key) ?? { key: own.key, own: own.name, buildings: new Set<string>() };
    if (sale.building_name) item.buildings.add(sale.building_name);
    found.set(own.key, item);
  }
  const inArabic = (name: string) => arabic[name] ?? arabicPlace(tidyOfficeName(name));
  const named = new Map([...found.values()].map(({ key, own, buildings }): [string, Named] => {
    const [building] = [...buildings];
    const second = buildings.size === 1 && building && !isGenericName(building) && !letters(own).includes(letters(building)) && !letters(building).includes(letters(own)) ? building : null;
    const arabicOwn = inArabic(own), arabicSecond = second && inArabic(second);
    return [key, {
      key, name: second ? `${tidyOfficeName(own)} (${tidyOfficeName(second)})` : tidyOfficeName(own),
      arabicName: arabicSecond && arabicSecond !== arabicOwn ? `${arabicOwn} (${arabicSecond})` : arabicOwn,
    }];
  }));
  return new Map([...bySale].map(([id, key]) => [id, named.get(key)!]));
}

function figuresOf(kind: CommercialKind, all: CommercialSale[], file: Pick<CommercialFile, "from" | "to" | "historyFrom">): Figures {
  const recent = all.filter((sale) => sale.instance_date >= `${file.from}-01`);
  const counted = recent.filter((sale) => !sale.leftOut);
  const { ready, offPlan } = split(counted);
  const bands = SIZE_BANDS[kind];
  return {
    kind, period: { from: file.from, to: file.to }, sales: counted.length, ready: sideOf(ready), offPlan: sideOf(offPlan),
    value: counted.reduce((sum, sale) => sum + sale.price_aed, 0), leftOut: recent.length - counted.length,
    sizes: bands.map((from, i) => {
      const to = bands[i + 1] ?? null;
      const inside = split(counted.filter((sale) => sale.size_sqft >= from && (to === null || sale.size_sqft < to)));
      return { from, to, ready: sideOf(inside.ready), offPlan: sideOf(inside.offPlan) };
    }).filter((row) => row.ready.count + row.offPlan.count > 0),
    trend: trendOf(all.filter((sale) => !sale.leftOut), file),
  };
}

function trendOf(sales: CommercialSale[], { to, historyFrom }: Pick<CommercialFile, "to" | "historyFrom">): History | null {
  const sides = split(sales);
  const line = (label: string, list: CommercialSale[]) => ({
    label, points: yearsBetween(historyFrom, to.slice(0, 4)).map((year) => {
      const values = list.filter((sale) => sale.instance_date.startsWith(year)).map((sale) => sale.price_per_sqft);
      return { year, count: values.length, value: values.length < LOW_SAMPLE_THRESHOLD ? null : medianOf(values) };
    }),
  });
  const lines = [line("Ready", sides.ready), line("Off-plan", sides.offPlan)];
  if (!lines.some(({ points }) => points.filter((point) => point.value !== null).length >= 2)) return null;
  return { measure: "sales", metric: "median_price_per_sqft", lines, partial: partialYear(to), readyOnly: false };
}

function buildingsOf(sales: CommercialSale[], names: Map<string, Named>, slugs: Map<string, string>): CommercialBuilding[] {
  const groups = new Map<string, CommercialSale[]>();
  for (const sale of sales) {
    const key = names.get(sale.transaction_id)?.key;
    if (key) groups.set(key, [...(groups.get(key) ?? []), sale]);
  }
  const psf = (list: CommercialSale[]) => (list.length < LOW_SAMPLE_THRESHOLD ? null : medianOf(list.map((sale) => sale.price_per_sqft)));
  return [...groups].map(([key, list]): CommercialBuilding => {
    const { ready, offPlan } = split(list);
    const { name, arabicName } = names.get(list[0]!.transaction_id)!;
    return { name, arabicName, slug: slugs.get(key)!, count: list.length, offPlan: offPlan.length, readyPsf: psf(ready), offPlanPsf: psf(offPlan) };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** A building's charge is under its own key, or under the name of its only tower. */
function chargesOf(sales: CommercialSale[], names: Map<string, Named>, slugs: Map<string, string>, charges: CommercialExtras["charges"][CommercialKind]): CommercialCharges | null {
  if (!charges) return null;
  const groups = new Map<string, CommercialSale[]>();
  for (const sale of sales) {
    const key = sale.registration === "ready" ? names.get(sale.transaction_id)?.key : undefined;
    if (key) groups.set(key, [...(groups.get(key) ?? []), sale]);
  }
  const rows = [...groups].flatMap(([key, own]) => {
    const others = [...new Set(own.flatMap(saleBuildings).map((building) => building.key))].filter((other) => other !== key);
    const charge = charges.buildings[key] ?? (others.length === 1 ? charges.buildings[others[0]!] : undefined);
    const { name, arabicName } = names.get(own[0]!.transaction_id)!;
    return charge ? [{ slug: slugs.get(key)!, name, arabicName, sales: own.length, rate: charge.rate, year: charge.year, ...lastYears(charge, MIN_YEARS) }] : [];
  }).sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  return rows.length ? { asOf: charges.asOf, buildings: groups.size, rows } : null;
}

/** One address for each building. Two of the same name in different areas get the area's name too. */
function slugsFor(sales: CommercialSale[], names: Map<string, Named>): Map<string, string> {
  const slugs = new Map<string, string>();
  const areas = new Map(sales.flatMap((sale) => { const key = names.get(sale.transaction_id)?.key; return key ? [[key, sale.area_name_en] as const] : []; }));
  const count = new Map<string, number>();
  const plain = (key: string) => slugFor(key.slice(0, key.indexOf("|")));
  for (const key of areas.keys()) count.set(plain(key), (count.get(plain(key)) ?? 0) + 1);
  for (const [key, area] of areas) slugs.set(key, count.get(plain(key)) === 1 ? plain(key) : `${plain(key)}-${slugFor(area)}`);
  if (new Set(slugs.values()).size !== slugs.size) throw new Error("Two buildings with offices or shops have the same address.");
  return slugs;
}

/** The one community that has nearly all of an official area's sales, by the name in the records. */
function commonName(sales: CommercialSale[]): string | null {
  const counts = new Map<string, number>();
  for (const sale of sales) {
    const name = salePlaceName(sale.master_project, "");
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= sales.length * COMMERCIAL_PAGE.sameShare ? tidyName(top[0]) : null;
}

/** Other names for an area whose official name few people use, as on the pages of homes. */
function alsoCalled(place: { kind: string; name: string; place: string; sales: CommercialSale[] }, fullName: string | null): { fullName: string | null; subtitle: string | null } {
  if (fullName || place.kind !== "area" || place.name !== place.place) return { fullName, subtitle: null };
  const same = (name: string) => name.toLowerCase() === place.name.toLowerCase();
  const common = commonName(place.sales);
  if (common) return { fullName: same(common) ? null : common, subtitle: null };
  const others = projectSubtitle(place.sales.map((sale) => ({ master: sale.master_project, project: sale.project_name })))?.replace(/^mostly /, "").split(", ").filter((name) => !same(name)) ?? [];
  return { fullName: null, subtitle: others.length ? `mostly ${others.join(", ")}` : null };
}

const days = (from: string, date: string) => Math.round((Date.parse(date) - Date.parse(from)) / 86_400_000);

/** Which place each sale counts in when sales are listed by area: its official area, or the community that stands for it (JLT for Al Thanyah Fifth). A row then has the same sales as the list it opens. */
export function placesFor<T extends Pick<CommercialSale, "transaction_id" | "area_name_en">>(sales: T[], places: { id: string; kind: string; place: string; sales: T[] }[]): (sale: T) => string[] {
  const areas = new Map(places.filter(({ kind }) => kind === "area").map(({ id, place }) => [place, id]));
  const within = (community: { sales: T[] }, area: string) => community.sales.filter((sale) => sale.area_name_en === area).length;
  const standIns = [...new Set(sales.map((sale) => sale.area_name_en))].filter((area) => !areas.has(area)).map((area) =>
    places.filter(({ kind }) => kind === "community").reduce((best, next) => (within(next, area) > within(best, area) ? next : best)));
  const members = [...new Set(standIns)].map(({ id, sales: own }) => ({ id, ids: new Set(own.map((sale) => sale.transaction_id)) }));
  return (sale) => [areas.get(sale.area_name_en), ...members.map(({ id, ids }) => (ids.has(sale.transaction_id) ? id : undefined))].filter((id) => id !== undefined);
}

function salesFileOf(slug: string, sales: CommercialSale[], firstMonth: string, names: Map<string, Named>, slugs: Map<string, string>, placesOf?: (sale: CommercialSale) => string[]): SalesFile {
  const from = `${firstMonth}-01`;
  const file: SalesFile = { slug, from, areas: [], projects: [], sales: [] };
  const areas = new Map<string, number>(), projects = new Map<string, number>();
  for (const sale of latestFirst(sales)) {
    const inPlaces = placesOf?.(sale), areaKey = [sale.area_name_en, ...(inPlaces ?? [])].join("|");
    let area = areas.get(areaKey);
    if (area === undefined) areas.set(areaKey, (area = file.areas.push({ name: sale.area_name_en, arabicName: arabicPlace(sale.area_name_en), ...(inPlaces && { places: inPlaces }) }) - 1));
    const named = names.get(sale.transaction_id);
    let project = named ? projects.get(named.key) : -1;
    if (project === undefined) projects.set(named!.key, (project = file.projects.push({ slug: slugs.get(named!.key)!, name: named!.name, arabicName: named!.arabicName }) - 1));
    file.sales.push([sale.transaction_id, days(from, sale.instance_date), area, project, 0, 0, sale.registration === "off-plan" ? 1 : 0, sale.size_sqft, sale.price_aed, sale.price_per_sqft, sale.leftOut ? 1 : 0]);
  }
  return file;
}

const monthsOf = (sales: CommercialSale[]) => {
  const months = new Map<string, { ready: number; offPlan: number }>();
  for (const sale of sales) {
    const month = sale.instance_date.slice(0, 7);
    const item = months.get(month) ?? { ready: 0, offPlan: 0 };
    item[sale.registration === "ready" ? "ready" : "offPlan"] += 1;
    months.set(month, item);
  }
  return [...months].map(([month, counts]) => ({ month, ...counts })).sort((a, b) => a.month.localeCompare(b.month));
};

/** The homes' pages, to use the same names and to link to: "area:Business Bay" -> its page. */
export type HomePages = Map<string, AreaLink & { fullName: string | null }>;

export function buildCommercial(file: CommercialFile, homePages: HomePages = new Map(), extras: CommercialExtras | null = null): Commercial {
  const everything = unpackCommercial(file);
  const names = nameBuildings(everything, file.arabic);
  const result: Commercial = {
    period: { from: file.from, to: file.to }, overview: {} as Commercial["overview"], pages: { office: [], shop: [] }, places: { office: [], shop: [] }, files: { office: new Map(), shop: new Map() },
  };
  for (const kind of COMMERCIAL_KINDS) {
    const all = everything.filter((sale) => sale.kind === kind);
    // Unfinished projects go by the project's name alone.
    const projectNames = new Map(all.flatMap((sale) => { const named = names.get(sale.transaction_id); return named ? [[`${sale.project_name.trim().toLowerCase()}|${sale.area_name_en}`, named] as const] : []; }));
    const isRecent = (sale: CommercialSale) => sale.instance_date >= `${file.from}-01`;
    const recent = all.filter(isRecent), counted = recent.filter((sale) => !sale.leftOut);
    const slugs = slugsFor(all, names);
    // From the recent sales, so the names and the areas joined to a community are today's.
    const places = findPlaces(recent).filter((place) => place.sales.length > 0).map((place) => {
      const key = `${place.kind}:${place.place}`, home = homePages.get(key);
      const own = place.sales.filter((sale) => !sale.leftOut);
      const link: AreaLink = { slug: home?.slug ?? slugFor(place.name), name: home?.name ?? place.name, arabicName: home?.arabicName ?? arabicPlace(place.name) };
      const buildings = buildingsOf(own, names, slugs);
      const { ready, offPlan } = split(own);
      const { fullName, subtitle } = alsoCalled({ ...place, sales: own }, home?.fullName ?? null);
      const hasPage = own.length >= COMMERCIAL_PAGE.sales && Math.max(ready.length, offPlan.length) >= LOW_SAMPLE_THRESHOLD && buildings.length >= COMMERCIAL_PAGE.buildings;
      return { place, key, home, link, fullName, subtitle, own, buildings, ready, offPlan, hasPage };
    }).sort((a, b) => b.own.length - a.own.length || a.link.name.localeCompare(b.link.name));
    /** The community with a page that has nearly all of an area's sales. */
    const samePlace = (item: (typeof places)[number]) => (item.place.kind === "area"
      ? places.find((other) => other.hasPage && other.place.kind === "community" && other.own.filter((sale) => sale.area_name_en === item.place.place).length >= item.own.length * COMMERCIAL_PAGE.sameShare) : undefined);
    const withPage = places.filter((item) => item.hasPage && !samePlace(item));
    const addresses = new Set(places.map(({ link }) => link.slug));
    if (addresses.size !== places.length || addresses.has(ALL_AREAS)) throw new Error(`Two areas with ${KIND_SLUGS[kind]} have the same address.`);

    const listed = places.filter((item) => item.own.length >= LOW_SAMPLE_THRESHOLD && !samePlace(item));
    // An area and a community inside it can hold the same sale, so what is left is counted from the sales.
    const inList = new Set(listed.flatMap(({ own }) => own.map((sale) => sale.transaction_id)));
    const side = (sales: CommercialSale[]) => (sales.length < LOW_SAMPLE_THRESHOLD ? null : medianOf(sales.map((sale) => sale.price_per_sqft)));
    result.overview[kind] = {
      ...figuresOf(kind, all, file),
      areas: listed.map(({ link, fullName, subtitle, own, buildings, ready, offPlan, hasPage }) => ({ slug: hasPage ? link.slug : null, salesSlug: link.slug, name: link.name, arabicName: link.arabicName, fullName, subtitle, sales: own.length, buildings: buildings.length, ready: side(ready), offPlan: side(offPlan) })),
      otherAreas: places.filter((item) => item.own.length > 0 && item.own.length < LOW_SAMPLE_THRESHOLD && !samePlace(item)).length, otherSales: counted.filter((sale) => !inList.has(sale.transaction_id)).length,
      completions: extras?.completions[kind] ?? null, months: monthsOf(counted),
    };

    result.pages[kind] = withPage.map(({ place, key, home, link, fullName, subtitle, own, buildings }): CommercialArea => {
      const inPlace = all.filter((sale) => saleMatchesPlace(sale, place.resolved));
      const official = [...new Set(own.map((sale) => sale.area_name_en))];
      const waiting = extras?.waiting[kind][key];
      return {
        charges: chargesOf(own, names, slugs, extras?.charges[kind] ?? null),
        onTheWay: waiting ? { ...waiting, top: waiting.top.map(({ name, area, ...project }) => {
          const named = projectNames.get(`${name.toLowerCase()}|${area}`), slug = named && slugs.get(named.key);
          return { ...project, name: named?.name ?? tidyOfficeName(name), arabicName: named?.arabicName ?? arabicPlace(name), page: buildings.find((building) => building.slug === slug)?.slug ?? null };
        }) } : null,
        ...link, key, fullName, subtitle, official: official.filter((area) => area !== link.name),
        ...figuresOf(kind, inPlace, file),
        buildingCount: buildings.length, buildings,
        latest: latestFirst(own).slice(0, LATEST).map((sale) => {
          const named = names.get(sale.transaction_id);
          return { id: sale.transaction_id, date: sale.instance_date, name: named?.name ?? null, arabicName: named?.arabicName ?? null, offPlan: sale.registration === "off-plan", size: sale.size_sqft, price: sale.price_aed, psf: sale.price_per_sqft };
        }),
        homes: home?.slug ?? null, other: null,
        near: withPage.filter((other) => other.key !== key).slice(0, MAX_NEAR).map((other) => other.link),
      };
    });

    result.places[kind] = places.map((item) => ({ id: item.link.slug, name: item.link.name, arabicName: item.link.arabicName, within: item.fullName, sales: item.own.length, page: withPage.includes(item) }));
    for (const { link, place } of places) result.files[kind].set(link.slug, salesFileOf(link.slug, place.sales, file.from, names, slugs));
    result.files[kind].set(ALL_AREAS, {
      ...salesFileOf(ALL_AREAS, recent, file.from, names, slugs, placesFor(recent, places.map(({ link, place }) => ({ id: link.slug, ...place })))),
      places: result.places[kind].map((place) => ({ ...place, arabicWithin: alsoInArabic({ name: place.arabicName, fullName: place.within, subtitle: null }).fullName })),
    });
  }
  for (const kind of COMMERCIAL_KINDS) for (const page of result.pages[kind]) page.other = result.pages[kind === "office" ? "shop" : "office"].find((other) => other.key === page.key)?.slug ?? null;
  return result;
}

const arabicTrend = (trend: History | null) => trend && arabicTrends([{ home: "", history: trend }])[0]!.history;
const inArabic = <T extends { name: string; arabicName: string }>(item: T): T => ({ ...item, name: item.arabicName });

/** The second name goes when it's only the long form of the first, or has no Arabic. */
export const alsoInArabic = <T extends { name: string; fullName: string | null; subtitle: string | null }>(item: T): T => {
  const second = item.fullName && arabicPlace(item.fullName);
  return { ...item, fullName: second && hasArabic(second) && second !== item.name ? second : null, subtitle: item.subtitle && arabicPlace(item.subtitle) };
};

/** The same figures with the names in Arabic. */
export const arabicCommercialArea = (page: CommercialArea): CommercialArea => ({
  ...alsoInArabic(inArabic(page)), official: page.official.map(arabicPlace), trend: arabicTrend(page.trend),
  buildings: page.buildings.map(inArabic), latest: page.latest.map((sale) => ({ ...sale, name: sale.arabicName })), near: page.near.map(inArabic),
  charges: page.charges && { ...page.charges, rows: page.charges.rows.map(inArabic) }, onTheWay: page.onTheWay && { ...page.onTheWay, top: page.onTheWay.top.map(inArabic) },
});
export const arabicCommercialOverview = (overview: CommercialOverview): CommercialOverview => ({ ...overview, trend: arabicTrend(overview.trend), areas: overview.areas.map((row) => alsoInArabic(inArabic(row))) });
