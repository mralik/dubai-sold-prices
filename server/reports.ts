// A short report about each month: what sold, where, and how that compares with the month and the year before.
// data/reports.ts works out the figures from the dated sales at every update, so an older report always
// matches the rest of the site. The page is web/src/components/MarketReportView.tsx.

import { existsSync, readFileSync } from "node:fs";
import { pageMeta } from "./areaData";
import { getAreaPages } from "./areaPages";
import { arabicPlace } from "./arabic/names";
import { areaDisplay, buildingPageFor } from "./buildingDirectory";
import { buildingKey, tidyName } from "./buildings";
import { DATA_MODE } from "./dataMode";
import { loadMarket, type MarketCounts } from "./market";
import { monthLongLabel } from "./plan";
import type { QuarterPrice } from "./priceTrend";
import { FIRST_REPORT } from "./thresholds";

export interface AreaCount { /** The official name. */ area: string; sales: number; /** In the month (or year) before. */ before: number }
/** The project behind at least half of an area's change. */
export interface ReportCause { project: string; sales: number; before: number }
export interface ProjectCount { project: string; area: string; sales: number; offPlan: number }

/** One month as data/reports.ts saves it. The totals are in market.json, which the market page uses too. */
export interface MonthReport {
  month: string;
  /** Official areas with any sale. */
  areas: number;
  busiest: AreaCount[];
  more: (AreaCount & { cause: ReportCause | null })[];
  fewer: (AreaCount & { cause: ReportCause | null })[];
  projects: ProjectCount[];
  /** Up to this month only, so a report doesn't change when the quarter goes on. */
  prices: { apartments: QuarterPrice[]; villas: QuarterPrice[] };
  /** In December: the busiest areas of the whole year. */
  year: AreaCount[] | null;
}
export interface SavedReports { /** The day of the official file. */ asOf: string; months: MonthReport[] }

/** "november-2026", in both languages. */
export const reportSlug = (month: string): string => monthLongLabel(month).toLowerCase().replace(" ", "-");

export interface ReportPlace { name: string; subtitle: string | null; /** Its page, if it has one. */ page: string | null }
export interface ReportArea extends ReportPlace { sales: number; before: number; cause: { name: string; page: string | null; sales: number; before: number } | null }
export interface ReportProject extends ReportPlace { sales: number; offPlan: number }
export interface Report extends Pick<MonthReport, "month" | "areas" | "prices"> {
  slug: string;
  asOf: string;
  /** This month and the 12 before it, or two full years in December. */
  market: MarketCounts;
  busiest: ReportArea[]; more: ReportArea[]; fewer: ReportArea[]; projects: ReportProject[]; year: ReportArea[] | null;
  /** The reports before and after this one. */
  previous: { month: string; slug: string } | null;
  next: { month: string; slug: string } | null;
  /** The share picture. Only on the finished site. */
  picture?: string;
}
export interface ReportRow { month: string; slug: string; market: MarketCounts }

function loadReports(): SavedReports | null {
  const file = new URL("../data/processed/reports.json", import.meta.url);
  return DATA_MODE === "dld" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as SavedReports : null;
}

/** Months with a report, oldest first. REPORTS_FROM=2026-11 shows earlier ones on this computer only: a build with it stops before a deploy (data/checkDist.ts). */
export const reportMonths = (): string[] =>
  (loadReports()?.months ?? []).map(({ month }) => month).filter((month) => month >= (process.env.REPORTS_FROM ?? FIRST_REPORT));

const link = (month: string | undefined) => (month ? { month, slug: reportSlug(month) } : null);
export const latestReport = (): { month: string; slug: string } | null => link(reportMonths().at(-1));

/** The months a report compares: 13, or 24 in December for the two years. */
function monthsTo({ apartments, villas }: MarketCounts, month: string): MarketCounts {
  const end = apartments.findIndex((item) => item.month === month) + 1;
  const cut = (list: MarketCounts["apartments"]) => list.slice(Math.max(0, end - 24), end);
  return { apartments: cut(apartments), villas: cut(villas) };
}

/** One report, or the list of them. Null for a month without one. */
export async function reportsData(slug: string | null, language: "en" | "ar") {
  const [saved, market, months] = [loadReports(), loadMarket(), reportMonths()];
  if (slug === null) return { meta: await pageMeta(), reports: market ? [...months].reverse().map((month): ReportRow => ({ month, slug: reportSlug(month), market: monthsTo(market, month) })) : [] };
  const month = months.find((item) => reportSlug(item) === slug);
  const found = saved?.months.find((item) => item.month === month);
  if (!saved || !market || !month || !found) return null;

  const pages = await getAreaPages();
  const inLanguage = (text: string) => (language === "ar" ? arabicPlace(text) : text);
  const areaPlace = (official: string): ReportPlace => {
    // A community that is nearly all of an official area has the page (see findPlaces in areaPages.ts).
    const page = pages.find((item) => item.kind === "area" && item.place === official) ?? pages.find((item) => item.kind === "community" && item.name === areaDisplay(official));
    const subtitle = page?.subtitle ?? null;
    return { name: page ? (language === "ar" ? page.arabicName : page.name) : inLanguage(areaDisplay(official)), subtitle: subtitle && inLanguage(subtitle), page: page?.slug ?? null };
  };
  const projectPlace = async (project: string, area: string) => ({ name: inLanguage(tidyName(project)), page: (await buildingPageFor(buildingKey(project, area)))?.slug ?? null });
  const areaRow = async ({ area, sales, before, cause = null }: AreaCount & { cause?: ReportCause | null }): Promise<ReportArea> =>
    ({ ...areaPlace(area), sales, before, cause: cause && { ...await projectPlace(cause.project, area), sales: cause.sales, before: cause.before } });
  const rows = (list: Parameters<typeof areaRow>[0][]) => Promise.all(list.map(areaRow));
  const at = months.indexOf(month);
  const report: Report = {
    month, slug, asOf: saved.asOf, areas: found.areas, prices: found.prices, market: monthsTo(market, month),
    busiest: await rows(found.busiest), more: await rows(found.more), fewer: await rows(found.fewer), year: found.year && await rows(found.year),
    projects: await Promise.all(found.projects.map(async ({ project, area, sales, offPlan }) => ({ ...await projectPlace(project, area), subtitle: areaPlace(area).name, sales, offPlan }))),
    previous: link(months[at - 1]), next: link(months[at + 1]),
  };
  return { meta: await pageMeta(), report };
}
