import { arabicCount, arabicMoney, arabicMonth, ARABIC_MONTHS } from "../../server/arabic/letters";
import { isArabic, t } from "./language";

export const num = (n: number | null | undefined): string => (n === null || n === undefined ? "–" : Math.round(n).toLocaleString("en-US"));

/** For sentences on the page: a line never ends between the dirham symbol and its number. */
export const keepAmounts = (text: string): string => text.replace(/\bAED (?=\d)/g, "AED\u00a0");

/** AED 1.1M, or 1.1 مليون درهم. */
export const aed = (n: number | null | undefined): string => {
  if (n === null || n === undefined) return "–";
  const text = n >= 1_000_000 ? `AED ${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`
    : n >= 1_000 ? `AED ${Math.round(n / 1_000)}K`
      : `AED ${num(n)}`;
  return isArabic() ? arabicMoney(text) : text;
};

/** The same without the currency, for chart axes. */
export const aedAxis = (n: number): string => aed(n).replace("AED ", "").replace(" درهم", "");

/** Every digit: AED 1,234, or 1,234 درهم. */
export const dirhams = (n: number | null | undefined): string =>
  (n === null || n === undefined ? "–" : isArabic() ? arabicMoney(`AED ${num(n)}`) : `AED ${num(n)}`);

/** With one decimal, for small amounts: "AED 17.5". */
export const dirhamsExact = (n: number): string => {
  const text = `AED ${n.toFixed(1).replace(/\.0$/, "")}`;
  return isArabic() ? arabicMoney(text) : text;
};

/** "AED 845K – AED 1.2M". Each amount stays on one line. One amount when both read the same. */
export const moneyRange = ([from, to]: readonly [number, number], money: (n: number) => string = aed): string => {
  const [low, high] = [money(from), money(to)].map((text) => text.replace(/ /g, "\u00a0"));
  return low === high ? low! : `${low} – ${high}`;
};

export const perSqft = (n: number | null | undefined): string => (n === null || n === undefined ? "–" : `${dirhams(n)} / ${t("sq ft")}`);

/** +2.4% or −1.2%. In Arabic text the sign would otherwise move to the other side. */
export const signedPercent = (n: number, digits = 1): string => {
  const text = `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;
  return isArabic() ? `\u2066${text}\u2069` : text;
};

export const salesCount = (n: number): string => (isArabic() ? arabicCount(n, "sale", true) : `${num(n)} ${n === 1 ? "sale" : "sales"}`);
export const contractsCount = (n: number): string => (isArabic() ? arabicCount(n, "contract", true) : `${num(n)} ${n === 1 ? "contract" : "contracts"}`);
export const areasCount = (n: number): string => (isArabic() ? arabicCount(n, "area") : `${num(n)} areas`);

export const buildingsCount = (n: number): string => (isArabic() ? t("{count} buildings and projects", { count: num(n) }) : `${num(n)} ${n === 1 ? "building" : "buildings and projects"}`);

/** "5 years". After "for" or "over" in Arabic, so two is سنتين. */
export const yearsCount = (n: number): string => (isArabic() ? (n === 1 ? "سنة واحدة" : n === 2 ? "سنتين" : `${n} ${n <= 10 ? "سنوات" : "سنة"}`) : `${n} ${n === 1 ? "year" : "years"}`);

const inEnglish = (ym: string, options: Intl.DateTimeFormatOptions): string => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-GB", { ...options, timeZone: "UTC" });
};

// Arabic months have no usual short form, so every version is the same.
export const monthShort = (ym: string): string => (isArabic() ? arabicMonth(ym) : inEnglish(ym, { month: "short", year: "2-digit" }));
export const monthMedium = (ym: string): string => (isArabic() ? arabicMonth(ym) : inEnglish(ym, { month: "short", year: "numeric" }));
export const monthLong = (ym: string): string => (isArabic() ? arabicMonth(ym) : inEnglish(ym, { month: "long", year: "numeric" }));

/** "Nov", for a chart of one year. */
export const monthName = (ym: string): string => (isArabic() ? ARABIC_MONTHS[Number(ym.slice(5, 7)) - 1]! : inEnglish(ym, { month: "short" }));

/** "30 November 2026", the last day of a month. */
export const monthEnd = (ym: string): string => {
  const date = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0));
  return isArabic() ? arabicDate(date) : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};
const arabicDate = (date: Date): string => `${date.getUTCDate()} ${ARABIC_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
export const dateShort = (iso: string): string => {
  const date = new Date(`${iso}T00:00:00Z`);
  return isArabic() ? arabicDate(date) : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};
export const today = (): string => {
  const now = new Date();
  return isArabic() ? arabicDate(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))) : now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
};

const ARABIC_ROOMS: Record<string, string> = { studio: "استوديو", "1": "غرفة نوم", "2": "غرفتا نوم" };
export const roomsLabel = (r: string): string => (r === "unknown" ? "–"
  : isArabic() ? ARABIC_ROOMS[r] ?? (r === "5+" ? "5 غرف نوم أو أكثر" : `${r} غرف نوم`)
    : r === "studio" ? "Studio" : `${r} bed`);
/** "Apartment", or شقة. */
export const typeLabel = (type: string): string => t(`${type.charAt(0).toUpperCase()}${type.slice(1)}`);
