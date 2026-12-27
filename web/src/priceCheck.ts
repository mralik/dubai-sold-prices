// Text for the asking-price check, shared by the page, the share card and the report.

import { decimalCommas } from "../../server/decimals";
import type { PriceCheck } from "../../server/priceCheck";
import { aed, dirhams, perSqft } from "./format";
import { t } from "./language";

export const DIAL_COLORS = { usual: "var(--gulf-400)", outside: "var(--night-600)", needle: "var(--ink-100)" };

/** The verdict for a price or rent, from the share that was lower. It uses the same share as the dial and the sentence, so they can't disagree. */
export const verdictFor = (lowerPct: number): string =>
  lowerPct > 90 ? t("Much higher than most") : lowerPct > 75 ? t("Higher than most") : lowerPct < 10 ? t("Much lower than most") : lowerPct < 25 ? t("Lower than most") : lowerPct >= 70 ? t("Top of the usual range") : lowerPct <= 30 ? t("Bottom of the usual range") : t("In the usual range");

export const checkVerdict = ({ main }: PriceCheck): string => verdictFor(main.lowerPct);

/** The same question with the home's size added, in the language it was asked in. */
export const withSize = (question: string, size: number): string => {
  const start = question.trim().replace(/[?؟.\s]+$/, "");
  return /[\u0600-\u06ff]/.test(question) ? `${start}، ${size} قدم مربع؟` : `${start}, ${size} sq ft?`;
};

const SIZE_TEXT = /^(\d{1,3}(?:[,٬ ]\d{3})+|\d+)([.٫]\d+)?\s*(.*)$/;
const FEET = /^(?:sq\.? ?f(?:oo|ee)?t\.?|square (?:foot|feet)|ft|ft2|ft²|feet|قدم|قدم²|قدم مربعة?)$/;
const METRES = /^(?:sq\.? ?m\.?|sq\.? met(?:re|er)s?|square met(?:re|er)s?|m|m2|m²|met(?:re|er)s?|متر|م²|م2|متر مربع)$/;

/** "1,050", "1,050 sq ft" or "98 sqm" in square feet. Null for anything else, or when it can't be the size of a home. */
export function readSizeText(text: string): number | null {
  const size = readExactSize(text);
  return size === null ? null : Math.round(size);
}

/** The same to two decimals, as sizes are in the records. A limit of 70 sqm is 753.47 sq ft, and 753 would leave out homes of exactly 70. */
export function readExactSize(text: string): number | null {
  const plain = decimalCommas(text).replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).trim().toLowerCase();
  const found = SIZE_TEXT.exec(plain);
  if (!found) return null;
  const [, whole, part = "", unit] = found;
  if (unit && !FEET.test(unit) && !METRES.test(unit)) return null;
  const size = Number(whole!.replace(/\D/g, "") + part.replace("٫", ".")) * (unit && METRES.test(unit) ? 10.7639 : 1);
  return size >= 150 && size <= 50_000 ? Math.round(size * 100) / 100 : null;
}

/** A figure in the unit that was compared. */
export const checkFigure = (check: PriceCheck, value: number): string => (check.basis === "psf" ? perSqft(value) : aed(value));

/** What was asked, with every digit the visitor gave. */
export const askedPrice = (check: PriceCheck): string => (check.basis === "psf" && check.sizeSqft === null ? perSqft(check.price) : check.price % 10_000 === 0 ? aed(check.price) : dirhams(check.price));

export const cheaperShare = (check: PriceCheck): string => t("{percent}% of similar sales were lower", { percent: check.main.lowerPct });
