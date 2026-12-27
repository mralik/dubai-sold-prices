// Text for the asking-price check, shared by the page, the share card and the report.

import type { PriceCheck } from "../../server/priceCheck";
import { aed, dirhams, perSqft } from "./format";
import { t } from "./language";

export const DIAL_COLORS = { usual: "var(--gulf-400)", outside: "var(--night-600)", needle: "var(--ink-100)" };

/** The verdict for a price or rent, from the share that was lower. It uses the same share as the dial and the sentence, so they can't disagree. */
export const verdictFor = (lowerPct: number): string =>
  lowerPct > 90 ? t("Much higher than most") : lowerPct > 75 ? t("Higher than most") : lowerPct < 10 ? t("Much lower than most") : lowerPct < 25 ? t("Lower than most") : t("In the usual range");

export const checkVerdict = ({ main }: PriceCheck): string => verdictFor(main.lowerPct);

/** The same question with the home's size added, in the language it was asked in. */
export const withSize = (question: string, size: number): string => {
  const start = question.trim().replace(/[?؟.\s]+$/, "");
  return /[\u0600-\u06ff]/.test(question) ? `${start}، ${size} قدم مربع؟` : `${start}, ${size} sq ft?`;
};

/** "1,050 sq ft" as a number. Null when it can't be the size of a home. */
export function readSizeText(text: string): number | null {
  const size = Number(text.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/[^\d.]/g, ""));
  return size >= 150 && size <= 50_000 ? Math.round(size) : null;
}

/** A figure in the unit that was compared. */
export const checkFigure = (check: PriceCheck, value: number): string => (check.basis === "psf" ? perSqft(value) : aed(value));

/** What was asked, with every digit the visitor gave. */
export const askedPrice = (check: PriceCheck): string => (check.basis === "psf" && check.sizeSqft === null ? perSqft(check.price) : check.price % 10_000 === 0 ? aed(check.price) : dirhams(check.price));

export const cheaperShare = (check: PriceCheck): string => t("{percent}% of similar sales were lower", { percent: check.main.lowerPct });
