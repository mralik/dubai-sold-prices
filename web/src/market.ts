// The sums and sentences on the market page. Every sentence is worked out from the figures.

import type { MarketCounts, MarketMonth } from "../../server/market";
import type { QuarterPrice } from "../../server/priceTrend";
import { monthLong, num } from "./format";
import { isArabic, t } from "./language";

export interface MarketPeriod extends Omit<MarketMonth, "month"> { /** "2026-11", or "2026" for a year. */ key: string }

export const offPlanShare = (period: Omit<MarketPeriod, "key">): number => (period.sales ? (period.offPlan / period.sales) * 100 : 0);
/** Of ready homes only: an off-plan home is rarely mortgaged before handover. */
export const mortgageShare = (period: Omit<MarketPeriod, "key">): number => (period.sales > period.offPlan ? (period.mortgaged / (period.sales - period.offPlan)) * 100 : 0);

export function addUp(months: MarketMonth[], key: string): MarketPeriod {
  const sum = (field: "sales" | "offPlan" | "value" | "mortgaged") => months.reduce((total, month) => total + month[field], 0);
  return { key, sales: sum("sales"), offPlan: sum("offPlan"), value: sum("value"), mortgaged: sum("mortgaged") };
}

export type Homes = "all" | "apartments" | "villas";
export const HOMES: Homes[] = ["all", "apartments", "villas"];

/** What the address asks for: #homes=villas */
export const readHomes = (hash: string): Homes => HOMES.find((item) => item === new URLSearchParams(hash.replace(/^#/, "")).get("homes")) ?? "all";

export type MarketSpan = "months" | "years";
/** #by=year opens the yearly charts. */
export const readSpan = (hash: string): MarketSpan => (new URLSearchParams(hash.replace(/^#/, "")).get("by") === "year" ? "years" : "months");
export const marketHash = (homes: Homes, span: MarketSpan): string => {
  const parts = [homes !== "all" && `homes=${homes}`, span === "years" && "by=year"].filter(Boolean);
  return parts.length ? `#${parts.join("&")}` : "";
};

export const monthsFor = ({ apartments, villas }: MarketCounts, homes: Homes): MarketMonth[] =>
  homes === "all" ? apartments.map((month, i) => ({ ...addUp([month, villas[i]!], month.month), month: month.month })) : homes === "villas" ? villas : apartments;

/** Inside a sentence. */
const homesNoun = (homes: Homes): string =>
  isArabic() ? { all: "المساكن", apartments: "الشقق", villas: "الفلل ومنازل التاون هاوس" }[homes] : { all: "homes", apartments: "apartments", villas: "villas and townhouses" }[homes];

export const byYear = (months: MarketMonth[]): MarketPeriod[] =>
  [...new Set(months.map(({ month }) => month.slice(0, 4)))].map((year) => addUp(months.filter(({ month }) => month.startsWith(year)), year));

export const recentMonths = (months: MarketMonth[], count = 24): MarketPeriod[] => months.slice(-count).map((month) => addUp([month], month.month));

const yearBefore = (month: string) => `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
export const sameMonthLastYear = (months: MarketMonth[]): MarketMonth | null => months.find(({ month }) => month === yearBefore(months.at(-1)!.month)) ?? null;

/** AED 18B, or 18 مليار درهم. */
export const billions = (value: number): string => {
  const text = (value / 1e9).toFixed(1).replace(/\.0$/, "");
  return isArabic() ? `${text} مليار درهم` : `AED ${text}B`;
};

/** "46% fewer than in November 2025". */
export function against(now: number, before: number, month: string, words: "count" | "value"): string {
  const percent = Math.round((now / before - 1) * 100);
  const values = { percent: Math.abs(percent), month: monthLong(month) };
  if (percent === 0) return t("About the same as in {month}", values);
  if (words === "value") return percent < 0 ? t("{percent}% less than in {month}", values) : t("{percent}% more than in {month}", values);
  return percent < 0 ? t("{percent}% fewer than in {month}", values) : t("{percent}% more than in {month}", values);
}

/** This year so far against the same months of last year. Null in January, when the month says it all. */
export function yearLine(months: MarketMonth[], homes: Homes = "all"): string | null {
  const last = months.at(-1)!.month;
  if (last.endsWith("-01")) return null;
  const from = `${last.slice(0, 4)}-01`;
  const between = (start: string, end: string) => months.filter(({ month }) => month >= start && month <= end);
  const own = between(from, last), before = between(yearBefore(from), yearBefore(last));
  if (own.length !== before.length) return null;
  const [now, then] = [addUp(own, from).sales, addUp(before, from).sales];
  const percent = Math.round((now / then - 1) * 100);
  const values = { from: monthLong(from), to: monthLong(last), sales: num(now), homes: homesNoun(homes), percent: Math.abs(percent) };
  return percent < 0 ? t("From {from} to {to}, {sales} {homes} were sold: {percent}% fewer than in the same months a year earlier.", values)
    : percent > 0 ? t("From {from} to {to}, {sales} {homes} were sold: {percent}% more than in the same months a year earlier.", values)
      : t("From {from} to {to}, {sales} {homes} were sold, about as many as in the same months a year earlier.", { from: values.from, to: values.to, sales: values.sales, homes: values.homes });
}

/** "Q4 2026". */
export const quarterName = (quarter: string): string => t("Q{quarter} {year}", { quarter: quarter.slice(5), year: quarter.slice(0, 4) });

/** The newest quarter against the same one a year earlier, in percent. Null without that quarter. */
export function yearlyPriceChange(prices: QuarterPrice[]): number | null {
  const last = prices.at(-1);
  const before = last && prices.find(({ quarter }) => quarter === yearBefore(last.quarter));
  return last && before ? ((100 + last.change) / (100 + before.change) - 1) * 100 : null;
}

/** "Apartments: 5% lower than a year earlier, and 50% higher than in Q1 2020." */
export function priceLine(prices: QuarterPrice[], name: string): string | null {
  const year = yearlyPriceChange(prices);
  if (year === null) return null;
  const moved = (change: number, since: "year" | "start"): string => {
    const values = { percent: Math.abs(Math.round(change)), quarter: quarterName(prices[0]!.quarter) };
    if (values.percent === 0) return since === "year" ? t("about the same as a year earlier") : t("about the same as in {quarter}", { quarter: values.quarter });
    if (since === "year") return change < 0 ? t("{percent}% lower than a year earlier", { percent: values.percent }) : t("{percent}% higher than a year earlier", { percent: values.percent });
    return change < 0 ? t("{percent}% lower than in {quarter}", values) : t("{percent}% higher than in {quarter}", values);
  };
  return t("{homes}: {year}, and {start}.", { homes: name, year: moved(year, "year"), start: moved(prices.at(-1)!.change, "start") });
}
