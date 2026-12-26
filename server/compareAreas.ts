// The figures behind the page that compares areas: one kind of home, in 2 to 4 places.
//
// They're the same figures as on each area's own page, so the two always agree.

import { pageMeta } from "./areaData";
import { arabicHomes } from "./arabic/homes";
import { arabicPeriod } from "./arabic/write";
import { getAreaPages, type AreaPage, type AreaSide } from "./areaPages";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";
import { partialYear, placeKey, yearsBetween, type History, type PlaceHistory } from "./history";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

/** Sales and median price for each year. The price is null with fewer than 10 sales. */
export type CompareYear = [count: number, price: number | null];

export interface CompareHome {
  /** "apartment-1" */
  id: string;
  home: string;
  sales: number;
  /** Median price per sq ft, ready and off-plan together. */
  psf: number;
  ready: AreaSide;
  offPlan: AreaSide;
  /** New contracts. Null with too few of them. */
  rent: { count: number; median: number } | null;
  yield: number | null;
  /** One entry for each of `years`. Left out when no year has a price. */
  years: { ready?: CompareYear[]; offPlan?: CompareYear[] };
}

export interface ComparePlace { slug: string; name: string; fullName: string | null; sales: number; offPlan: number; homes: CompareHome[] }

export interface AreaComparison { years: string[]; partial: History["partial"]; places: ComparePlace[] }

const homeId = (home: { type: string; rooms: string }) => `${home.type}-${home.rooms}`;

function yearlyPrices(history: PlaceHistory | undefined, key: string, years: string[]): CompareYear[] | undefined {
  const figures = history?.[key] ?? {};
  const line = years.map((year): CompareYear => {
    const [count, price] = figures[year] ?? [0, 0];
    return [count, count < LOW_SAMPLE_THRESHOLD ? null : price];
  });
  return line.some(([, price]) => price !== null) ? line : undefined;
}

function placeFrom(page: AreaPage, history: PlaceHistory | undefined, years: string[]): ComparePlace {
  return {
    slug: page.slug, name: page.name, fullName: page.fullName, sales: page.sales, offPlan: page.offPlan,
    homes: page.homes.map(({ type, rooms, home, all, psf, ready, offPlan }) => {
      const row = page.rent?.rows.find((item) => item.type === type && item.rooms === rooms);
      return {
        id: homeId({ type, rooms }), home, sales: all.count, psf, ready, offPlan,
        rent: row?.new.rent ? { count: row.new.count, median: row.new.rent } : null, yield: row?.yield ?? null,
        years: { ready: yearlyPrices(history, `${type}|${rooms}|ready`, years), offPlan: yearlyPrices(history, `${type}|${rooms}|off-plan`, years) },
      };
    }),
  };
}

async function build(): Promise<AreaComparison & { arabicNames: Map<string, string> }> {
  const pages = await getAreaPages();
  const { historyFrom, to } = DATA_INFO;
  const years = historyFrom ? yearsBetween(historyFrom, to.slice(0, 4)) : [];
  const rows = historyFrom ? await query<{ place: string; data: string }>("SELECT place, data FROM price_history WHERE place NOT LIKE 'building:%'") : [];
  const history = new Map(rows.map((row) => [row.place, JSON.parse(row.data) as PlaceHistory]));
  return {
    years, partial: partialYear(to), arabicNames: new Map(pages.map((page) => [page.slug, page.arabicName])),
    places: pages.map((page) => placeFrom(page, history.get(placeKey({ kind: page.kind, name: page.place })), years)),
  };
}

let built: ReturnType<typeof build> | null = null;
/** Built once, then kept. Not for the Cloudflare Worker: it reads every sale. */
const getComparison = () => (built ??= build().catch((err: unknown) => {
  built = null;
  throw err;
}));

export async function compareData(language: "en" | "ar") {
  const { arabicNames, ...all } = await getComparison();
  if (language === "en") return { meta: await pageMeta(), compare: all };
  const compare: AreaComparison = {
    ...all, partial: all.partial && { ...all.partial, label: arabicPeriod(all.partial.label) },
    places: all.places.map((place) => ({
      ...place, name: arabicNames.get(place.slug)!, fullName: null,
      homes: place.homes.map((home) => ({ ...home, home: arabicHomes(home.home, false) ?? home.home })),
    })),
  };
  return { meta: await pageMeta(), compare };
}
