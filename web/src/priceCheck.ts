// Text for the asking-price check, shared by the page, the share card and the report.

import type { PriceCheck } from "../../server/priceCheck";
import { aed, dirhams, perSqft } from "./format";
import { t } from "./language";

export const DIAL_COLORS = { usual: "var(--gulf-400)", outside: "var(--night-600)", needle: "var(--ink-100)" };

/** Where the price sits against the middle half of similar sales. */
export function checkVerdict({ value, main }: PriceCheck): string {
  return value > main.p75 ? t("Higher than usual") : value < main.p25 ? t("Lower than usual") : t("In the usual range");
}

/** A figure in the unit that was compared. */
export const checkFigure = (check: PriceCheck, value: number): string => (check.basis === "psf" ? perSqft(value) : aed(value));

/** What was asked, with every digit the visitor gave. */
export const askedPrice = (check: PriceCheck): string => (check.basis === "psf" && check.sizeSqft === null ? perSqft(check.price) : check.price % 10_000 === 0 ? aed(check.price) : dirhams(check.price));

export const cheaperShare = (check: PriceCheck): string => t("{percent}% of similar sales were lower", { percent: check.main.lowerPct });
