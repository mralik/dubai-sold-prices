// "Which area had the most sales in November 2026?"
//
// The monthly counts are worked out when the data is prepared (see buildBudgetTable),
// so an answer for the whole city reads nothing from the database.

import type { Answer } from "./answer";
import { formatNumber } from "./answer";
import { homesName, homesOf, loadTable, MAX_ROWS, share, shareText, when } from "./budget";
import { DATA_INFO } from "./dataMode";
import { addMonths, monthLongLabel, type QueryPlan } from "./plan";

export interface BusiestRow {
  name: string;
  subtitle: string | null;
  count: number;
  /** Share of all these sales in Dubai, 0 to 100. */
  pct: number;
  /** Shown as "<1%" when rounding would hide a few sales. */
  share: string;
  /** The question behind the row. */
  question: string;
}

export interface BusiestResult {
  rows: BusiestRow[];
  /** All these sales in Dubai, and how many areas had any. */
  total: number;
  areas: number;
}

const SHOWN_SQL = "-- Counted once, when the data is prepared\nSELECT area_name_en, registration, property_type, rooms, instance_date\nFROM sales";
export const LATE_SALES = "Sales counts for recent months may rise as late registrations are added.";

/** The period as a question says it. Nothing for the usual 12 months. */
function periodWords({ dateFrom, dateTo }: QueryPlan): string {
  if (dateFrom === DATA_INFO.from && dateTo === DATA_INFO.to) return "";
  return dateFrom === dateTo ? ` in ${monthLongLabel(dateFrom)}` : ` from ${monthLongLabel(dateFrom)} to ${monthLongLabel(dateTo)}`;
}

/** The areas with the most sales. */
export async function findBusiest(plan: QueryPlan): Promise<{ refusal: string } | { answer: Answer; busiest: BusiestResult; sql: string }> {
  const table = await loadTable();
  const counts = new Map<string, number>();
  for (const [key, areas] of Object.entries(table.monthly)) {
    const [type, rooms, registration] = key.split("|");
    if ((plan.propertyType !== "any" && type !== plan.propertyType) || (plan.rooms !== "any" && rooms !== plan.rooms) || (plan.registration !== "any" && registration !== plan.registration)) continue;
    for (const [area, months] of Object.entries(areas)) {
      const sales = months.reduce((sum, sold, i) => { const month = addMonths(DATA_INFO.from, i); return month >= plan.dateFrom && month <= plan.dateTo ? sum + sold : sum; }, 0);
      if (sales > 0) counts.set(area, (counts.get(area) ?? 0) + sales);
    }
  }
  const total = [...counts.values()].reduce((sum, sales) => sum + sales, 0);
  if (total === 0) return { refusal: `No sales of ${homesOf(plan)} were recorded ${when(plan)}.` };
  const rows = [...counts].map(([area, count]): BusiestRow => {
    const { name, subtitle, ask } = table.areas[area]!;
    return { name, subtitle, count, pct: share(count, total), share: shareText(count, total), question: `Number of sales of ${homesName(plan)} in ${ask}${periodWords(plan)}` };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const [first, second, third] = rows as [BusiestRow, BusiestRow?, BusiestRow?];
  const sold = plan.propertyType === "any" && plan.rooms === "any" && plan.registration === "any" ? "home sales" : `sales of ${homesOf(plan)}`;
  const tied = rows.filter((row) => row.count === first.count).length;
  const details = [
    ...(tied > 1 ? [`${tied} areas had this number of sales.`]
      : second && third ? [`Next were ${second.name} (${formatNumber(second.count)}) and ${third.name} (${formatNumber(third.count)}).`] : []),
    "Areas with more homes tend to have more sales.",
    ...(plan.dateTo === DATA_INFO.to ? [LATE_SALES] : []),
  ];
  return {
    answer: { headline: `${first.name} had the most ${sold} ${when(plan)}: ${formatNumber(first.count)} of ${formatNumber(total)} across Dubai (${first.share}).`, details },
    busiest: { rows: rows.slice(0, MAX_ROWS), total, areas: rows.length },
    sql: SHOWN_SQL,
  };
}
