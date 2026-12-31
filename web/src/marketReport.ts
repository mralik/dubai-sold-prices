// The words and figures of a monthly report, and its share picture. Every sentence is worked out from the figures.

import type { Report } from "../../server/reports";
import type { MarketCounts } from "../../server/market";
import { monthLong, num, salesCount } from "./format";
import { t } from "./language";
import { addUp, against, billions, monthsFor, offPlanShare, sameMonthLastYear, type MarketPeriod } from "./market";
import type { PlaceCardText } from "./placeCard";

/** The month, the one before it and the same one a year earlier. */
export function reportMonth(market: MarketCounts) {
  const months = monthsFor(market, "all");
  return { months, now: months.at(-1)!, before: months.at(-2) ?? null, yearAgo: sameMonthLastYear(months) };
}

/** "8,883 homes were sold in November 2026, for AED 17.9B in total. That's 47% fewer than in November 2025 and 7% fewer than in October 2026." */
export function headline(market: MarketCounts): string {
  const { now, before, yearAgo } = reportMonth(market);
  const first = t("{sales} homes were sold in {month}, for {value} in total.", { sales: num(now.sales), month: monthLong(now.month), value: billions(now.value) });
  const part = (other: typeof before) => (other ? inSentence(against(now.sales, other.sales, other.month, "count")) : null);
  const [year, month] = [part(yearAgo), part(before)];
  return year && month ? `${first} ${t("That's {year}, and {month}.", { year, month })}` : first;
}
const inSentence = (text: string) => text.replace(/^A/, "a");

/** Both years in full, for December. Null in other months. */
export function yearTotals(market: MarketCounts): { now: MarketPeriod; before: MarketPeriod } | null {
  const months = monthsFor(market, "all");
  if (months.length < 24 || !months.at(-1)!.month.endsWith("-12")) return null;
  const year = Number(months.at(-1)!.month.slice(0, 4));
  return { now: addUp(months.slice(-12), String(year)), before: addUp(months.slice(-24, -12), String(year - 1)) };
}

export function reportCard({ market, month }: Pick<Report, "market" | "month">): PlaceCardText {
  const { now, yearAgo } = reportMonth(market);
  const figures = [
    { label: t("Homes sold"), value: num(now.sales) },
    { label: t("Total value"), value: billions(now.value) },
    { label: t("Off-plan share"), value: `${Math.round(offPlanShare(now))}%` },
  ];
  const [name, under] = [t("Dubai property market"), t("Monthly report, {month}", { month: monthLong(month) })];
  const home = yearAgo ? t("Homes sold: {change}", { change: inSentence(against(now.sales, yearAgo.sales, yearAgo.month, "count")) }) : under;
  return { name, under, home, figures, sales: salesCount(now.sales), period: monthLong(month), alt: `${name}. ${under}. ${figures.map(({ label, value }) => `${label} ${value}`).join(t(", "))}. ${home}.` };
}
