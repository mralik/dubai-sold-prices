// Reads office and shop sales from the same official export as the homes, with its own rules.
// The homes' import (data/importer.ts) isn't used or changed.

import { addMonths } from "../server/plan";
import { COMMERCIAL_KINDS, KIND_SLUGS, LEFT_OUT_REASONS, type CommercialKind, type CommercialSale, type LeftOutReason } from "../server/commercial";
import { findLeftOut } from "../server/commercialLeftOut";
import { classify, type MarketCategory, type PropertyKind } from "../server/propertyClassification";
import { usableArabicName } from "./arabicNames";
import { DLD_MAPPING as m } from "./dldMapping";
import { rows, sqlIdentifier as q, sqlString as s, withDuckDb } from "./duckdb";

export const REJECTIONS = {
  invalid_date: "The date can't be read",
  not_sale: "A mortgage or a gift, not a sale",
  invalid_status: "Neither ready nor off-plan",
  invalid_price: "No price",
  invalid_size: "No size",
  duplicate: "The same transaction number twice",
} as const;
export type Rejection = keyof typeof REJECTIONS;

export interface ClassCount { usage: string; type: string; subType: string; category: MarketCategory; kind: PropertyKind; /** Sales in the 12 months. */ sales: number }

export interface CommercialReport {
  from: string;
  to: string;
  historyFrom: string;
  /** Rows of offices and shops since `historyFrom`, up to `to`. */
  read: number;
  kept: number;
  rejected: Partial<Record<Rejection, number>>;
  /** Sales in the 12 months, counted and left out. */
  recent: Record<CommercialKind, { counted: number; ready: number; offPlan: number; leftOut: Partial<Record<LeftOutReason, number>> }>;
  byMonth: Record<string, Record<CommercialKind, number>>;
  /** Left out in earlier years. */
  olderLeftOut: number;
  procedures: { name: string; sales: number }[];
  classes: ClassCount[];
  warnings: string[];
}

/** Months without a single counted office sale, or without a shop sale: "2026-03 (offices and shops)". Data is missing then: there were some of each in every month since 2015, even if only 3 shops in April 2020. */
export function emptyMonths(sales: CommercialSale[], from: string, to: string): string[] {
  const found = new Set(sales.filter((sale) => !sale.leftOut).map((sale) => `${sale.kind} ${sale.instance_date.slice(0, 7)}`));
  const empty: string[] = [];
  for (let month = from; month <= to; month = addMonths(month, 1)) {
    const none = COMMERCIAL_KINDS.filter((kind) => !found.has(`${kind} ${month}`));
    if (none.length) empty.push(`${month} (${none.map((kind) => KIND_SLUGS[kind]).join(" and ")})`);
  }
  return empty;
}

const COLUMNS = { ...m, type: "property_type_en", building: "building_name_en", buildingArabic: "building_name_ar", projectArabic: "project_name_ar" } as const;
/** No office or shop has sold for this much per sq ft. One that does needs a look before it's published. */
const LOOK_AT_PSF = 20_000;

export async function importCommercial(input: string, range: { from: string; to: string; historyFrom: string }): Promise<{ sales: CommercialSale[]; arabic: Record<string, string>; report: CommercialReport }> {
  return withDuckDb(async (db) => {
    const source = `read_csv(${s(input)}, header = true, all_varchar = true, null_padding = true)`;
    const columns = new Set((await rows(db, `DESCRIBE SELECT * FROM ${source}`)).map((row) => String(row.column_name)));
    const missing = Object.values(COLUMNS).filter((column) => !columns.has(column));
    if (missing.length) throw new Error(`The export has no ${missing.join(", ")} column, so office and shop sales can't be read.`);
    const text = (name: string) => `trim(coalesce(${q(name)}, ''))`;
    const number = (name: string) => `try_cast(regexp_replace(${text(name)}, '[^0-9.-]', '', 'g') AS DOUBLE)`;
    const date = `try_cast(${q(COLUMNS.date)} AS DATE)`;
    const inWindow = (from: string) => `strftime(${date}, '%Y-%m') BETWEEN ${s(from)} AND ${s(range.to)}`;
    const isSale = `lower(${text(COLUMNS.transactionGroup)}) IN ('sales', 'sale')`;

    // Every official combination in the whole file, so that a new one is noticed whatever its date.
    const classes = (await rows(db, `SELECT ${text(COLUMNS.usage)} AS usage, ${text(COLUMNS.type)} AS type, ${text(COLUMNS.propertySubType)} AS sub_type, count(*) FILTER (WHERE ${isSale} AND ${inWindow(range.from)}) AS sales FROM ${source} GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1, 2, 3`))
      .map((row): ClassCount => {
        const official = { usage: String(row.usage), type: String(row.type), subType: String(row.sub_type) };
        return { ...official, ...classify(official), sales: Number(row.sales) };
      });
    const wanted = COMMERCIAL_KINDS.flatMap((kind, index) => classes.filter((item) => item.category === "commercial" && item.kind === kind)
      .map((item) => `WHEN ${text(COLUMNS.usage)} = ${s(item.usage)} AND ${text(COLUMNS.type)} = ${s(item.type)} AND ${text(COLUMNS.propertySubType)} = ${s(item.subType)} THEN ${index}`));
    if (!wanted.length) throw new Error("The export has no offices or shops. The official names may have changed: see server/propertyClassification.ts.");

    await db.run(`CREATE TEMP TABLE found AS SELECT *,
        CASE WHEN date IS NULL THEN 'invalid_date' WHEN NOT is_sale THEN 'not_sale' WHEN status IS NULL THEN 'invalid_status'
          WHEN price IS NULL OR price <= 0 THEN 'invalid_price' WHEN sqm IS NULL OR sqm <= 0 THEN 'invalid_size'
          WHEN row_number() OVER (PARTITION BY id, is_sale ORDER BY date DESC, price DESC) > 1 THEN 'duplicate' END AS rejected
      FROM (SELECT ${text(COLUMNS.transactionId)} AS id, ${date} AS date, CASE ${wanted.join(" ")} END AS kind, ${isSale} AS is_sale,
        CASE lower(${text(COLUMNS.registration)}) WHEN 'existing properties' THEN 'ready' WHEN 'off-plan properties' THEN 'off-plan' END AS status,
        ${text(COLUMNS.area)} AS area, ${text(COLUMNS.masterProject)} AS master, ${text(COLUMNS.project)} AS project, ${text(COLUMNS.building)} AS building,
        ${text(COLUMNS.projectArabic)} AS project_ar, ${text(COLUMNS.buildingArabic)} AS building_ar, ${text(COLUMNS.procedure)} AS procedure,
        ${number(COLUMNS.priceAed)} AS price, ${number(COLUMNS.sizeSqm)} AS sqm
        FROM ${source}) WHERE kind IS NOT NULL AND (date IS NULL OR strftime(date, '%Y-%m') BETWEEN ${s(`${range.historyFrom}-01`)} AND ${s(range.to)})`);

    const rejected: CommercialReport["rejected"] = {};
    for (const row of await rows(db, "SELECT rejected, count(*) AS n FROM found WHERE rejected IS NOT NULL GROUP BY 1 ORDER BY 2 DESC")) rejected[String(row.rejected) as Rejection] = Number(row.n);
    const raw = await rows(db, `SELECT id, strftime(date, '%Y-%m-%d') AS date, kind, status, area, master, project, building, project_ar, building_ar,
      round(sqm * 10.7639, 2)::DOUBLE AS size, round(price)::DOUBLE AS price, round(price / (sqm * 10.7639), 2)::DOUBLE AS psf FROM found WHERE rejected IS NULL ORDER BY date DESC, id DESC`);

    const arabic: Record<string, string> = {};
    const checked = raw.map((row) => {
      for (const [english, name] of [[row.project, row.project_ar], [row.building, row.building_ar]].map((pair) => pair.map(String)) as [string, string][]) {
        const usable = english && !arabic[english] ? usableArabicName(english, name) : null;
        if (usable) arabic[english] = usable;
      }
      return {
        transaction_id: String(row.id), instance_date: String(row.date), kind: COMMERCIAL_KINDS[Number(row.kind)]!, area_name_en: String(row.area), master_project: String(row.master),
        project_name: String(row.project), building_name: String(row.building), registration: row.status as CommercialSale["registration"],
        size_sqft: Number(row.size), price_aed: Number(row.price), price_per_sqft: Number(row.psf),
      };
    });
    const leftOut = findLeftOut(checked, range.from);
    const sales = checked.map((sale): CommercialSale => ({ ...sale, leftOut: leftOut.get(sale.transaction_id) ?? null }));

    const recentSales = sales.filter((sale) => sale.instance_date >= `${range.from}-01`);
    const recent = Object.fromEntries(COMMERCIAL_KINDS.map((kind) => {
      const all = recentSales.filter((sale) => sale.kind === kind), counted = all.filter((sale) => !sale.leftOut);
      const ready = counted.filter((sale) => sale.registration === "ready").length;
      return [kind, { counted: counted.length, ready, offPlan: counted.length - ready, leftOut: Object.fromEntries(LEFT_OUT_REASONS.map((reason) => [reason, all.filter((sale) => sale.leftOut === reason).length]).filter(([, count]) => count)) }];
    })) as CommercialReport["recent"];
    // Every month is listed, so that one without a sale is noticed too.
    const byMonth: CommercialReport["byMonth"] = {};
    for (let month = range.from; month <= range.to; month = addMonths(month, 1)) byMonth[month] = { office: 0, shop: 0 };
    for (const sale of recentSales) if (!sale.leftOut) byMonth[sale.instance_date.slice(0, 7)]![sale.kind] += 1;
    const procedures = (await rows(db, `SELECT procedure, count(*) AS n FROM found WHERE rejected IS NULL AND strftime(date, '%Y-%m') >= ${s(range.from)} GROUP BY 1 ORDER BY 2 DESC, 1`)).map((row) => ({ name: String(row.procedure), sales: Number(row.n) }));

    const warnings: string[] = [];
    const names = (item: ClassCount) => `${item.usage || "–"} / ${item.type || "–"} / ${item.subType || "–"}`;
    for (const item of classes.filter(({ category }) => category === "unknown")) warnings.push(`New official class, not used anywhere: ${names(item)} (${item.sales} sales in the 12 months). Add it to server/propertyClassification.ts.`);
    const high = recentSales.filter((sale) => !sale.leftOut && sale.price_per_sqft > LOOK_AT_PSF);
    if (high.length) warnings.push(`${high.length} counted sales above AED ${LOOK_AT_PSF.toLocaleString("en-US")} per sq ft: ${high.slice(0, 5).map((sale) => sale.transaction_id).join(", ")}.`);
    const lost = sum(Object.values(rejected)) - (rejected.not_sale ?? 0);
    if (lost > raw.length * 0.01) warnings.push(`${lost} office and shop sales couldn't be read, more than 1% of them.`);
    for (const kind of COMMERCIAL_KINDS) {
      const months = Object.values(byMonth).map((month) => month[kind]), average = sum(months) / Math.max(1, months.length);
      const low = Object.entries(byMonth).filter(([, month]) => month[kind] < average * 0.5).map(([month, count]) => `${month} (${count[kind]})`);
      if (low.length) warnings.push(`${kind === "office" ? "Office" : "Shop"} sales are below half of the monthly average (${Math.round(average)}) in ${low.join(", ")}.`);
      const share = sum(Object.values(recent[kind].leftOut)) / Math.max(1, recent[kind].counted);
      if (share > 0.03) warnings.push(`${(share * 100).toFixed(1)}% of ${kind} sales are left out, more than 3%. Check the rules in server/commercial.ts.`);
    }
    return {
      sales, arabic,
      report: { ...range, read: raw.length + sum(Object.values(rejected)), kept: sales.length, rejected, recent, byMonth, olderLeftOut: leftOut.size - recentSales.filter((sale) => sale.leftOut).length, procedures, classes, warnings },
    };
  });
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
