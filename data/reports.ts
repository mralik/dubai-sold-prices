// Works out the monthly reports (server/reports.ts) from every sale since 2015:
//   data/processed/reports.json
//
// It runs with the market page's figures (data/market.ts).

import { rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { addMonths } from "../server/plan";
import { buildPriceTrend } from "../server/priceTrend";
import { isBlankPlaceName } from "../server/projectLabel";
import type { AreaCount, MonthReport, ProjectCount, ReportCause, SavedReports } from "../server/reports";
import type { SaleRecord } from "../server/sampleData";
import { CHANGE_ROWS, MIN_CHANGE, MIN_CHANGE_SALES } from "../server/thresholds";

/** The first month worked out, so the page can be tried before the first public report (FIRST_REPORT). */
const REPORTS_FROM = "2025-12";
/** Rows in the lists of areas and projects. */
const REPORT_ROWS = 10;

export type ReportSale = Pick<SaleRecord, "instance_date" | "area_name_en" | "project_name" | "property_type" | "rooms" | "registration" | "price_per_sqft">;

function countBy(sales: ReportSale[], key: (sale: ReportSale) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const sale of sales) { const at = key(sale); if (at !== null) counts.set(at, (counts.get(at) ?? 0) + 1); }
  return counts;
}
const byArea = (sales: ReportSale[]) => countBy(sales, (sale) => sale.area_name_en);
/** Names differ only by capitals and spaces between some sales of one project. */
const projectKey = (sale: ReportSale) => (isBlankPlaceName(sale.project_name) ? null : `${sale.project_name.trim().toLowerCase()}|${sale.area_name_en}`);
const mostFirst = (a: AreaCount, b: AreaCount) => b.sales - a.sales || (a.area < b.area ? -1 : 1);

function areaRows(now: ReportSale[], before: ReportSale[]): AreaCount[] {
  const [own, old] = [byArea(now), byArea(before)];
  return [...new Set([...own.keys(), ...old.keys()])].map((area) => ({ area, sales: own.get(area) ?? 0, before: old.get(area) ?? 0 })).sort(mostFirst);
}

export function buildReport(all: ReportSale[], month: string): MonthReport {
  const earlier = all.filter((sale) => sale.instance_date.slice(0, 7) <= month);
  const inMonth = (at: string) => earlier.filter((sale) => sale.instance_date.startsWith(at));
  const [now, before] = [inMonth(month), inMonth(addMonths(month, -1))];
  const areas = areaRows(now, before);
  const names = new Map([...before, ...now].map((sale) => [projectKey(sale), sale.project_name.trim()]));
  const [projectsNow, projectsBefore] = [countBy(now, projectKey), countBy(before, projectKey)];
  const partsOf = (key: string): { project: string; area: string } => ({ project: names.get(key)!, area: key.slice(key.indexOf("|") + 1) });
  const change = ({ sales, before: old }: { sales: number; before: number }) => sales - old;

  const causeOf = (row: AreaCount): ReportCause | null => {
    const parts = [...new Set([...projectsNow.keys(), ...projectsBefore.keys()])].filter((key) => key.endsWith(`|${row.area}`))
      .map((key) => ({ project: partsOf(key).project, sales: projectsNow.get(key) ?? 0, before: projectsBefore.get(key) ?? 0 }))
      .sort((a, b) => (change(b) - change(a)) * Math.sign(change(row)) || (a.project < b.project ? -1 : 1));
    return parts[0] && change(parts[0]) / change(row) >= 0.5 ? parts[0] : null;
  };
  const moved = areas.filter((row) => Math.max(row.sales, row.before) >= MIN_CHANGE_SALES && Math.abs(change(row)) >= row.before * MIN_CHANGE);
  const changes = (sign: 1 | -1) => moved.filter((row) => change(row) * sign > 0).sort((a, b) => (change(b) - change(a)) * sign || mostFirst(a, b)).slice(0, CHANGE_ROWS).map((row) => ({ ...row, cause: causeOf(row) }));

  const offPlan = countBy(now.filter((sale) => sale.registration === "off-plan"), projectKey);
  const projects = [...projectsNow].map(([key, sales]): ProjectCount => ({ ...partsOf(key), sales, offPlan: offPlan.get(key) ?? 0 }))
    .sort((a, b) => b.sales - a.sales || (a.project < b.project ? -1 : 1)).slice(0, REPORT_ROWS);
  const year = Number(month.slice(0, 4));
  const prices = (apartments: boolean) => buildPriceTrend(earlier.filter((sale) => (sale.property_type === "apartment") === apartments), month);
  return {
    month, areas: areas.filter((row) => row.sales > 0).length, busiest: areas.slice(0, REPORT_ROWS), more: changes(1), fewer: changes(-1), projects,
    prices: { apartments: prices(true), villas: prices(false) },
    year: month.endsWith("-12") ? areaRows(inMonth(`${year}-`), inMonth(`${year - 1}-`)).slice(0, REPORT_ROWS) : null,
  };
}

/** `sales` are all sales without the unusually low prices, and `to` the newest full month. */
export async function writeReports(sales: ReportSale[], to: string, asOf: string): Promise<void> {
  const months: MonthReport[] = [];
  for (let month = REPORTS_FROM; month <= to; month = addMonths(month, 1)) months.push(buildReport(sales, month));
  const out = resolve("data/processed/reports.json");
  await writeFile(`${out}.tmp`, JSON.stringify({ asOf, months } satisfies SavedReports), "utf8");
  await rename(`${out}.tmp`, out);
  console.log(`Worked out ${months.length} monthly reports, ${months[0]?.month} to ${months.at(-1)?.month}.`);
}
