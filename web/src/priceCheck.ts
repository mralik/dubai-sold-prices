// Text for the asking-price check, shared by the page, the share card and the report.

import { decimalCommas } from "../../server/decimals";
import type { PriceCheck } from "../../server/priceCheck";
import type { AskResult } from "./api";
import { LOW_SAMPLE_THRESHOLD, FEW_SALES } from "../../server/thresholds";
import { aed, dirhams, num, perSqft, salesCount } from "./format";
import { t } from "./language";

export const DIAL_COLORS = { usual: "var(--gulf-400)", outside: "var(--night-600)", needle: "var(--ink-100)" };

/** The verdict for a price or rent, from where the dial points. */
export const verdictFor = (rank: number): string =>
  rank > 90 ? t("Much higher than most") : rank > 75 ? t("Higher than most") : rank < 10 ? t("Much lower than most") : rank < 25 ? t("Lower than most") : rank >= 70 ? t("Top of the usual range") : rank <= 30 ? t("Bottom of the usual range") : t("In the usual range");

export const checkVerdict = ({ main }: PriceCheck): string => verdictFor(main.rank);

/** Whether the sales are listed closest in size first (closestInSize in server/priceCheck.ts), not newest first. */
export const closestFirst = ({ priceCheck }: Pick<AskResult, "priceCheck">): boolean => Boolean(priceCheck?.sizeSqft);

/** The same question with the home's size added, in the language it was asked in. */
export const withSize = (question: string, size: number): string => {
  const start = question.trim().replace(/[?؟.\s]+$/, "");
  return /[\u0600-\u06ff]/.test(question) ? `${start}، ${size} قدم مربع؟` : `${start}, ${size} sq ft?`;
};

/** The same question about one building. The area stays, and says where the building is. "In" keeps "Dubai Hills, Park Lane" from reading as Hills Park. */
export const withBuilding = (question: string, name: string): string => {
  const start = question.trim().replace(/[?؟.\s]+$/, "");
  return /[\u0600-\u06ff]/.test(question) ? `${start}، في ${name}؟` : `${start}, in ${name}?`;
};

export interface AskedYield { /** In percent. */ value: number; /** The usual one here, at the median price. */ usual: number; /** The yearly rent used, or null for a price per sq ft. */ rent: number | null; /** The size the rent was worked out for, when one was given. */ size: number | null }

/**
 * The gross yield if a ready home is bought at the asking price and let at the usual new rent here.
 * Null when that rent doesn't suit the home, or the price is too far from the usual to mean much.
 */
export function yieldAtPrice({ priceCheck: check, rent }: Pick<AskResult, "priceCheck" | "rent">): AskedYield | null {
  const [row, ...others] = rent?.rows ?? [];
  if (!check || check.main.registration !== "ready" || !row || others.length > 0 || row.yield === null || !row.new.rent) return null;
  const ratio = check.value / check.main.median;
  if (ratio < 0.7 || ratio > 1.5) return null;
  const { rent: yearly, psf } = row.new;
  const percent = (rentUsed: number) => Math.round((rentUsed / check.price) * 1000) / 10;
  // "AED 1,400 per sq ft" has no whole price, so rent per sq ft is set against it.
  if (check.basis === "psf" && check.sizeSqft === null) return psf ? { value: percent(psf), usual: row.yield, rent: null, size: null } : null;
  if (check.sizeSqft === null) return { value: percent(yearly), usual: row.yield, rent: yearly, size: null };
  if (!psf) return null;
  // Rent per sq ft only carries over to a home of about the usual size.
  const relative = check.sizeSqft / (yearly / psf);
  if (relative < 0.7 || relative > 1.4) return null;
  const sized = Math.round((psf * check.sizeSqft) / 1000) * 1000;
  return { value: percent(sized), usual: row.yield, rent: sized, size: check.sizeSqft };
}

/** The yield in a sentence, for the report and the message sent with it. The same figures as on the page. */
export function yieldLines(result: Pick<AskResult, "priceCheck" | "rent">): string[] {
  const found = yieldAtPrice(result);
  if (!found) return [];
  return [
    t("Estimated gross yield at this price: {value}%, against {usual}% at the median price here.", { value: found.value.toFixed(1), usual: found.usual.toFixed(1) }),
    `${rentUsed(found)} ${t("This home's rent may differ. Service charges, empty months, fees and tax aren't taken off.")}`,
  ];
}

export const rentUsed = ({ rent, size, usual }: AskedYield): string =>
  size !== null ? t("It uses the usual new rent per sq ft here: about {rent} a year for {size} sq ft. The {usual}% covers homes of every size.", { rent: dirhams(rent), size: num(size), usual: usual.toFixed(1) })
    : rent === null ? t("It uses the usual new rent per sq ft here.") : t("It uses the usual new rent here, about {rent} a year.", { rent: dirhams(rent) });

/** A note when a price check, or the median for one place, rests on only 10 to 29 sales. */
export function fewSalesNote({ priceCheck, summary, areas, budget, plan }: Pick<AskResult, "priceCheck" | "summary" | "areas" | "budget" | "plan">): string | null {
  const count = priceCheck?.main.count ?? (areas.length > 1 || budget || plan.metric === "count" ? 0 : summary?.count ?? 0);
  return count >= LOW_SAMPLE_THRESHOLD && count < FEW_SALES ? t("Based on only {sales}, so treat this as a rough guide.", { sales: salesCount(count) }) : null;
}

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

/** "20% above the median". */
export const gapText = ({ main: { gapPct } }: PriceCheck): string =>
  gapPct === 0 ? t("About the same as the median") : t(gapPct > 0 ? "{percent}% above the median" : "{percent}% below the median", { percent: Math.abs(gapPct) });

export const cheaperShare = (check: PriceCheck): string => t(check.basis === "psf" ? "{percent}% of similar sales were lower per sq ft" : "{percent}% of similar sales were lower", { percent: check.main.lowerPct });

/** "650 sq ft · AED 2,308 / sq ft", when the home's size was given. */
export const askedSize = (check: PriceCheck): string | null =>
  check.sizeSqft === null ? null : `${t("{size} sq ft", { size: num(check.sizeSqft) })} · ${perSqft(check.price / check.sizeSqft)}`;
