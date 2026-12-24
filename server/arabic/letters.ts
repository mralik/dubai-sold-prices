// Arabic spelling, numbers, months and money.

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u0640\u200B-\u200F\u2066-\u2069]/g;

export const hasArabic = (text: string): boolean => /[\u0621-\u064A]/.test(text);

/** ٢٠٢٥ and ۲۰۲۵ -> 2025. */
export const westernDigits = (text: string): string =>
  text.replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0)).replace(/٫/g, ".").replace(/٬/g, ",");

/** One spelling for letters people write in different ways: أ إ آ, ة ه, ى ي, غ ج (for a foreign "g"), and Persian ک ی گ. */
export const plainLetters = (word: string): string => westernDigits(word.normalize("NFKC").toLowerCase()).replace(MARKS, "")
  .replace(/[أإآٱ]/g, "ا").replace(/[ىیئ]/g, "ي").replace(/ؤ/g, "و").replace(/ة/g, "ه").replace(/ک/g, "ك").replace(/[گغ]/g, "ج").replace(/ء/g, "");

/** Drops "the" (ال), so "البرشاء" and "برشاء" match. */
export const withoutThe = (word: string): string => (/^ال.{3,}/.test(word) ? word.slice(2) : word);

/** The form names and vocabulary are compared in. */
export const matchKey = (text: string): string =>
  plainLetters(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(withoutThe).join(" ");

export const ARABIC_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** 2026-11 -> نوفمبر 2026. */
export function arabicMonth(ym: string): string {
  const [year, month] = ym.split("-").map(Number) as [number, number];
  return `${ARABIC_MONTHS[month - 1]} ${year}`;
}

export type Noun = [one: string, two: string, few: string, many: string, hundred: string];
/** Arabic counts change the noun: 1, 2, 3 to 10, 11 to 99, then 100 and over. */
export const NOUNS = {
  sale: ["صفقة بيع واحدة", "صفقتي بيع", "صفقات بيع", "صفقة بيع", "صفقة بيع"],
  readySale: ["صفقة بيع واحدة لعقار جاهز", "صفقتي بيع لعقارات جاهزة", "صفقات بيع لعقارات جاهزة", "صفقة بيع لعقارات جاهزة", "صفقة بيع لعقارات جاهزة"],
  contract: ["عقد واحد", "عقدين", "عقود", "عقدًا", "عقد"],
  newContract: ["عقد جديد واحد", "عقدين جديدين", "عقود جديدة", "عقدًا جديدًا", "عقد جديد"],
  renewedContract: ["عقد مجدد واحد", "عقدين مجددين", "عقود مجددة", "عقدًا مجددًا", "عقد مجدد"],
  building: ["مبنى آخر", "مبنيين آخرين", "مبانٍ أخرى", "مبنى آخر", "مبنى آخر"],
  project: ["مشروع واحد", "مشروعين", "مشاريع", "مشروعًا", "مشروع"],
  area: ["منطقة واحدة", "منطقتان", "مناطق", "منطقة", "منطقة"],
  month: ["شهر واحد", "شهران", "أشهر", "شهرًا", "شهر"],
} satisfies Record<string, Noun>;

const SUBJECT_TWO: Partial<Record<keyof typeof NOUNS, string>> = {
  sale: "صفقتا بيع", readySale: "صفقتا بيع لعقارات جاهزة", contract: "عقدان", newContract: "عقدان جديدان", renewedContract: "عقدان مجددان",
};

/** `subject`: the count is what the sentence is about ("سُجلت صفقتان"), which changes the form for two. */
export function arabicCount(count: number, noun: keyof typeof NOUNS, subject = false): string {
  const [one, two, few, many, hundred] = NOUNS[noun];
  if (count === 1) return one;
  if (count === 2) return subject ? (SUBJECT_TWO[noun] ?? two) : two;
  const rest = count % 100;
  return `${count.toLocaleString("en-US")} ${rest >= 3 && rest <= 10 ? few : rest >= 11 ? many : hundred}`;
}

/** "AED 1.1M" -> "1.1 مليون درهم". */
export function arabicMoney(money: string): string {
  const match = /^AED\s([\d,.]+)([MK]?)$/.exec(money);
  if (!match) return money;
  return `${match[1]} ${match[2] === "M" ? "مليون " : match[2] === "K" ? "ألف " : ""}درهم`;
}
