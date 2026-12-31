// The sums and sentences on the market page. Every sentence is worked out from the figures.

import type { MarketCounts, MarketMonth, PriceRanges, RangeCount } from "../../server/market";
import type { PageMeta } from "./api";
import type { QuarterPrice } from "../../server/priceTrend";
import { MIN_READY_SALES } from "../../server/thresholds";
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

/** The last 24 months, this year beside last year, or every year. */
export type MarketSpan = "months" | "compare" | "years";
/** #by=year opens the yearly charts, and #by=compare the two years side by side. */
export const readSpan = (hash: string): MarketSpan => ({ year: "years", compare: "compare" } as const)[new URLSearchParams(hash.replace(/^#/, "")).get("by") as "year"] ?? "months";
/** What the sales chart counts. */
export type Measure = "sales" | "value";
/** #show=value opens the total value. */
export const readMeasure = (hash: string): Measure => (new URLSearchParams(hash.replace(/^#/, "")).get("show") === "value" ? "value" : "sales");
export const marketHash = (homes: Homes, span: MarketSpan, measure: Measure = "sales"): string => {
  const parts = [homes !== "all" && `homes=${homes}`, span !== "months" && `by=${span === "years" ? "year" : span}`, measure === "value" && "show=value"].filter(Boolean);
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

/** The same words after a colon or a comma. */
export const inSentence = (text: string): string => text.replace(/^A/, "a");

/** January to December, this year beside last year. A month that isn't in yet has no figure. */
export function yearPairs(months: MarketMonth[], measure: Measure): { years: [now: string, before: string]; rows: { month: string; now: number | null; before: number | null }[] } {
  const year = months.at(-1)!.month.slice(0, 4), last = String(Number(year) - 1);
  const at = (month: string) => months.find((item) => item.month === month)?.[measure] ?? null;
  return { years: [year, last], rows: Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((month) => ({ month: `${year}-${month}`, now: at(`${year}-${month}`), before: at(`${last}-${month}`) })) };
}

/** What moved since the same month a year earlier. It says where, never why. Empty without that month. */
export function changes(months: MarketMonth[]): string[] {
  const now = months.at(-1)!, before = sameMonthLastYear(months);
  if (!before) return [];
  const ready = (month: MarketMonth) => month.sales - month.offPlan;
  const month = monthLong(before.month);
  const moved = (own: number, old: number) => ({ change: inSentence(against(own, old, before.month, "count")), now: num(own), before: num(old) });
  const lines: string[] = [];
  if (before.offPlan > 0) lines.push(t("Off-plan sales: {change} ({now}, from {before}).", moved(now.offPlan, before.offPlan)));
  if (ready(before) > 0) lines.push(t("Ready sales: {change} ({now}, from {before}).", moved(ready(now), ready(before))));

  // Which of the two moved the total most. Its usual weight is beside it, because the larger part always moves the total more.
  const total = now.sales - before.sales, parts = [now.offPlan - before.offPlan, ready(now) - ready(before)] as const;
  if (Math.abs(total) >= before.sales * 0.05 && parts.every((part) => part * total > 0)) {
    const offPlan = Math.abs(parts[0]) >= Math.abs(parts[1]);
    const values = { share: Math.round(((offPlan ? parts[0] : parts[1]) / total) * 100), usual: Math.round(((offPlan ? before.offPlan : ready(before)) / before.sales) * 100), month };
    lines.push(offPlan
      ? total < 0 ? t("Off-plan made up {share}% of the fall. It was {usual}% of all sales in {month}.", values) : t("Off-plan made up {share}% of the rise. It was {usual}% of all sales in {month}.", values)
      : total < 0 ? t("Ready homes made up {share}% of the fall. They were {usual}% of all sales in {month}.", values) : t("Ready homes made up {share}% of the rise. They were {usual}% of all sales in {month}.", values));
  }

  if (Math.min(ready(now), ready(before)) >= MIN_READY_SALES && before.mortgaged > 0) {
    const [from, to] = [Math.round(mortgageShare(before)), Math.round(mortgageShare(now))];
    const text = t("Ready homes with a mortgage (estimated): {change} ({now}, from {before}).", moved(now.mortgaged, before.mortgaged));
    const share = from === to ? t("Their share of ready sales stayed at {to}%.", { to }) : t("Their share of ready sales went from {from}% to {to}%.", { from, to });
    // A share can rise while the number falls, which reads as good news when it isn't.
    const twist = to > from && now.mortgaged < before.mortgaged ? t("The share rose because other ready sales fell by more.") : to < from && now.mortgaged > before.mortgaged ? t("The share fell because other ready sales rose by more.") : "";
    lines.push([text, share, twist].filter(Boolean).join(" "));
  }

  // One month can be odd, so say how long it has gone on.
  const way = Math.sign(total);
  let first = "";
  for (const item of [...months].reverse()) {
    const old = months.find((other) => other.month === yearBefore(item.month));
    if (!old || !way || Math.sign(item.sales - old.sales) !== way) break;
    first = item.month;
  }
  if (first && first <= (months.at(-3)?.month ?? "")) lines.push(way < 0 ? t("Total sales have been lower than a year earlier in every month since {month}.", { month: monthLong(first) }) : t("Total sales have been higher than a year earlier in every month since {month}.", { month: monthLong(first) }));
  return lines;
}

/** How many of the footer's sales the market figures leave out for their price, so the two totals can be matched. Nothing if the two cover different months. */
export function leftOutLine(figures: MarketCounts, meta: Pick<PageMeta, "dataFrom" | "dataTo" | "totalSales"> | null): string | null {
  const months = monthsFor(figures, "all").slice(-12);
  if (!meta || months[0]?.month !== meta.dataFrom || months.at(-1)?.month !== meta.dataTo) return null;
  const left = meta.totalSales - addUp(months, "").sales;
  return left > 0 ? t("This leaves out {left} of the {total} sales from {from} to {to}.", { left: num(left), total: num(meta.totalSales), from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) }) : null;
}

/** Sales by price for the chosen homes. */
export const rangesFor = ({ apartments, villas }: PriceRanges, homes: Homes): RangeCount[] =>
  homes === "all" ? apartments.map((count, i) => ({ offPlan: count.offPlan + villas[i]!.offPlan, ready: count.ready + villas[i]!.ready })) : homes === "villas" ? villas : apartments;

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
