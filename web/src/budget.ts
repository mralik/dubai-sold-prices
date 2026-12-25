// Text for the budget finder, shared by the page and the share card.

import type { BudgetRow } from "../../server/budget";
import { aed, dirhams, num, salesCount } from "./format";
import { t } from "./language";

/** Keeps every digit of a budget that AED 1.33M would round. */
export const budgetPrice = (budget: number): string => (budget % 10_000 === 0 ? aed(budget) : dirhams(budget));

/** "1,855 of 5,414 sales". */
export const fitText = (row: Pick<BudgetRow, "within" | "count">): string => t("{part} of {sales}", { part: num(row.within), sales: salesCount(row.count) });

/** Matches shareText in server/budget.ts, which writes the same share in the answer. */
export const shareOf = (row: Pick<BudgetRow, "within" | "count" | "pct">): string => (row.within > 0 && row.within / row.count < 0.005 ? "<1%" : `${row.pct}%`);
