// A page for each area and community: /areas/jvc, or /ar/areas/jvc in Arabic.
//
// Everything on a page is worked out in advance from the same tables as the
// answers. The live site serves the pages as ready-made files (data/cfPages.tsx),
// so a visit reads no database rows and runs no Worker code. Locally they come
// from /api/areas (server/dev.ts).

import { loadAreaMortgages } from "./mortgages";
import { percentile } from "./aggregate";
import { AREAS } from "./areas";
import { arabicHomes } from "./arabic/homes";
import { hasArabic } from "./arabic/letters";
import { arabicPlace, askablePlace } from "./arabic/names";
import { readArabic } from "./arabic/read";
import { arabicPeriod, arabicSentence } from "./arabic/write";
import { askName } from "./budget";
import { buildingKey, buildingName, canonicalBuilding } from "./buildings";
import { buildingPageFor } from "./buildingDirectory";
import { COMMUNITIES } from "./communities";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { demoPlan } from "./demoPlanner";
import { initialSalesIn, type InitialSales } from "./initialSales";
import { displayName } from "./displayName";
import { loadHistory, type History } from "./history";
import { asShown, formatAsking, priceQuestion } from "./priceCheck";
import type { ResolvedPlace } from "./placeLabels";
import type { QueryPlan } from "./plan";
import { toMap } from "./mapFrame";
import { pointFor } from "./mapPoint";
import { projectSubtitle, isBlankPlaceName } from "./projectLabel";
import { homeName, loadRentPlaces, rentHistory, rentsForSales, type RentResult } from "./rents";
import type { SaleRecord } from "./sampleData";
import { slugFor } from "./slug";
import { ANY_VILLA_NAME } from "./buildingFitRows";
import { LOW_SAMPLE_THRESHOLD, MIN_LEFT_OUT } from "./thresholds";
import { isUnusual } from "./unusual";

/** A community holding at least this share of an area's sales gets the one page for both. */
const SAME_PLACE_SHARE = 0.95;
const MAX_PROJECTS = 8;
const MAX_SIMILAR = 6;
/** Without bedroom counts, this many villas sold still make a page: enough for a price, a range and a trend. */
export const MIN_VILLA_PAGE = 50;
/** Homes offered in the yearly chart. */
const MAX_TRENDS = 4;
const TYPES = ["apartment", "townhouse", "villa"] as const;
const ROOMS = ["studio", "1", "2", "3", "4", "5+"] as const;

export interface AreaLink { slug: string; name: string; arabicName: string }

export interface AreaSide { count: number; /** Null with fewer than 10 sales. */ median: number | null; /** Median price per sq ft, also null with fewer than 10. */ psf: number | null }

/** The usual range: the middle half of sales, worked out as the price checker does (server/priceCheck.ts). */
export interface HomeRange {
  price: [from: number, to: number];
  psf: [from: number, to: number];
  /** Asks about the median price of this home, to start a check from. Null when the reader would take it for something else. */
  check: string | null;
}

export interface AreaHome {
  /** "1-bed apartments" */
  home: string;
  type: string;
  rooms: string;
  all: AreaSide;
  ready: AreaSide;
  offPlan: AreaSide;
  /** Null with fewer than 10 sales, as the median is. */
  ranges: { ready: HomeRange | null; offPlan: HomeRange | null };
  /** Set when the "initial sales" among the ready ones clearly move their median. */
  initial?: InitialSales;
  /** Null when the reader would take the name for something else. */
  question: string | null;
}

export interface AreaProject {
  name: string;
  count: number;
  offPlan: number;
  /** Median price per sq ft of each kind, null with fewer than 10 sales. Off-plan homes often cost more, so they're never mixed. */
  readyPsf: number | null;
  offPlanPsf: number | null;
  /** Null when the name alone could mean another building. */
  question: string | null;
  /** The project's own page, if it has one. */
  page: string | null;
}

export interface AreaPage {
  slug: string;
  kind: "area" | "community";
  /** The name in the data: an official area or a community. */
  place: string;
  name: string;
  arabicName: string;
  /** The long form of a short name, such as Jumeirah Village Circle. */
  fullName: string | null;
  /** "mostly Wasl Gate, Al Furjan", for official names few people use. */
  subtitle: string | null;
  /** Official areas, when the name isn't one. */
  official: string[];
  /** The larger area's page, and the pages of places inside this one. */
  parent: AreaLink | null;
  inside: AreaLink[];
  /** Other places where the same home has the closest median price. */
  similar: AreaLink[];
  period: { from: string; to: string };
  sales: number;
  offPlan: number;
  ready: number;
  homes: AreaHome[];
  /** Every villa together, with 10 or more. It mixes sizes, so it has no rent or yield. */
  villas: AreaHome | null;
  /** Villas in no other row of the table: too few alike, or no bedroom count in the records. */
  villasLeftOut: number;
  /** Sales that are in no row: too few alike, or no bedroom count in the records. */
  otherSales: number;
  /** The home with the most sales. Null when no home with a bedroom count has 10, and the page is about villas of all sizes. */
  main: AreaHome | null;
  mainYield: number | null;
  trends: { home: string; history: History }[];
  rent: RentResult | null;
  /** Yearly rents of the homes that rent most, new and renewed contracts apart. */
  rentTrends: { home: string; history: History }[];
  projects: AreaProject[];
  questions: string[];
}

/** One line of the list of areas. */
export interface AreaListRow extends AreaLink {
  fullName: string | null;
  subtitle: string | null;
  sales: number;
  /** The home sold most, and its median prices. They're null with fewer than 10 sales. */
  home: string | null;
  ready: number | null;
  offPlan: number | null;
  /** Of ready homes. */
  yield: number | null;
}

type PageSale = Pick<SaleRecord, "transaction_id" | "area_name_en" | "master_project" | "project_name" | "property_type" | "rooms" | "registration" | "price_aed" | "price_per_sqft">;

export const medianOf = (values: number[]) => Math.round(percentile(values.sort((a, b) => a - b), 0.5)!);
export const sideOf = (sales: Pick<PageSale, "price_aed" | "price_per_sqft">[]): AreaSide => {
  const middle = (field: "price_aed" | "price_per_sqft") => (sales.length < LOW_SAMPLE_THRESHOLD ? null : medianOf(sales.map((sale) => sale[field])));
  return { count: sales.length, median: middle("price_aed"), psf: middle("price_per_sqft") };
};

interface Place<T = PageSale> { kind: "area" | "community"; place: string; name: string; aliases: string[]; sales: T[]; resolved: ResolvedPlace }

/** Every area and community, most sales first. Office and shop sales use it too (server/commercialPages.ts). */
export function findPlaces<T extends Pick<PageSale, "area_name_en" | "master_project" | "project_name">>(sales: T[]): Place<T>[] {
  const byArea = new Map<string, T[]>();
  for (const sale of sales) {
    const list = byArea.get(sale.area_name_en);
    if (list) list.push(sale);
    else byArea.set(sale.area_name_en, [sale]);
  }
  const communities = COMMUNITIES.map((community): Place<T> => ({
    kind: "community", place: community.name, name: community.name, aliases: community.aliases,
    sales: sales.filter((sale) => community.values.includes(sale.master_project ?? "") || (community.projects ?? []).includes(sale.project_name)),
    resolved: { kind: "community", name: community.name, label: community.name, index: 0, values: community.values, projects: community.projects ?? [] },
  }));
  const areas = [...byArea].map(([official, list]): Place<T> => {
    const aliases = AREAS.find((area) => area.name === official)?.aliases ?? [];
    const name = askName(official, displayName(official, aliases));
    return { kind: "area", place: official, name, aliases: name === official ? [] : aliases, sales: list, resolved: { kind: "area", name: official, label: name, index: 0, values: [official] } };
  });
  const covered = (area: Place<T>) => communities.some((community) => community.sales.filter((sale) => sale.area_name_en === area.place).length >= area.sales.length * SAME_PLACE_SHARE);
  return [...areas.filter((area) => !covered(area)), ...communities]
    .sort((a, b) => b.sales.length - a.sales.length || a.name.localeCompare(b.name));
}

const planFor = (place: Place, type: string, rooms: string): QueryPlan => ({
  status: "ok", unsupportedReason: "", areas: place.kind === "area" ? [place.place] : [], communities: place.kind === "community" ? [place.place] : [],
  propertyType: type as QueryPlan["propertyType"], rooms: rooms as QueryPlan["rooms"], registration: "any",
  dateFrom: DATA_INFO.from, dateTo: DATA_INFO.to, metric: "median_price", groupBy: "none",
});

/** Lower case where the name isn't first in a sentence: "studio apartments". */
const homeText = (type: string, rooms: string) => homeName(type, rooms).replace(/^Studio/, "studio");

/** Whether the reader takes this question to be about the place, and nothing smaller. */
function isAbout(place: Place, text: string): boolean {
  const plan = demoPlan(text);
  return plan.status === "ok" && !plan.buildings?.length && (place.kind === "area" ? plan.areas.join() === place.place && plan.communities.length === 0 : plan.communities.join() === place.place && plan.areas.length === 0);
}

const homesOf = (place: Place) => homesFrom(place.sales, (home) => `${home} in ${place.name}`, { name: place.name, fits: (text) => isAbout(place, text) });

/** Every villa here. Null with fewer than 10. */
function villasOf(place: Place): AreaHome | null {
  const sales = place.sales.filter((sale) => sale.property_type === "villa");
  if (sales.length < LOW_SAMPLE_THRESHOLD) return null;
  const ready = sales.filter((sale) => sale.registration === "ready"), offPlan = sales.filter((sale) => sale.registration === "off-plan");
  const question = `villas in ${place.name}`, plan = demoPlan(question);
  return {
    home: ANY_VILLA_NAME, type: "villa", rooms: "any", all: sideOf(sales), ready: sideOf(ready), offPlan: sideOf(offPlan),
    // A price check needs the bedrooms.
    ranges: { ready: rangeOf(ready, { type: "villa", rooms: "any" }, "ready", null), offPlan: rangeOf(offPlan, { type: "villa", rooms: "any" }, "off-plan", null) },
    question: plan.propertyType === "villa" && plan.rooms === "any" && isAbout(place, question) ? question : null,
  };
}
const hasPage = (place: Place) => homesOf(place).length > 0 || (villasOf(place)?.all.count ?? 0) >= MIN_VILLA_PAGE;

function rangeOf(sales: HomeSale[], { type, rooms }: Pick<AreaHome, "type" | "rooms">, registration: "ready" | "off-plan", place: AskablePlace | null): HomeRange | null {
  if (sales.length < LOW_SAMPLE_THRESHOLD) return null;
  const middleHalf = (field: "price_aed" | "price_per_sqft"): [number, number] => {
    const values = sales.map((sale) => sale[field]).sort((a, b) => a - b);
    return [Math.round(percentile(values, 0.25)!), Math.round(percentile(values, 0.75)!)];
  };
  const asking = asShown(medianOf(sales.map((sale) => sale.price_aed)));
  const check = place && `Is ${formatAsking(asking)} fair for ${registration === "ready" ? "a ready" : "an off-plan"} ${homeText(type, rooms).replace(/s$/, "")} in ${place.name}?`;
  const plan = check ? demoPlan(check) : null;
  const right = check !== null && plan?.asking?.price === asking && plan.registration === registration && plan.propertyType === type && plan.rooms === rooms && place!.fits(check);
  return { price: middleHalf("price_aed"), psf: middleHalf("price_per_sqft"), check: right ? check : null };
}

type HomeSale = Pick<PageSale, "transaction_id" | "property_type" | "rooms" | "registration" | "price_aed" | "price_per_sqft">;

/** What to call a place in a question, and whether a question reads as being about it. */
export interface AskablePlace { name: string; fits: (text: string) => boolean }

/** A row for each kind of home with at least 10 sales. */
export function homesFrom(all: HomeSale[], questionFor: (home: string) => string | null, place: AskablePlace | null): AreaHome[] {
  return TYPES.flatMap((type) => ROOMS.map((rooms): AreaHome => {
    const sales = all.filter((sale) => sale.property_type === type && sale.rooms === rooms);
    const ready = sales.filter((sale) => sale.registration === "ready"), offPlan = sales.filter((sale) => sale.registration === "off-plan");
    const initial = initialSalesIn(ready);
    return {
      home: homeText(type, rooms), type, rooms, all: sideOf(sales),
      ready: sideOf(ready), offPlan: sideOf(offPlan),
      ranges: { ready: rangeOf(ready, { type, rooms }, "ready", place), offPlan: rangeOf(offPlan, { type, rooms }, "off-plan", place) },
      ...(initial ? { initial } : {}), question: null,
    };
  })).filter((home) => home.all.count >= LOW_SAMPLE_THRESHOLD).map((home) => ({ ...home, question: questionFor(home.home) }));
}

export const latestFirst = <T extends { instance_date: string; transaction_id: string }>(sales: T[]): T[] => [...sales].sort((a, b) => b.instance_date.localeCompare(a.instance_date) || b.transaction_id.localeCompare(a.transaction_id));

/** Yearly prices of the homes that sell most, where at least two years have a figure. */
export async function trendsFor(homes: AreaHome[], planOf: (home: AreaHome) => QueryPlan, place: ResolvedPlace): Promise<AreaPage["trends"]> {
  const trends: AreaPage["trends"] = [];
  for (const home of [...homes].sort((a, b) => b.all.count - a.all.count).slice(0, MAX_TRENDS)) {
    const found = await loadHistory(planOf(home), [place]);
    if (found && hasTrend(found.history)) trends.push({ home: home.home, history: found.history });
  }
  return trends;
}

const hasTrend = (history: History) => history.lines.some((line) => line.points.filter((point) => point.value !== null).length >= 2);

/** Yearly rents of the homes with the most contracts now, where at least two years have a figure. */
async function rentTrendsFor(rent: RentResult | null, planOf: (home: Pick<AreaHome, "type" | "rooms">) => QueryPlan, place: ResolvedPlace): Promise<AreaPage["rentTrends"]> {
  if (!rent) return [];
  const { places } = await loadRentPlaces([place]);
  return [...rent.rows].sort((a, b) => b.new.count + b.renewed.count - a.new.count - a.renewed.count).slice(0, MAX_TRENDS).flatMap((row) => {
    const history = rentHistory(places, planOf({ type: row.type as AreaHome["type"], rooms: row.rooms as AreaHome["rooms"] }), null);
    return history && hasTrend(history) ? [{ home: row.home, history }] : [];
  });
}

async function projectsOf(place: Place): Promise<AreaProject[]> {
  const groups = new Map<string, PageSale[]>();
  for (const sale of place.sales) {
    if (isBlankPlaceName(sale.project_name)) continue;
    const key = buildingKey(sale.project_name, sale.area_name_en);
    const list = groups.get(key);
    if (list) list.push(sale);
    else groups.set(key, [sale]);
  }
  const top = [...groups].filter(([, sales]) => sales.length >= LOW_SAMPLE_THRESHOLD).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, MAX_PROJECTS);
  return Promise.all(top.map(async ([key, sales]): Promise<AreaProject> => {
    const known = canonicalBuilding(key);
    const name = known ? buildingName(known) : sales[0]!.project_name;
    const question = [name, `${name} in ${place.name}`].find((text) => {
      const plan = demoPlan(text);
      return known !== null && plan.status === "ok" && plan.buildings?.length === 1 && plan.buildings[0] === known && plan.areas.length + plan.communities.length === 0 && plan.propertyType === "any" && plan.rooms === "any" && plan.registration === "any";
    });
    const side = (registration: "ready" | "off-plan") => sideOf(sales.filter((sale) => sale.registration === registration));
    const offPlan = side("off-plan");
    return { name, count: sales.length, offPlan: offPlan.count, readyPsf: side("ready").psf, offPlanPsf: offPlan.psf, question: question ?? null, page: (await buildingPageFor(key))?.slug ?? null };
  }));
}

/** Questions to go on with, about the home that sells most here. */
function questionsFor(place: Place, main: AreaHome | null, hasYield: boolean, newRent: number | null, rent: RentResult | null): string[] {
  if (!main) {
    const mostRented = [...rent?.rows ?? []].sort((a, b) => b.new.count - a.new.count)[0];
    return [
      `Median price of villas in ${place.name}`,
      ...(mostRented ? [`Rent for ${mostRented.home} in ${place.name}`] : []),
      ...(DATA_INFO.historyFrom ? [`How have ${place.name} villa prices changed since ${Math.max(2020, Number(DATA_INFO.historyFrom))}?`] : []),
    ].filter((text) => isAbout(place, text));
  }
  const one = main.home.replace(/s$/, "");
  const price = main.ready.median ?? main.offPlan.median ?? main.all.median!;
  const asking = asShown(price);
  return [
    priceQuestion(main, place.name),
    ...(newRent ? [`Is ${formatAsking(Math.round(newRent))} a fair rent for a ${one} in ${place.name}?`] : []),
    ...(hasYield ? [`Rental yield for ${main.home} in ${place.name}`] : []),
    ...(DATA_INFO.historyFrom ? [`How have ${place.name} ${main.rooms === "studio" ? "studio apartment" : main.rooms === "5+" ? "5+ bed" : `${main.rooms}-bed`} prices changed since ${Math.max(2020, Number(DATA_INFO.historyFrom))}?`] : []),
    `${main.home} in ${place.name} under ${formatAsking(asking)}`,
  ].filter((text) => isAbout(place, text));
}

export async function buildAreaPages(): Promise<AreaPage[]> {
  const sales = (await query<PageSale>("SELECT transaction_id, area_name_en, master_project, project_name, property_type, rooms, registration, price_aed, price_per_sqft\nFROM sales")).filter((sale) => !isUnusual(sale.transaction_id));
  // A place needs 10 sales of at least one kind of home. A handful of unlike sales isn't worth a page.
  // Many villas are, even with no bedroom counts.
  const places = findPlaces(sales).filter(hasPage);
  // A community and the area around it can have the same Arabic name, as Dubai Maritime City does.
  const arabicName = (place: Place): string => {
    const name = arabicPlace(place.name);
    return place.kind === "area" && places.some((other) => other !== place && arabicPlace(other.name) === name) ? `${name} (المنطقة الرسمية)` : name;
  };
  const link = (place: Place): AreaLink => ({ slug: slugFor(place.name), name: place.name, arabicName: arabicName(place) });
  const pages: AreaPage[] = [];
  for (const place of places) {
    const homes = homesOf(place);
    const [main = null] = [...homes].sort((a, b) => b.all.count - a.all.count);
    const rent = await rentsForSales(planFor(place, "any", "any"), [place.resolved]);
    const mainYield = rent?.rows.find((row) => row.type === main?.type && row.rooms === main.rooms)?.yield ?? null;
    const villas = villasOf(place);
    const villasLeftOut = villas ? villas.all.count - homes.filter((home) => home.type === "villa").reduce((sum, home) => sum + home.all.count, 0) : 0;
    const planOf = (home: Pick<AreaHome, "type" | "rooms">) => planFor(place, home.type, home.rooms);
    const trends = [...await trendsFor(homes, planOf, place.resolved), ...(villas && villasLeftOut >= MIN_LEFT_OUT ? await trendsFor([villas], planOf, place.resolved) : [])];
    const areas = [...new Set(place.sales.map((sale) => sale.area_name_en))];
    const parent = place.kind === "community" ? places.find((other) => other.kind === "area" && areas.length === 1 && other.place === areas[0]) : undefined;
    const inside = place.kind === "area" ? places.filter((other) => other.kind === "community" && other.sales.some((sale) => sale.area_name_en === place.place)) : [];
    const subtitle = place.kind === "area" && place.name === place.place ? projectSubtitle(place.sales.map((sale) => ({ master: sale.master_project ?? "", project: sale.project_name }))) : null;
    const others = subtitle?.replace(/^mostly /, "").split(", ").filter((label) => label.toLowerCase() !== place.name.toLowerCase()) ?? [];
    const isCode = /^[A-Z]{2,4}(?: \d)?$/.test(place.name);
    const longName = isCode ? [...place.aliases].sort((a, b) => b.length - a.length)[0] : undefined;
    const offPlan = place.sales.filter((sale) => sale.registration === "off-plan").length;
    pages.push({
      ...link(place), kind: place.kind, place: place.place,
      fullName: longName && longName.length > place.name.length ? longName.replace(/\b\w/g, (letter) => letter.toUpperCase()) : null,
      subtitle: others.length ? `mostly ${others.join(", ")}` : null,
      official: areas.filter((area) => area !== place.name),
      parent: parent ? link(parent) : null, inside: inside.map(link), similar: [],
      period: { from: DATA_INFO.from, to: DATA_INFO.to },
      sales: place.sales.length, offPlan, ready: place.sales.length - offPlan,
      homes, villas, villasLeftOut, otherSales: place.sales.length - homes.reduce((sum, home) => sum + home.all.count, 0) - (villasLeftOut >= MIN_LEFT_OUT ? villasLeftOut : 0),
      main, mainYield, trends, rent, rentTrends: await rentTrendsFor(rent, planOf, place.resolved), projects: (await projectsOf(place)).filter((project, _i, all) => all.length > 1 || project.name !== place.name), questions: questionsFor(place, main, mainYield !== null, rent?.rows.find((row) => row.type === main?.type && row.rooms === main?.rooms)?.new.rent ?? null, rent),
    });
  }
  for (const page of pages) {
    const { main } = page;
    const related = new Set([page.slug, page.parent?.slug, ...page.inside.map((item) => item.slug)]);
    page.similar = !main ? [] : pages.flatMap((other) => {
      const median = related.has(other.slug) ? null : other.homes.find((home) => home.type === main.type && home.rooms === main.rooms)?.all.median;
      return median ? [{ slug: other.slug, name: other.name, arabicName: other.arabicName, gap: Math.abs(Math.log(median / main.all.median!)) }] : [];
    }).sort((a, b) => a.gap - b.gap).slice(0, MAX_SIMILAR).map(({ slug, name, arabicName }) => ({ slug, name, arabicName }));
  }
  const slugs = new Set(pages.map((page) => page.slug));
  if (slugs.size !== pages.length || slugs.has("map")) throw new Error("Two area pages have the same address.");
  return pages;
}

let built: Promise<AreaPage[]> | null = null;
/** Built once, then kept. Not for the Cloudflare Worker: it reads every sale. */
export function getAreaPages(): Promise<AreaPage[]> {
  built ??= buildAreaPages().catch((err: unknown) => {
    built = null;
    throw err;
  });
  return built;
}

export const areaList = (pages: AreaPage[]): AreaListRow[] => pages.map(({ slug, name, arabicName, fullName, subtitle, sales, main, villas, mainYield }) => {
  const shown = main ?? villas;
  return { slug, name, arabicName, fullName, subtitle, sales, home: shown?.home ?? null, ready: shown?.ready.median ?? null, offPlan: shown?.offPlan.median ?? null, yield: mainYield };
});

/** For links to the pages. A community that shares its page with an area is found under both names. */
/** The small map on the home page shows this kind of home, which the most areas have. Ready homes only: off-plan ones cost more per sq ft, so a mix would rank areas by how much is being built. */
const spotOf = (page: AreaPage) => {
  const point = pointFor(page);
  const home = page.homes.find((item) => item.type === "apartment" && item.rooms === "1");
  if (!point || !home || home.ready.psf === null) return null;
  const [x, y] = toMap(point.lat, point.lon);
  return { x: Math.round(x), y: Math.round(y), sales: home.ready.count, psf: home.ready.psf };
};

export const areaDirectory = (pages: AreaPage[], mortgages = loadAreaMortgages()) => pages.map((page) => ({
  slug: page.slug, name: page.name, arabicName: page.arabicName,
  // An official name that needs explaining isn't one people look for.
  wellKnown: page.subtitle === null,
  spot: spotOf(page),
  /** Its page has an estimated mortgage share. */
  mortgages: mortgages?.places[`${page.kind}:${page.place}`] !== undefined,
  places: [`${page.kind}:${page.place}`, ...(page.kind === "community" ? page.official.filter((area) => !pages.some((other) => other.place === area)).map((area) => `area:${area}`) : [])],
}));

/** The question in Arabic, or in English when the Arabic would be read differently. The answer is in Arabic either way. */
export function arabicQuestion(question: string): string {
  const arabic = arabicSentence(question) ?? askablePlace(question);
  if (!arabic || !hasArabic(arabic)) return question;
  const reading = readArabic(arabic);
  return reading && JSON.stringify(demoPlan(reading.english)) === JSON.stringify(demoPlan(question)) ? arabic : question;
}

const arabicLabel = (text: string) => arabicHomes(text, false) ?? text;

export const arabicLink = <T extends AreaLink>(item: T): T => ({ ...item, name: item.arabicName });
/** A check starts in the search box, so on an Arabic page it has to be in Arabic. */
const arabicRange = (range: HomeRange | null): HomeRange | null => {
  const check = range?.check ? arabicQuestion(range.check) : null;
  return range && { ...range, check: check && hasArabic(check) ? check : null };
};
export const arabicHome = (item: AreaHome): AreaHome => ({ ...item, home: arabicLabel(item.home), question: item.question && arabicQuestion(item.question), ranges: { ready: arabicRange(item.ranges.ready), offPlan: arabicRange(item.ranges.offPlan) } });
const LINE_NAMES: Record<string, string> = { Ready: "جاهز", "Off-plan": "على الخارطة", "New contracts": "عقود جديدة", "Renewed contracts": "عقود مجددة" };
export const arabicTrends = (trends: AreaPage["trends"]): AreaPage["trends"] => trends.map((trend) => ({
  home: arabicLabel(trend.home),
  history: {
    ...trend.history, lines: trend.history.lines.map((line) => ({ ...line, label: LINE_NAMES[line.label] ?? line.label })),
    partial: trend.history.partial && { ...trend.history.partial, label: arabicPeriod(trend.history.partial.label) },
  },
}));
export const arabicRent = (rent: RentResult | null): RentResult | null =>
  rent && { ...rent, period: arabicPeriod(rent.period), rows: rent.rows.map((row) => ({ ...row, place: arabicPlace(row.place), home: arabicLabel(row.home) })) };

/** A page in Arabic, with the same figures. */
export function arabicAreaPage(page: AreaPage): AreaPage {
  return {
    ...page,
    name: page.arabicName, fullName: null, subtitle: page.subtitle && arabicPlace(page.subtitle), official: page.official.map(arabicPlace),
    parent: page.parent && arabicLink(page.parent), inside: page.inside.map(arabicLink), similar: page.similar.map(arabicLink),
    homes: page.homes.map(arabicHome), villas: page.villas && arabicHome(page.villas), main: page.main && arabicHome(page.main),
    trends: arabicTrends(page.trends), rent: arabicRent(page.rent), rentTrends: arabicTrends(page.rentTrends),
    projects: page.projects.map((project) => ({ ...project, name: arabicPlace(project.name), question: project.question && arabicQuestion(project.question) })),
    questions: page.questions.map(arabicQuestion).filter(hasArabic),
  };
}

export const arabicAreaList = (rows: AreaListRow[]): AreaListRow[] => rows.map((row) =>
  ({ ...row, name: row.arabicName, fullName: null, subtitle: row.subtitle && arabicPlace(row.subtitle), home: row.home && arabicLabel(row.home) }));
