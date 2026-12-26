// Text for the answers about a price or rent limit, shared by the page, the share card and the report.

import type { BudgetResult, BudgetRow } from "../../server/budget";
import { aed, contractsCount, dirhams, num, salesCount } from "./format";
import { t } from "./language";

/** Keeps every digit of a budget that AED 1.33M would round. */
export const budgetPrice = (budget: number): string => (budget % 10_000 === 0 ? aed(budget) : dirhams(budget));

type Limited = Pick<BudgetResult, "budget" | "from" | "of">;
const isRent = ({ of }: Pick<BudgetResult, "of">) => of === "rent";
/** Rents show every digit, like the rest of the site. */
const amount = (budget: Limited, value: number) => (isRent(budget) ? dirhams(value) : budgetPrice(value));

/** "Up to AED 1M", "AED 1M or more", "AED 1M to AED 2M". */
export function limitText(budget: Limited): string {
  const { from, budget: to } = budget;
  if (from !== null && to !== null) return t("{from} to {to}", { from: amount(budget, from), to: amount(budget, to) });
  return from !== null ? t("{price} or more", { price: amount(budget, from) }) : t("Up to {price}", { price: amount(budget, to!) });
}

/** "1,000 sq ft or more", "800 to 1,000 sq ft". */
export function sizeText({ from, to }: { from: number | null; to: number | null }): string {
  if (from !== null && to !== null) return t("{from} to {to} sq ft", { from: num(from), to: num(to) });
  return from !== null ? t("{size} sq ft or more", { size: num(from) }) : t("{size} sq ft or less", { size: num(to) });
}

export const limitHeading = (budget: Limited): string => {
  if (isRent(budget)) return t("Past yearly rents: {range}", { range: limitText(budget) });
  return budget.from === null ? t("Past sales up to {price}", { price: budgetPrice(budget.budget!) }) : t("Past sales: {range}", { range: limitText(budget) });
};

/** The heading over the counts, the bars and the listed sales. */
export const withinLabel = (budget: Limited): string => (isRent(budget) ? t("Contracts in this range") : budget.from === null ? t("Sales within the budget") : t("Sales in this price range"));
export const usualLabel = (budget: Limited): string => (isRent(budget) ? t("Usual rent a year") : t("Usual price"));
export const usualValue = (budget: Limited, row: Pick<BudgetRow, "median">): string => (isRent(budget) ? dirhams(row.median) : aed(row.median));

/** "1,855 of 5,414 sales". */
export const fitText = (row: Pick<BudgetRow, "within" | "count" | "estimated">, of: BudgetResult["of"] = "sale"): string =>
  (of === "rent" ? t(row.estimated ? "about {part} of {sales}" : "{part} of {sales}", { part: num(row.within), sales: contractsCount(row.count) }) : t("{part} of {sales}", { part: num(row.within), sales: salesCount(row.count) }));

/** Matches shareText in server/budget.ts, which writes the same share in the answer. */
export const shareOf = (row: Pick<BudgetRow, "within" | "count" | "pct">): string => (row.within > 0 && row.within / row.count < 0.005 ? "<1%" : `${row.pct}%`);
