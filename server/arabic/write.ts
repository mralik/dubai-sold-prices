// Writes answers in Arabic.
//
// The English answer is finished first. Each of its sentences is then matched to
// a pattern here and written again in Arabic, with the same figures copied across.
// Nothing is calculated here, so the two languages can't disagree. A sentence with
// no pattern stays in English; tests/arabic.test.ts fails if that ever happens.

import type { AskResult } from "../ask";
import type { Snapshot } from "../snapshot";
import { ARABIC_MONTHS, arabicCount, arabicMoney, hasArabic, type NOUNS } from "./letters";
import { arabicHomes, TYPES } from "./homes";
import { readSide } from "../limits";
import { arabicPlace, askablePlace } from "./names";
import type { ArabicReading } from "./read";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (name: string) => ARABIC_MONTHS[MONTHS.findIndex((month) => month.startsWith(name))] ?? name;

// Parts of the English sentences.
const MONEY = String.raw`AED [\d,.]+[MK]?`;
const N = String.raw`[\d,]+`;
const PCT = String.raw`[\d.,]+%`;
const YEAR = String.raw`\d{4}(?: \(Jan(?:–\w+)?\))?`;
const YEARS = String.raw`(?:\d{4}–\d{4}|${YEAR})`;
const MONTH = String.raw`[A-Z][a-z]+ \d{4}`;
const WHEN = String.raw`(?:between ${MONTH} and ${MONTH}|in ${MONTH}|in ${YEAR})`;
const CHANGE = String.raw`(?:, (?:up|down) ${PCT}|, about the same)?`;
const LIMIT = String.raw`(?:${MONEY} or (?:less|more)|${MONEY} to ${MONEY})`;
const SIZE = String.raw`${N}(?: to ${N})? sq ft(?: or more| or less)?`;
const FIGURE = String.raw`(?:no sales|too few contracts|${N} sales|${MONEY}(?: per sq ft)?)`;

/** Months, years and ranges: "December 2025 – November 2026", "2026 (Jan–Nov)". */
export function arabicPeriod(text: string): string {
  return text.replace(/\b([A-Z][a-z]+)\b(?= \d{4}| –|\)|–)/g, (word) => monthName(word)).replace(/–([A-Z][a-z]+)\)/, (_, word: string) => `–${monthName(word)})`);
}

function when(text: string): string {
  const range = /^between (.+) and (.+)$/.exec(text);
  return range ? `بين ${arabicPeriod(range[1]!)} و${arabicPeriod(range[2]!)}` : `في ${arabicPeriod(text.replace(/^in /, ""))}`;
}

const count = (text: string, noun: keyof typeof NOUNS, subject = false) => arabicCount(Number(text.replace(/,/g, "")), noun, subject);
const contracts = (kind: string, text: string, subject = false) => count(text, kind === "new" ? "newContract" : "renewedContract", subject);
const kindOf = (kind: string) => (kind === "new" ? "الجديدة" : "المجددة");
const change = (text: string | undefined) => {
  const match = /(up|down) ([\d.,]+%)/.exec(text ?? "");
  return match ? `، ${match[1] === "up" ? "بارتفاع" : "بانخفاض"} قدره ${match[2]}` : text ? "، أي دون تغير يُذكر" : "";
};
const outOf = (part: string, all: string, share: string) => `${part} من أصل ${count(all, "sale")} (${share.replace("<", "أقل من ")})`;
const figure = (text: string): string => {
  const sales = /^([\d,]+) sales$/.exec(text);
  if (sales) return count(sales[1]!, "sale", true);
  if (text === "no sales") return "لا توجد صفقات";
  if (text === "too few contracts") return "عقود قليلة جدًا";
  return text.endsWith(" per sq ft") ? `${arabicMoney(text.replace(" per sq ft", ""))} للقدم المربعة` : /^AED/.test(text) ? arabicMoney(text) : text;
};

const PLACE_WORDS: Record<string, string> = { "all areas in the data": "كل المناطق", Dubai: "دبي", "All areas": "كل المناطق" };
const SIDE_ROOMS: Record<string, string> = { studio: "استوديو", "1": "غرفة نوم واحدة", "2": "غرفتا نوم", "3": "3 غرف نوم", "4": "4 غرف نوم", "5+": "5 غرف نوم أو أكثر" };
const place = (label: string): string => {
  const side = readSide(label);
  if (side) return `${SIDE_ROOMS[side.rooms]!} في ${place(side.place)}`;
  return PLACE_WORDS[label] ?? arabicPlace(label);
};

/** "AED 1M or less" -> "1 مليون درهم أو أقل", "AED 1M to AED 2M" -> "بين 1 مليون درهم و2 مليون درهم". */
function limit(text: string): string {
  const [first, second] = [...text.matchAll(new RegExp(MONEY, "g"))].map((match) => arabicMoney(match[0]));
  return second ? `بين ${first} و${second}` : `${first} أو ${text.endsWith("more") ? "أكثر" : "أقل"}`;
}
/** "800 to 1,000 sq ft", "1,000 sq ft or more". */
function size(text: string): string {
  const [first, second] = text.match(/[\d,]+/g)!;
  return second ? `بين ${first} و${second} قدم مربعة` : `${first} قدم مربعة أو ${text.endsWith("more") ? "أكثر" : "أقل"}`;
}
/** Homes in Arabic, with their size if one is given: "apartments of 800 to 1,000 sq ft". */
function homesWithSize(text: string, definite: boolean): string | null {
  const [, homes, sized] = new RegExp(`^(.+) of (${SIZE})$`).exec(text) ?? [];
  if (!homes) return arabicHomes(text, definite);
  const known = arabicHomes(homes, definite);
  return known && `${known} بمساحة ${size(sized!)}`;
}

/** "ready studios in JVC and JLT" -> homes and place in Arabic. */
function subject(text: string, definite = true): string {
  for (let at = text.indexOf(" in "); at >= 0; at = text.indexOf(" in ", at + 1)) {
    const homes = homesWithSize(text.slice(0, at), definite);
    if (!homes) continue;
    const where = text.slice(at + 4);
    const whole = place(where);
    if (whole !== where || !where.includes(" and ")) return `${homes} في ${whole}`;
    return `${homes} في ${where.split(" and ").map(place).join(" و")}`;
  }
  return homesWithSize(text, definite) ?? text;
}
/** ل + ال becomes لل. */
const forThe = (text: string) => (text.startsWith("ال") ? `لل${text.slice(2)}` : `ل${text}`);
const forHomes = (text: string) => forThe(subject(text));

const GAPS: Record<string, string> = {
  "there are fewer than 10 new rent contracts": "عقود الإيجار الجديدة أقل من 10",
  "there are fewer than 10 ready sales": "صفقات بيع العقارات الجاهزة أقل من 10",
  "the homes rented and the homes sold are too different to compare": "المنازل المؤجرة والمنازل المباعة مختلفة كثيرًا فلا تصح المقارنة",
  "homes rent and sell in different parts of Dubai": "المنازل تؤجر وتباع في أجزاء مختلفة من دبي",
};

const PSF = "( per sq ft)?";
type Write = (match: RegExpExecArray, context: Context) => string | null;
interface Context { quote: (phrase: string) => string }
const rule = (pattern: string, write: Write): [RegExp, Write] => [new RegExp(`^${pattern}$`), write];

function measure(text: string): { name: string; feminine: boolean } | null {
  const yields = /^gross rental yield for (.+)$/.exec(text);
  if (yields) return { name: `العائد الإيجاري الإجمالي ${forHomes(yields[1]!)}`, feminine: false };
  const number = /^number of (new|renewed) contracts for (.+)$/.exec(text);
  if (number) return { name: `عدد العقود ${kindOf(number[1]!)} ${forHomes(number[2]!)}`, feminine: false };
  const rent = /^median yearly rent( per sq ft)? on (new|renewed) contracts for (.+)$/.exec(text);
  if (rent) return { name: `الإيجار السنوي الوسيط${rent[1] ? " للقدم المربعة" : ""} في العقود ${kindOf(rent[2]!)} ${forHomes(rent[3]!)}`, feminine: false };
  const price = /^median price( per sq ft)? for (.+)$/.exec(text);
  if (price) return { name: `السعر الوسيط${price[1] ? " للقدم المربعة" : ""} ${forHomes(price[2]!)}`, feminine: false };
  return null;
}
const measureName = (text: string) => measure(text)?.name ?? text;
const listPlaces = (text: string) => text.split(", ").map(place).join("، ");

/** "higher than about 78% of new rents": every or a share, then the kind. Four groups. */
const POSITION = "(higher than|lower than|the same as) (?:every (new|renewed) rent|(?:about )?(\\d+)% of (new|renewed) rents)";
const rentPosition = (m: RegExpExecArray, at: number): string => {
  const side = { "higher than": "أعلى من", "lower than": "أدنى من" }[m[at]!] ?? "مساوٍ لـ";
  if (side === "مساوٍ لـ") return `مساوٍ لكل الإيجارات ${kindOf(m[at + 1]!)}`;
  return m[at + 1] ? `${side} كل الإيجارات ${kindOf(m[at + 1]!)}` : `${side}${/about/.test(m[0]) ? " نحو" : ""} ${m[at + 2]}% من الإيجارات ${kindOf(m[at + 3]!)}`;
};
/** Three groups. */
const GAP = `(?:(\\d+)% (above|below)|about the same as) the median of (${MONEY})`;
const gapFrom = (m: RegExpExecArray, at: number): string =>
  (m[at] ? `${m[at + 1] === "above" ? "أعلى" : "أدنى"} بنسبة ${m[at]}% من الوسيط البالغ ${arabicMoney(m[at + 2]!)}` : `قريب من الوسيط البالغ ${arabicMoney(m[at + 2]!)}`);

/** Limits as a question says them: "under AED 1M", "between AED 1M and AED 2M". */
/** "JVC or Dubai Marina", each name in Arabic. */
const eitherPlace = (text: string, name: (label: string) => string): string => text.split(" or ").map(name).join(" أو ");
const ASKED = `(?:(?:under|over) ${MONEY}|between ${MONEY} and ${MONEY})`;
function asked(text: string): string {
  const [first, second] = [...text.matchAll(new RegExp(MONEY, "g"))].map((match) => arabicMoney(match[0]));
  return second ? `بين ${first} و${second}` : `${text.startsWith("over") ? "بأكثر من" : "بأقل من"} ${first}`;
}

/** "JVC AED 1M, Dubai Marina AED 1.75M" */
const sideList = (text: string): string => [...text.matchAll(new RegExp(`(.+?) (${FIGURE})(?:, |$)`, "g"))].map((side) => {
  const [label, value] = [side[1]!, figure(side[2]!).replace(" للقدم المربعة", "")];
  return readSide(label) ? `${place(label)}: ${value}` : `${value} في ${place(label)}`;
}).join("، ");

const SENTENCES: [RegExp, Write][] = [
  // Sales (answer.ts)
  rule(`No sales matched (.+) (${WHEN})\\.`, (m) => `لم نجد أي صفقات بيع ${forHomes(m[1]!)} ${when(m[2]!)}.`),
  rule(`There were (${N}) sales of (.+?) (${WHEN})\\.(?: There were (${N}) in (${YEAR})\\.)?`, (m) => `سُجلت ${count(m[1]!, "sale", true)} ${forHomes(m[2]!)} ${when(m[3]!)}.${m[4] ? ` وسُجلت ${count(m[4], "sale", true)} في ${arabicPeriod(m[5]!)}.` : ""}`),
  rule(`The median price for (.+) (${WHEN}) was (${MONEY}) per sq ft, from (${N}) sales\\.`, (m) => `بلغ السعر الوسيط للقدم المربعة ${arabicMoney(m[3]!)} ${forHomes(m[1]!)} ${when(m[2]!)}، من ${count(m[4]!, "sale")}.`),
  rule(`The median (?:sale )?price for (.+) (${WHEN}) was (${MONEY}), from (${N}) sales\\.`, (m) => `بلغ السعر الوسيط ${arabicMoney(m[3]!)} لبيع ${subject(m[1]!)} ${when(m[2]!)}، من ${count(m[4]!, "sale")}.`),
  rule(`(.+) is (\\d+)% (higher|lower) than (.+) on this measure\\.`, (m) => `${place(m[1]!)} ${m[3] === "higher" ? "أعلى" : "أدنى"} بنسبة ${m[2]}% من ${place(m[4]!)} بهذا المقياس.`),
  rule(`The middle half of sales were between (${MONEY}) and (${MONEY})${PSF}\\.`, (m) => `تراوح النصف الأوسط من الصفقات بين ${arabicMoney(m[1]!)} و${arabicMoney(m[2]!)}${m[3] ? " للقدم المربعة" : ""}.`),
  rule(`(Number of sales|Median price per sq ft|Median sale price|Median yearly rent|Median yearly rent per sq ft)( for ready homes)?(?: (?:for|of) (${SIZE}))? (${WHEN}): (.+)\\.`, (m) => {
    const names: Record<string, string> = { "Number of sales": "عدد صفقات البيع", "Median sale price": "السعر الوسيط للبيع", "Median price per sq ft": "السعر الوسيط للقدم المربعة", "Median yearly rent": "الإيجار السنوي الوسيط", "Median yearly rent per sq ft": "الإيجار السنوي الوسيط للقدم المربعة" };
    return `${names[m[1]!]}${m[2] ? " للمنازل الجاهزة" : ""}${m[3] ? ` بمساحة ${size(m[3])}` : ""}: ${sideList(m[5]!)}، ${when(m[4]!)}.`;
  }),
  rule("(Off-plan homes|Off-plan and ready together): (.+)\\.", (m) => `${m[1] === "Off-plan homes" ? "المنازل على الخارطة" : "على الخارطة وجاهز معًا"}: ${sideList(m[2]!)}.`),
  rule("(.+) is the highest, (\\d+)% above (.+), the lowest\\.", (m) => `الأعلى: ${place(m[1]!)}، بنسبة ${m[2]}% فوق الأدنى: ${place(m[3]!)}.`),
  rule(`(Over this period|(?:In|For) (.+)), the latest month was (up|down) (${PCT}) from the previous month\\.`, (m) => `${m[2] ? (readSide(m[2]) ? `${place(m[2])}:` : `في ${place(m[2])}،`) : "خلال هذه الفترة،"} سجل آخر شهر ${m[3] === "up" ? "ارتفاعًا" : "انخفاضًا"} بنسبة ${m[4]} عن الشهر السابق.`),
  rule(`(Off-plan|Ready) · (${MONEY}(?: per sq ft)?) · (${N}) sales`, (m) => `${m[1] === "Ready" ? "جاهز" : "على الخارطة"} · ${figure(m[2]!)} · ${count(m[3]!, "sale", true)}`),
  rule(`(?:For (.+), )?(${N}) of (?:these|the) (${N}) (ready )?sales are recorded as initial sales(, often in newer buildings)?\\. Without them, the (?:ready )?median would be (${MONEY})( per sq ft)?\\.`, (m) =>
    `${m[1] ? `${place(m[1])}: ` : ""}من أصل ${m[3]} من صفقات ${m[4] ? "العقارات الجاهزة" : "البيع"}، سُجلت ${m[2]} على أنها «بيع مبدئي»${m[5] ? "، وغالبًا في مبانٍ أحدث" : ""}. من دونها يصبح السعر الوسيط ${m[4] ? "للجاهز " : ""}${arabicMoney(m[6]!)}${m[7] ? " للقدم المربعة" : ""}.`),
  rule(`(?:For (.+), )?(${N}) of (?:these|the) (${N}) ready sales are recorded as initial sales(, often in newer buildings)?\\. (?:Without them, and with the same rents, the yield would be about (${PCT})|The other homes sold are .+)\\.`, (m) =>
    `${m[1] ? `${place(m[1])}: ` : ""}من أصل ${m[3]} من صفقات العقارات الجاهزة، سُجلت ${m[2]} على أنها «بيع مبدئي»${m[4] ? "، وغالبًا في مبانٍ أحدث" : ""}. ${m[5] ? `من دونها، ومع الإيجارات نفسها، يصبح العائد نحو ${m[5]}` : "المنازل المباعة الأخرى مختلفة كثيرًا عن المنازل المؤجرة، فلا يمكن حساب عائد من دونها"}.`),
  rule("1 sale at an unusually low price isn't counted\\. It's listed separately\\.", () => "لم نحتسب صفقة واحدة مسجلة بسعر منخفض على غير المعتاد، وهي مدرجة على حدة."),
  rule(`(${N}) sales at unusually low prices aren't counted\\. They're listed separately\\.`, (m) => `لم نحتسب ${count(m[1]!, "sale")} بأسعار منخفضة على غير المعتاد، ${m[1] === "2" ? "وهما مدرجتان" : "وهي مدرجة"} على حدة.`),

  // Asking prices (priceCheck.ts)
  rule(`(${MONEY})(?: for (${N}) sq ft is (${MONEY}))?( per sq ft)?(?: is|,) (higher than|lower than|the same as) (every|\\d+% of) (?:sale prices?|prices? per sq ft) for (.+) (${WHEN})\\.`, (m) => {
    const prices = / prices? per sq ft for /.test(m[0]) ? "أسعار القدم المربعة في صفقات بيع" : "أسعار بيع";
    const asked = m[2] ? `${arabicMoney(m[1]!)} لمساحة ${m[2]} قدم مربعة تعني ${arabicMoney(m[3]!)} للقدم المربعة، وهو سعر` : `${arabicMoney(m[1]!)}${m[4] ? " للقدم المربعة" : ""} سعر`;
    if (m[5] === "the same as") return `${asked} مساوٍ لكل ${prices} ${subject(m[7]!)} ${when(m[8]!)}.`;
    return `${asked} ${m[5] === "higher than" ? "أعلى" : "أقل"} من ${m[6] === "every" ? "كل" : `${m[6]!.replace(" of", "")} من`} ${prices} ${subject(m[7]!)} ${when(m[8]!)}.`;
  }),
  rule(`That's (?:about the same as|(\\d+)% (above|below)) the median of (${MONEY})( per sq ft)?, from (${N}) sales\\.`, (m) =>
    `${m[1] ? `أي ${m[2] === "above" ? "أعلى" : "أقل"} بنسبة ${m[1]}% من` : "وهو قريب من"} السعر الوسيط البالغ ${arabicMoney(m[3]!)}${m[4] ? " للقدم المربعة" : ""}، من ${count(m[5]!, "sale")}.`),
  rule(`These sales are all within (\\d+)% of (${N}) sq ft\\.`, (m) => `لا يزيد فرق المساحة في كل هذه الصفقات على ${m[1]}% من ${m[2]} قدم مربعة.`),
  rule(`Fewer than (\\d+) of these sales are close to (${N}) sq ft, so I compared the price per sq ft instead\\.`, (m) => `أقل من ${m[1]} من هذه الصفقات قريبة من مساحة ${m[2]} قدم مربعة، لذلك قارنت سعر القدم المربعة بدلًا من ذلك.`),
  rule('I compared it with ready homes\\.( Add "off-plan" if it isn\'t finished yet\\.)?', (m) => `قارنته بالعقارات الجاهزة.${m[1] ? " أضف «على الخارطة» إذا لم يكتمل بناؤه بعد." : ""}`),
  rule("There are too few ready sales here, so I compared it with off-plan ones\\.", () => "صفقات العقارات الجاهزة هنا قليلة جدًا، لذلك قارنته بالعقارات على الخارطة."),
  rule("I compared it with (apartment|villa)s, the most common type here\\. .*", (m) => `قارنته ب${TYPES[m[1]!]![0]}، وهي النوع الأكثر شيوعًا هنا. اذكر نوعًا آخر للمقارنة به.`),
  rule("That's very far from the usual price here\\. .*", () => "هذا السعر بعيد جدًا عن المعتاد هنا. تأكد من صحة السعر والتفاصيل."),
  rule("There are too few similar sales in (.+) to check a price against\\. Try (the area around it|leaving out a detail)\\.", (m) => `الصفقات المشابهة في ${place(m[1]!)} أقل من أن تكفي لمقارنة السعر. ${m[2]!.startsWith("the") ? "جرّب المنطقة المحيطة" : "جرّب حذف أحد التفاصيل"}.`),
  rule("Tell me which area or building the home is in, .*", () => "حدد المنطقة أو المبنى، مثل «هل 1.2 مليون درهم سعر عادل لشقة بغرفة نوم واحدة في قرية جميرا الدائرية؟»."),
  rule("I can check a price in one place at a time\\. .*", () => "يمكنني فحص السعر في مكان واحد في كل مرة. حدد المنطقة أو المبنى."),
  rule("That's too low for the price of a home\\. If it's a price per sq ft.*", () => "هذا أقل من أن يكون سعر منزل. إذا كان سعر القدم المربعة، فأضف «للقدم المربعة»."),
  rule("Add the bedrooms or the size, so I can compare the price with similar homes\\. .*", () => "أضف عدد غرف النوم أو المساحة حتى أقارن السعر بمنازل مشابهة، مثل «هل 1.2 مليون درهم سعر عادل لشقة بغرفة نوم واحدة في قرية جميرا الدائرية؟»."),

  // The areas with the most sales (busiest.ts)
  rule(`(.+) had the most (?:home sales|sales of (.+)) (${WHEN}): (${N}) of (${N}) across Dubai \\((<?${PCT})\\)\\.`, (m) => `سجلت ${place(m[1]!)} أكبر عدد من صفقات بيع ${m[2] ? subject(m[2]) : "المنازل"} ${when(m[3]!)}: ${outOf(m[4]!, m[5]!, m[6]!)} في دبي كلها.`),
  rule(`Next were (.+) \\((${N})\\) and (.+) \\((${N})\\)\\.`, (m) => `تليها ${place(m[1]!)} (${m[2]}) ثم ${place(m[3]!)} (${m[4]}).`),
  rule(`(${N}) areas had this number of sales\\.`, (m) => `سُجل هذا العدد من الصفقات في ${m[1] === "2" ? "منطقتين" : count(m[1]!, "area")}.`),
  rule("Areas with more homes tend to have more sales\\.", () => "المناطق التي تضم منازل أكثر تسجل عادةً صفقات أكثر."),
  rule("Sales counts for recent months may rise as late registrations are added\\.", () => "قد يرتفع عدد صفقات الأشهر الأخيرة مع إضافة التسجيلات المتأخرة."),
  rule(`No sales of (.+) were recorded (${WHEN})\\.`, (m) => `لم تُسجل أي صفقات بيع ${forHomes(m[1]!)} ${when(m[2]!)}.`),
  rule("Number of sales of (.+?) in (.+?)(?: in ([A-Z][a-z]+ \\d{4})| from ([A-Z][a-z]+ \\d{4}) to ([A-Z][a-z]+ \\d{4}))?", (m) => `عدد صفقات بيع ${arabicHomes(m[1]!)} في ${askablePlace(m[2]!)}${m[3] ? ` في ${arabicPeriod(m[3])}` : m[4] ? ` من ${arabicPeriod(m[4])} إلى ${arabicPeriod(m[5]!)}` : ""}`),

  // Budgets (budget.ts)
  rule(`(.+) had the most (.+) sold for (${LIMIT}): (${N}) of (${N}) sales \\((<?${PCT})\\) (${WHEN})\\.`, (m) => `أكبر عدد من صفقات بيع ${subject(m[2]!)} بسعر ${limit(m[3]!)} كان في ${place(m[1]!)}: ${outOf(m[4]!, m[5]!, m[6]!)} ${when(m[7]!)}.`),
  rule("It's (?:the only area|one of (\\d+) areas) where at least a quarter of these sales fit the budget\\.", (m) => `وهي ${!m[1] ? "المنطقة الوحيدة التي" : `من بين ${m[1] === "2" ? "منطقتين" : count(m[1], "area")}`} يناسب فيها ربع هذه الصفقات على الأقل الميزانية.`),
  rule(`Across Dubai, (${N}) of (${N}) sales \\((<?${PCT})\\) (fit it|were in it)\\.`, (m) => `وفي دبي كلها، ${m[4] === "fit it" ? "تناسب الميزانية" : "يقع ضمنه"} ${outOf(m[1]!, m[2]!, m[3]!)}.`),
  rule(`(?:It's the only area|(${N}) areas had|\\d+ areas had) (?:with )?sales in this price range\\.`, (m) => (m[1] ? `سُجلت صفقات ضمن هذا النطاق السعري في ${m[1] === "2" ? "منطقتين" : count(m[1], "area")}.` : "وهي المنطقة الوحيدة التي سُجلت فيها صفقات ضمن هذا النطاق السعري.")),
  rule(`No (.+) sold for (${LIMIT}) (${WHEN})\\.`, (m) => `لم تُسجل أي صفقات بيع ${forHomes(m[1]!)} بسعر ${limit(m[2]!)} ${when(m[3]!)}.`),
  rule(`Few (.+) sold for (${LIMIT}): (${N}) of (${N}) sales \\((<?${PCT})\\) across Dubai (${WHEN})\\.`, (m) => `صفقات بيع ${subject(m[1]!)} بسعر ${limit(m[2]!)} قليلة: ${outOf(m[3]!, m[4]!, m[5]!)} في دبي كلها ${when(m[6]!)}.`),
  // Lists of buildings (buildingFits.ts)
  rule(`Buildings (whose usual price for these homes is within the budget|with sales in this price range): (${N})\\.`, (m) => `عدد المباني التي ${m[1]!.startsWith("whose") ? "يقع سعرها المعتاد لهذه المنازل ضمن الميزانية" : "سُجلت فيها صفقات ضمن هذا النطاق السعري"}: ${m[2]}.`),
  rule(`No building(?: in (.+?))? had a usual price of (${LIMIT}) for (.+?) (${WHEN})\\.`, (m) => `لا يوجد مبنى${m[1] ? ` في ${eitherPlace(m[1], place)}` : ""} سعره المعتاد ${limit(m[2]!)} ${forHomes(m[3]!)} ${when(m[4]!)}.`),
  rule(`In no building(?: in (.+?))? did (.+) sell for (${LIMIT}) (${WHEN})\\.`, (m) => `لا يوجد مبنى${m[1] ? ` في ${eitherPlace(m[1], place)}` : ""} سُجلت فيه صفقات بيع ${subject(m[2]!)} بسعر ${limit(m[3]!)} ${when(m[4]!)}.`),
  rule("No building(?: in (.+?))? has enough past sales of (.+) to compare\\.", (m) => `لا يوجد مبنى${m[1] ? ` في ${eitherPlace(m[1], place)}` : ""} لديه ما يكفي من صفقات بيع ${subject(m[2]!)} للمقارنة.`),
  rule("The list shows the buildings with the lowest usual prices\\.", () => "تعرض القائمة المباني الأقل سعرًا في المعتاد."),
  rule("Only buildings with their own page and at least (\\d+) of these sales are counted\\.", (m) => `تشمل القائمة فقط المباني التي لها صفحة خاصة و${m[1]} من هذه الصفقات على الأقل.`),
  rule('This list counts ready homes\\. Add "off-plan" to see those instead\\.', () => "تشمل هذه القائمة العقارات الجاهزة. أضف «على الخارطة» لعرضها بدلًا منها."),
  rule("Buildings are compared over one period, (.+)\\.", (m) => `تُقارن المباني خلال فترة واحدة: ${arabicPeriod(m[1]!)}.`),
  rule("Add the bedrooms, so I can compare the same kind of home in each building\\.", () => "أضف عدد غرف النوم حتى تكون المقارنة بين النوع نفسه من المنازل في كل مبنى."),
  rule("I can't limit a list of buildings to a size\\. Leave the size out to see the list\\.", () => "لا يمكنني حصر قائمة المباني بمساحة معينة. احذف المساحة لعرض القائمة."),
  rule("In no area did a quarter of these sales fit the budget\\. The list shows the areas with the lowest usual prices\\.", () => "لا توجد منطقة يناسب فيها ربع هذه الصفقات الميزانية. تعرض القائمة المناطق الأقل سعرًا في المعتاد."),
  rule('Off-plan and ready homes are counted together\\. Add "ready" or "off-plan" to see only those\\.', () => "تشمل الأرقام العقارات الجاهزة والعقارات على الخارطة معًا. أضف «جاهزة» أو «على الخارطة» لعرض نوع واحد فقط."),
  rule("These are past sales, not homes for sale now\\.", () => "هذه صفقات بيع سابقة، وليست منازل معروضة للبيع الآن."),
  rule(`(${N}) of (${N}) sales \\((<?${PCT})\\) of (.+) (${WHEN}) were for (${LIMIT})\\.`, (m) => `${outOf(m[1]!, m[2]!, m[3]!)} ${forHomes(m[4]!)} ${when(m[5]!)} كانت بسعر ${limit(m[6]!)}.`),
  rule(`Prices are compared in steps of (${MONEY}), so this uses (${MONEY})(?: and (${MONEY}))?\\.`, (m) => `تُقارن الأسعار بخطوات قدرها ${arabicMoney(m[1]!)}، لذلك تستخدم هذه الإجابة ${arabicMoney(m[2]!)}${m[3] ? ` و${arabicMoney(m[3])}` : ""}.`),
  rule("Areas are compared over one period, (.+)\\.", (m) => `تُقارن المناطق خلال فترة واحدة: ${arabicPeriod(m[1]!)}.`),
  rule("A price range is compared with the whole period, so this shows no trend\\.", () => "يُقارن النطاق السعري بالفترة كلها، لذلك لا يظهر هنا اتجاه الأسعار."),
  rule("A budget is compared with the whole period, so this shows no trend\\.", () => "تُقارن الميزانية بالفترة كلها، لذلك لا يظهر هنا اتجاه الأسعار."),
  rule("Add the bedrooms or the type of home, so I can compare like with like\\.", () => "أضف عدد غرف النوم أو نوع المنزل حتى تكون المقارنة بين منازل متشابهة."),
  rule("There are too few sales of (.+) to compare areas\\.", (m) => `صفقات بيع ${subject(m[1]!)} أقل من أن تكفي للمقارنة بين المناطق.`),
  rule("That's too low for the price of a home\\. If it's a yearly rent, .*", () => "هذا أقل من أن يكون سعر منزل. إذا كان إيجارًا سنويًا، فاسأل عن الإيجار في مكان محدد."),
  rule("I can only use a yearly or monthly rent for the whole home, .*so I can't use \"(.+)\"\\.", (m, { quote }) => `يمكنني استخدام إيجار سنوي أو شهري للمنزل كله فقط، مثل «أقل من 100 ألف درهم»، لذلك لا يمكنني استخدام «${quote(m[1]!)}».`),

  // Rent limits (rentLimit.ts)
  rule(`(About )?(${N}) of (${N}) (new|renewed) contracts \\((<?${PCT})\\) for (.+) (${WHEN}) were for (${LIMIT}) a year\\.`, (m) => `${m[1] ? "نحو " : ""}${m[2]} من أصل ${contracts(m[4]!, m[3]!)} (${m[5]!.replace("<", "أقل من ")}) ${forHomes(m[6]!)} ${when(m[7]!)} كانت بإيجار ${limit(m[8]!)} في السنة.`),
  rule(`The median was (${MONEY}) a year\\.`, (m) => `بلغ الوسيط ${arabicMoney(m[1]!)} في السنة.`),
  rule(`(.+) had the most (.+) rented for (${LIMIT}) a year: (about )?(${N}) of (${N}) new contracts \\((<?${PCT})\\) (${WHEN})\\.`, (m) => `أكبر عدد من عقود إيجار ${subject(m[2]!)} بإيجار ${limit(m[3]!)} في السنة كان في ${place(m[1]!)}: ${m[4] ? "نحو " : ""}${m[5]} من أصل ${contracts("new", m[6]!)} (${m[7]!.replace("<", "أقل من ")}) ${when(m[8]!)}.`),
  rule(`(${N}) areas had new contracts in this range\\.`, (m) => `سُجلت عقود جديدة ضمن هذا النطاق في ${m[1] === "2" ? "منطقتين" : count(m[1]!, "area")}.`),
  rule(`In (${N}) areas, at least a quarter of new contracts fit the budget\\.`, (m) => `في ${m[1] === "2" ? "منطقتين" : count(m[1]!, "area")}، يناسب ربع العقود الجديدة على الأقل الميزانية.`),
  rule(`Few or no (.+) rented for (${LIMIT}) a year (${WHEN})\\.`, (m) => `عقود إيجار ${subject(m[1]!)} بإيجار ${limit(m[2]!)} في السنة قليلة جدًا أو معدومة ${when(m[3]!)}.`),
  rule("In no area did a quarter of new contracts fit the budget\\. The list shows the areas with the lowest usual rents\\.", () => "لا توجد منطقة يناسب فيها ربع العقود الجديدة الميزانية. تعرض القائمة المناطق الأقل إيجارًا في المعتاد."),
  rule("These are past contracts, not homes to rent now\\.", () => "هذه عقود سابقة، وليست منازل معروضة للإيجار الآن."),
  rule("There are too few rent contracts for (.+) to compare areas\\.", (m) => `عقود إيجار ${subject(m[1]!)} أقل من أن تكفي للمقارنة بين المناطق.`),

  // Yearly prices (history.ts)
  rule(`No sales of (.+) were recorded in (${YEARS})\\.`, (m) => `لم تُسجل أي صفقات بيع ${forHomes(m[1]!)} في ${arabicPeriod(m[2]!)}.`),
  rule(`Sales of (.+) went from (${N}) in (${YEAR}) to (${N}) in (${YEAR})(${CHANGE})\\.(?: There were (${N}) in (${YEAR})\\.)?`, (m) => `انتقل عدد صفقات بيع ${subject(m[1]!)} من ${m[2]} في ${m[3]} إلى ${m[4]} في ${m[5]}${change(m[6])}.${m[7] ? ` وسُجلت ${count(m[7], "sale", true)} في ${arabicPeriod(m[8]!)}.` : ""}`),
  rule(`There were too few sales of (.+) in (${YEARS}) for a reliable yearly median\\.`, (m) => `صفقات بيع ${subject(m[1]!)} في ${arabicPeriod(m[2]!)} أقل من أن تعطي وسيطًا سنويًا موثوقًا.`),
  rule(`The (median price${PSF}) for (.+) in (${YEAR}) was (${MONEY}), from (${N}) sales\\.`, (m) => `بلغ السعر الوسيط${m[2] ? " للقدم المربعة" : ""} ${arabicMoney(m[5]!)} ${forHomes(m[3]!)} في ${arabicPeriod(m[4]!)}، من ${count(m[6]!, "sale")}.`),
  rule('This compares ready homes only, so off-plan launches don\'t distort it\\. Add "off-plan" to compare those instead\\.', () => "تشمل هذه المقارنة العقارات الجاهزة فقط، حتى لا تؤثر فيها مشاريع البيع على الخارطة. أضف «على الخارطة» لمقارنتها."),
  rule("These are medians of whatever sold each year, so part of a change can come from different buildings selling, not from the same homes changing in price\\.", () => "هذه أسعار وسيطة لما بيع في كل سنة، فقد يعود جزء من التغير إلى اختلاف المباني المباعة لا إلى تغير سعر المنازل نفسها."),

  // Checking a rent (rentCheck.ts)
  rule(`(${MONEY}) a (year|month \\((${MONEY}) a year\\)) is ${POSITION} for (.+) (${WHEN})\\.`, (m) =>
    `${arabicMoney(m[1]!)} ${m[3] ? `في الشهر (${arabicMoney(m[3])} في السنة)` : "في السنة"} ${rentPosition(m, 4)} ${forHomes(m[8]!)} ${when(m[9]!)}.`),
  rule(`That's ${GAP}, from (${N}) (new|renewed) contracts?\\.`, (m) => `${gapFrom(m, 1)}، من ${contracts(m[5]!, m[4]!)}.`),
  rule(`It's ${POSITION}, and ${GAP}, from (${N}) (new|renewed) contracts?\\.`, (m) => `وهو ${rentPosition(m, 1)}، و${gapFrom(m, 5)}، من ${contracts(m[9]!, m[8]!)}.`),
  rule(`Half of the (new|renewed) contracts were between (${MONEY}) and (${MONEY})\\.`, (m) => `نصف العقود ${kindOf(m[1]!)} تراوح بين ${arabicMoney(m[2]!)} و${arabicMoney(m[3]!)}.`),
  rule(`For (${N}) sq ft, that's (${MONEY}) per sq ft a year, against a median of (${MONEY})\\.`, (m) => `لمساحة ${m[1]} قدم مربعة، يعادل ذلك ${arabicMoney(m[2]!)} للقدم المربعة في السنة، مقابل وسيط قدره ${arabicMoney(m[3]!)}.`),
  rule("I compared it with (apartment|villa|townhouse)s, the most common type with these bedrooms here\\. .*", (m) => `قارنته بإيجارات ${TYPES[m[1]!]![0]}، وهي النوع الأكثر شيوعًا هنا بهذا العدد من الغرف. اذكر نوعًا آخر للمقارنة به.`),
  rule("There are too few (new|renewed) contracts here, so I compared it with (new|renewed) ones\\.", (m) => `العقود ${kindOf(m[1]!)} هنا قليلة جدًا، لذلك قارنته بالعقود ${kindOf(m[2]!)}.`),
  rule(`I read (${MONEY}) as a (monthly|yearly) rent\\. If it's a sale price, .*`, (m) => `اعتبرت ${arabicMoney(m[1]!)} إيجارًا ${m[2] === "monthly" ? "شهريًا" : "سنويًا"}. إذا كان سعر بيع، فأضف كلمة «سعر».`),
  rule("That's very far from the usual rent here\\. .*", () => "هذا بعيد جدًا عن الإيجار المعتاد هنا. تحقق من المبلغ، وهل هو شهري أم سنوي، ومن بقية التفاصيل."),
  rule("There are too few similar rent contracts in (.+) to check a rent against\\. (Try the area around it|Try another home type or bedroom count)\\.", (m) => `عقود الإيجار المشابهة في ${place(m[1]!)} أقل من أن تكفي لفحص الإيجار. ${m[2]!.includes("area") ? "جرّب المنطقة المحيطة" : "جرّب نوع منزل أو عدد غرف آخر"}.`),
  rule("Tell me which area or building the home is in, for example \"Is AED 85K a fair rent .*", () => "اذكر المنطقة أو المبنى، مثل «هل 85 ألف درهم إيجار عادل لشقة بغرفة نوم واحدة في قرية جميرا الدائرية؟»"),
  rule("I can check a rent in one place at a time\\. .*", () => "يمكنني فحص الإيجار في مكان واحد في كل مرة. اذكر المنطقة أو المبنى."),
  rule("That's too low for a yearly rent\\. .*", () => "هذا أقل من أن يكون إيجارًا سنويًا. إذا كان إيجارًا شهريًا، فأضف «في الشهر»."),
  rule("Add the bedrooms, so I can compare the rent with similar homes\\. .*", () => "أضف عدد غرف النوم لأقارن الإيجار بمنازل مشابهة، مثل «هل 85 ألف درهم إيجار عادل لشقة بغرفة نوم واحدة في قرية جميرا الدائرية؟»"),
  rule("A rent is compared with the latest 12 months, (.+)\\.", (m) => `يُقارن الإيجار بآخر 12 شهرًا، ${arabicPeriod(m[1]!)}.`),
  rule(`Is (${MONEY})( a month)? a fair rent for an? (.+?)(?: of (${N}) sq ft)? in (.+)\\?`, (m) => `هل ${arabicMoney(m[1]!)}${m[2] ? " في الشهر" : ""} إيجار عادل ${forThe(arabicHomes(m[3]!, false)!)}${m[4] ? ` مساحتها ${m[4]} قدم مربعة` : ""} في ${askablePlace(m[5]!)}؟`),

  // Rents and yields (rents.ts)
  rule("Homes rent and sell in different parts of Dubai, so one yield for the whole city would mislead\\..*", () => "تؤجر المنازل وتباع في أجزاء مختلفة من دبي، لذلك يكون عائد واحد للمدينة كلها مضللًا. أضف مكانًا، مثل «العائد الإيجاري لشقق بغرفة نوم واحدة في قرية جميرا الدائرية»."),
  rule("There are too few rent contracts in (.+) to answer that\\.", (m) => `عقود الإيجار في ${place(m[1]!)} أقل من أن تكفي للإجابة.`),
  rule("The rent records don't have enough contracts under the name (.+)\\. They name the project, not the building, so ask about the project or the area\\.", (m) => `لا توجد عقود إيجار كافية باسم ${place(m[1]!)}. السجلات تذكر المشروع لا المبنى، فاسأل عن المشروع أو المنطقة.`),
  rule("Yields differ by bedroom count, so I need one to show them over time\\.", () => "يختلف العائد حسب عدد غرف النوم، فحدد العدد لعرض العائد عبر السنوات."),
  rule(`There were (?:(${N}) new contracts?)?(?: and )?(?:(${N}) renewed contracts?)? for (.+) (${WHEN})\\.`, (m) => `سُجل ${[m[1] && contracts("new", m[1], true), m[2] && contracts("renewed", m[2], true)].filter(Boolean).join(" و")} ${forHomes(m[3]!)} ${when(m[4]!)}.`),
  rule(`There were only (${N}) (new|renewed) contracts? for (.+) (${WHEN}), too few for a reliable median\\.`, (m) => `لا يوجد سوى ${contracts(m[2]!, m[1]!)} ${forHomes(m[3]!)} ${when(m[4]!)}، وهو أقل من أن يعطي وسيطًا موثوقًا.`),
  rule(`The median yearly rent${PSF} for (.+) (${WHEN}) was (${MONEY}), from (${N}) (new|renewed) contracts?\\.`, (m) => `بلغ الإيجار السنوي الوسيط${m[1] ? " للقدم المربعة" : ""} ${arabicMoney(m[4]!)} ${forHomes(m[2]!)} ${when(m[3]!)}، من ${contracts(m[6]!, m[5]!)}.`),
  rule(`Rents for (.+) are about the same in (.+) and (.+): (${MONEY}) and (${MONEY}) a year${PSF}\\.`, (m) => `إيجارات ${subject(m[1]!)} متقاربة في ${place(m[2]!)} و${place(m[3]!)}: ${arabicMoney(m[4]!)} و${arabicMoney(m[5]!)} في السنة${m[6] ? " للقدم المربعة" : ""}.`),
  rule(`Rents for (.+) are (\\d+)% higher in (.+) than in (.+): (${MONEY}) against (${MONEY}) a year${PSF}\\.`, (m) => `إيجارات ${subject(m[1]!)} في ${place(m[3]!)} أعلى بنسبة ${m[2]}% منها في ${place(m[4]!)}: ${arabicMoney(m[5]!)} مقابل ${arabicMoney(m[6]!)} في السنة${m[7] ? " للقدم المربعة" : ""}.`),
  rule(`These are medians from (${N}) (new|renewed) contracts? in (.+) and (${N}) (?:new|renewed) contracts? in (.+), (${WHEN})\\.`, (m) => `هذه قيم وسيطة من ${contracts(m[2]!, m[1]!)} في ${place(m[3]!)} و${contracts(m[2]!, m[4]!)} في ${place(m[5]!)}، ${when(m[6]!)}.`),
  rule(`That's about (${MONEY}) a month(?: in (.+))?\\.`, (m) => `أي نحو ${arabicMoney(m[1]!)} في الشهر${m[2] ? ` في ${place(m[2])}` : ""}.`),
  rule(`Half of these contracts were between (${MONEY}) and (${MONEY})\\.`, (m) => `تراوح نصف هذه العقود بين ${arabicMoney(m[1]!)} و${arabicMoney(m[2]!)}.`),
  rule(`Renewed contracts(?: in (.+))? had a median of (${MONEY}), from (${N}) contracts\\.`, (m) => `بلغ الإيجار الوسيط في العقود المجددة${m[1] ? ` في ${place(m[1])}` : ""} ${arabicMoney(m[2]!)}، من ${count(m[3]!, "contract")}.`),
  rule("These are one-year contracts for a single home\\.", () => "هذه عقود لمدة سنة واحدة لمنزل واحد."),
  rule("Gross means before service charges, empty months, fees and tax\\. It describes past records and isn't a forecast or advice\\.", () => "العائد الإجمالي محسوب قبل رسوم الخدمة والأشهر الشاغرة والرسوم والضرائب. وهو يصف سجلات سابقة وليس توقعًا أو نصيحة."),
  rule(`There aren't enough new contracts and ready sales of similar homes in (.+) (${WHEN}) to work out a yield\\.`, (m) => `لا توجد في ${place(m[1]!)} ${when(m[2]!)} عقود جديدة وصفقات جاهزة كافية لمنازل متشابهة لحساب العائد.`),
  rule(`The gross rental yield for (.+) was about (${PCT}) (${WHEN})\\.`, (m) => `بلغ العائد الإيجاري الإجمالي ${forHomes(m[1]!)} نحو ${m[2]} ${when(m[3]!)}.`),
  rule(`Gross rental yields in (.+) ran from about (${PCT}) for (.+) to (${PCT}) for (.+), (${WHEN})\\.`, (m) => `تراوح العائد الإيجاري الإجمالي في ${place(m[1]!)} بين نحو ${m[2]} ${forHomes(m[3]!)} و${m[4]} ${forHomes(m[5]!)}، ${when(m[6]!)}.`),
  rule(`I can't give a yield for (.+) (${WHEN}), because (.+)\\.`, (m) => `لا يمكن حساب عائد ${forHomes(m[1]!)} ${when(m[2]!)}، لأن ${GAPS[m[3]!] ?? m[3]}.`),
  rule(`(?:(.+): )?[aA] median rent of (${MONEY}) a year on (${N}) new contracts?, against a median price of (${MONEY}) from (${N}) ready sales\\.`, (m) => `${m[1] ? `${place(m[1])}: ` : ""}إيجار وسيط قدره ${arabicMoney(m[2]!)} في السنة من ${contracts("new", m[3]!)}، مقابل سعر وسيط قدره ${arabicMoney(m[4]!)} من ${count(m[5]!, "readySale")}.`),
  rule(`There isn't enough data for the (.+) in (\\d{4}–\\d{4})\\.`, (m) => `لا توجد بيانات كافية عن ${measureName(m[1]!)} في ${m[2]}.`),
  rule(`The ((?:gross|number|median).+) went from (${MONEY}|${N}|${PCT}) in (${YEAR}) to (${MONEY}|${N}|${PCT}) in (${YEAR})(${CHANGE})\\.`, (m) => `انتقل ${measureName(m[1]!)} من ${figure(m[2]!)} في ${arabicPeriod(m[3]!)} إلى ${figure(m[4]!)} في ${arabicPeriod(m[5]!)}${change(m[6])}.`),
  rule(`The ((?:gross|number|median).+) was (${MONEY}|${N}|${PCT}) in (${YEAR})\\.`, (m) => `${measureName(m[1]!)}: ${figure(m[2]!)} في ${arabicPeriod(m[3]!)}.`),
  rule("These are medians of whatever was rented( and sold)? each year, so part of a change can come from different homes, not from the same homes changing\\.", (m) => `هذه قيم وسيطة لما أُجر${m[1] ? " وبيع" : ""} في كل سنة، فقد يعود جزء من التغير إلى اختلاف المنازل لا إلى تغير المنازل نفسها.`),
  rule("This yield is for (.+), the most common type with these bedrooms here\\. Add another type to see its yield\\.", (m) => `هذا العائد ${forHomes(m[1]!)}، وهي النوع الأكثر شيوعًا هنا بهذا العدد من الغرف. حدد نوعًا آخر لعرض عائده.`),
  rule("I couldn't find enough rent contracts for this, so it only covers sales\\.", () => "لم أجد عقود إيجار كافية لهذا السؤال، لذلك تقتصر الإجابة على المبيعات."),
  rule("This answer is about rents only\\. Ask about sale prices separately\\.", () => "هذه الإجابة عن الإيجارات فقط. اسأل عن أسعار البيع في سؤال منفصل."),
  rule("Rents are worked out by year, so this shows yearly figures\\.", () => "تُحسب الإيجارات سنويًا، لذلك تُعرض هنا أرقام سنوية."),
  rule(`Rents are worked out for 12 months or for whole years, so this covers (.+)\\.`, (m) => `تُحسب الإيجارات لفترة 12 شهرًا أو لسنوات كاملة، لذلك تغطي هذه الإجابة ${arabicPeriod(m[1]!)}.`),
  rule("Rents are worked out for whole years, so this covers (?:all of (\\d{4})|(\\d{4}) to (\\d{4}))\\.", (m) => `تُحسب الإيجارات لسنوات كاملة، لذلك تغطي هذه الإجابة ${m[1] ? `سنة ${m[1]} كاملة` : `السنوات من ${m[2]} إلى ${m[3]}`}.`),
  rule("Yearly (yields|rents|figures) start in (\\d{4})(, so I used every year available)?\\.", (m) => `تبدأ ${m[1] === "yields" ? "العوائد السنوية" : m[1] === "rents" ? "الإيجارات السنوية" : "الأرقام السنوية"} من سنة ${m[2]}${m[3] ? "، لذلك استخدمت كل السنوات المتاحة" : ""}.`),
  rule("This data only covers sales, not rents\\.", () => "تغطي هذه البيانات المبيعات فقط، لا الإيجارات."),

  // Periods (plan.ts, ask.ts)
  rule("I couldn't read the dates, so I used the last 12 months\\.", () => "لم أتمكن من قراءة التواريخ، لذلك استخدمت آخر 12 شهرًا."),
  rule("The data starts in (.+)\\.", (m) => `تبدأ البيانات من ${arabicPeriod(m[1]!)}.`),
  rule("The latest data is from (.+)\\.", (m) => `أحدث البيانات من ${arabicPeriod(m[1]!)}.`),
  rule("That period is outside the data, so I used the last 12 months\\.", () => "هذه الفترة خارج البيانات، لذلك استخدمت آخر 12 شهرًا."),
  rule("That period is outside the data, so I used every year available\\.", () => "هذه الفترة خارج البيانات، لذلك استخدمت كل السنوات المتاحة."),
  rule("For earlier years, ask about a whole year, .*", () => "للسنوات الأقدم، اسأل عن سنة كاملة، مثل «في 2022» أو «منذ 2020»."),
  rule("Trends need more than one month of data\\. The current data covers (.+)\\.", (m) => `تحتاج الاتجاهات إلى أكثر من شهر من البيانات. تغطي البيانات الحالية ${arabicPeriod(m[1]!)}.`),
  rule("DLD records townhouses as villas, so this includes both\\.", () => "تسجل دائرة الأراضي والأملاك منازل التاون هاوس ضمن الفلل، لذلك تشمل الإجابة النوعين."),
  rule("The records don't give the number of bedrooms for sales in (.+?)\\.(?: (Give the size in sq ft instead|Leave out the bedrooms to see them)\\.)?", (m) => `لا تذكر السجلات عدد غرف النوم لصفقات البيع في ${place(m[1]!)}.${m[2] ? (m[2].startsWith("Give") ? " اذكر المساحة بالقدم المربعة بدلًا من ذلك." : " احذف عدد الغرف لعرضها.") : ""}`),
  rule("Yearly prices aren't available right now\\. .*", () => "الأسعار السنوية غير متاحة الآن. اسأل عن آخر 12 شهرًا بدلًا منها."),
  rule("Monthly figures start in (.+), so this shows yearly figures\\.", (m) => `تبدأ الأرقام الشهرية من ${arabicPeriod(m[1]!)}، لذلك تُعرض هنا أرقام سنوية.`),
  rule("Not enough sales in some months to calculate a reliable month-on-month change\\.", () => "عدد الصفقات في بعض الأشهر لا يكفي لحساب تغير شهري موثوق."),
  rule("I didn't understand (.+), so this answer doesn't take it into account\\.", (m, { quote }) => `لم أفهم ${[...m[1]!.matchAll(/"([^"]+)"/g)].map((part) => `«${quote(part[1]!)}»`).join(" أو ")}، لذلك لا تأخذه هذه الإجابة في الحسبان.`),

  // Questions the data can't answer (demoPlanner.ts, ask.ts)
  rule("I can only report past sales and rents, not predict the future\\.", () => "أعرض المبيعات والإيجارات السابقة فقط، ولا أتوقع المستقبل."),
  rule("Search can't answer mortgage questions, because the records don't say how a buyer paid\\. This site does estimate how many ready homes were bought with a mortgage\\.", () => "لا يجيب البحث عن أسئلة الرهن العقاري، لأن السجلات لا تذكر كيف دفع المشتري. لكن الموقع يقدّر نسبة المساكن الجاهزة المشتراة برهن عقاري."),
  rule("This data only covers sales transactions\\.", () => "تغطي هذه البيانات صفقات البيع فقط."),
  rule("I can show past sale prices, but I can't give investment advice\\.", () => "يمكنني عرض أسعار البيع السابقة، لكن لا يمكنني تقديم نصائح استثمارية."),
  rule("This data only covers sale prices and rents, not fees or charges\\.", () => "تغطي هذه البيانات أسعار البيع والإيجارات فقط، لا الرسوم."),
  rule("This data only covers Dubai, so I can't answer about \"(.+)\"\\.", (m, { quote }) => `تغطي هذه البيانات دبي فقط، لذلك لا يمكنني الإجابة عن «${quote(m[1]!)}».`),
  rule("I can only show past sales and rents, not how to buy, sell or let a home\\.", () => "أعرض المبيعات والإيجارات السابقة فقط، ولا أشرح خطوات الشراء أو البيع أو التأجير."),
  rule("This data only covers home sales and rents, so I can't answer about \"(.+)\"\\.", (m, { quote }) => `تغطي هذه البيانات بيع المنازل وتأجيرها فقط، لذلك لا يمكنني الإجابة عن «${quote(m[1]!)}».`),
  rule("I can't show (.+) on its own yet\\. It's part of (.+), which I can answer about\\.", (m) => `لا يمكنني عرض ${place(m[1]!)} وحدها بعد. هي جزء من ${place(m[2]!)}، ويمكنني الإجابة عنها.`),
  rule('The official records split "(.+)" into smaller areas\\.', (m, { quote }) => `تقسم السجلات الرسمية «${quote(m[1]!)}» إلى مناطق أصغر.`),
  rule("An AI model helped read this question\\. Check that the details shown match what you meant\\.", () => "ساعد نموذج ذكاء اصطناعي في قراءة هذا السؤال. تأكد من أن التفاصيل المعروضة تطابق ما تقصده."),
  rule("The sales and rent records can't answer that\\.", () => "لا تجيب سجلات البيع والإيجار عن هذا السؤال."),
  rule("I read \"(.+)\" as (.+)\\.", (m, { quote }) => `قرأت «${quote(m[1]!)}» على أنها ${place(m[2]!)}.`),
  rule("The sales records don't identify buyers, sellers or owners\\.", () => "لا تذكر سجلات البيع أسماء المشترين أو البائعين أو الملاك."),
  rule("I can only answer about one-year rent contracts, not short stays\\.", () => "أجيب عن عقود الإيجار لمدة سنة فقط، لا عن الإقامات القصيرة."),
  rule("I can show what homes rented for, but not how much a rent may go up\\. .*", () => "يمكنني عرض قيمة الإيجارات، لا مقدار الزيادة المسموح بها. يجيب عن ذلك مؤشر الإيجارات لدى دائرة الأراضي والأملاك في دبي."),
  rule("I can only answer about whole homes, not rooms or shared spaces\\.", () => "أجيب عن المنازل الكاملة فقط، لا عن الغرف أو السكن المشترك."),
  rule("I can't work out a net yield, because the records don't cover repairs, empty months and other costs\\. .*", () => "لا يمكنني حساب العائد الصافي لأن السجلات لا تشمل الصيانة والأشهر الشاغرة والتكاليف الأخرى. اسأل عن العائد الإجمالي بدلًا منه. وتعرض صفحات بعض المباني أيضًا العائد بعد رسوم الخدمات."),
  rule("Off-plan homes can't be rented until they're finished\\. .*", () => "لا يمكن تأجير العقارات على الخارطة قبل اكتمالها. احذف «على الخارطة» لعرض إيجارات العقارات الجاهزة."),
  rule("The data ends in (.+), so I can't answer about (\\d{4})\\.", (m) => `تنتهي البيانات في ${arabicPeriod(m[1]!)}، لذلك لا يمكنني الإجابة عن ${m[2]}.`),
  rule('"(.+)" matches more than one building: (.+?)(?: and (\\d+) more)?\\. Ask again with the full name( and the area)?\\.', (m, { quote }) => `ينطبق «${quote(m[1]!)}» على أكثر من مبنى: ${listPlaces(m[2]!)}${m[3] ? ` و${count(m[3], "building")}` : ""}. أعد السؤال بالاسم الكامل${m[4] ? " مع المنطقة" : ""}.`),
  rule("I can use one size or one range of sizes, .*so I can't use \"(.+)\"\\.", (m, { quote }) => `يمكنني استخدام مساحة واحدة أو نطاق واحد، مثل «أكثر من 1,000 قدم مربعة»، لذلك لا يمكنني استخدام «${quote(m[1]!)}».`),
  rule("I can only filter by size for sales in a place you name, over the last 12 months\\. .*", () => "يمكنني التصفية حسب المساحة لصفقات البيع في مكان محدد خلال آخر 12 شهرًا فقط، مثل «شقق أكثر من 1,000 قدم مربعة في قرية جميرا الدائرية»."),
  rule("I can compare up to 4 things at a time, .*", () => "يمكنني مقارنة 4 خيارات كحد أقصى، مثل مكانين مع عددين من غرف النوم. احذف مكانًا أو عددًا من الغرف."),
  rule("I can only filter by the price of the whole home, .*so I can't use \"(.+)\"\\.", (m, { quote }) => `يمكنني التصفية حسب سعر المنزل كله فقط، مثل «أقل من 1.5 مليون درهم» أو «بين مليون و2 مليون درهم»، لذلك لا يمكنني استخدام «${quote(m[1]!)}».`),
  rule("I can only rank areas by their number of sales, so I can't use \"(.+)\"\\. .*", (m, { quote }) => `يمكنني ترتيب المناطق حسب عدد الصفقات فقط، لذلك لا يمكنني استخدام «${quote(m[1]!)}». احذفها لعرض السعر الوسيط والنطاق المعتاد.`),
  rule("This data only covers homes, so I can't answer about \"(.+)\"\\.", (m, { quote }) => `تغطي هذه البيانات المنازل فقط، لذلك لا يمكنني الإجابة عن «${quote(m[1]!)}».`),
  rule("The official records rarely label a home \"penthouse\", .*", () => `نادرًا ما تستخدم السجلات الرسمية وصف «بنتهاوس»، لذلك لا يمكنني عرضها وحدها. كثير منها مسجل كشقق كبيرة عادية.`),
  rule("I can only tell apartments and villas apart, so I can't use \"(.+)\"\\. .*", (m, { quote }) => `تميز البيانات بين الشقق والفلل فقط، لذلك لا يمكنني استخدام «${quote(m[1]!)}». اسأل عن الشقق أو الفلل بدلًا منها.`),
  rule("I can answer one property type at a time\\. Ask about (.+) separately, .*", (m) => `أجيب عن نوع واحد من العقارات في كل مرة. اسأل عن ${m[1]!.split(/, | and /).map((type) => TYPES[type]?.[0] ?? type).join(" و")} كل على حدة، أو احذف النوع لتشمل الإجابة الجميع.`),
  rule("I can answer one bedroom count at a time\\. Ask about (.+) separately, .*", (m) => `أجيب عن عدد واحد من غرف النوم في كل مرة. اسأل عن ${m[1]!.split(/, | and /).map((rooms) => (rooms === "studios" ? "الاستوديو" : { "1-beds": "غرفة نوم واحدة", "2-beds": "غرفتي نوم", "3-beds": "3 غرف نوم", "4-beds": "4 غرف نوم" }[rooms] ?? "5 غرف نوم أو أكثر")).join(" و")} كل على حدة، أو احذف العدد لتشمل الإجابة الجميع.`),
  rule("I can compare up to 4 places at a time\\. Try 'Compare (.+) and (.+)'\\.", (m) => `يمكنني المقارنة بين 4 أماكن كحد أقصى. جرّب «قارن بين ${place(m[1]!)} و${place(m[2]!)}».`),
  rule("I can only read questions in English or Arabic, .*", () => "أقرأ الأسئلة بالعربية والإنجليزية فقط، مثل «شقق بغرفة نوم واحدة في قرية جميرا الدائرية»."),
  rule("I don't recognise '(.+)' yet\\.(?: Try one of: (.+)\\.)?", (m, { quote }) => `لا أعرف «${quote(m[1]!)}» بعد.${m[2] ? ` جرّب أحد هذه الأماكن: ${listPlaces(m[2])}.` : ""}`),
  rule("I didn't understand \"(.+)\"\\. I can only answer questions about home sales and rents, .*", (m, { quote }) => `لم أفهم «${quote(m[1]!)}». أجيب عن أسئلة بيع المنازل وتأجيرها فقط، مثل «شقق بغرفة نوم واحدة في قرية جميرا الدائرية».`),
  rule("No home sales are recorded in (.+) for these months, but there are rents\\. .*", (m) => `لا توجد صفقات بيع منازل مسجلة في ${place(m[1]!)} لهذه الأشهر، لكن توجد إيجارات. جرّب «إيجار في ${place(m[1]!)}».`),
  rule("This free demo answers one area or community at a time\\. .*", () => "تجيب هذه النسخة المجانية عن منطقة أو مجتمع واحد في كل مرة. أضف مكانًا، مثل «شقق بغرفة نوم واحدة في قرية جميرا الدائرية» أو «قارن بين دبي مارينا وقرية جميرا الدائرية»."),
  rule(`That matches more than (${N}) sales, .*`, (m) => `ينطبق ذلك على أكثر من ${m[1]} صفقة، وهو أكثر مما تتحمله هذه النسخة المجانية. أضف نوع العقار أو عدد غرف النوم أو فترة أقصر.`),
  rule("I can't answer that from sales data\\.", () => "لا يمكنني الإجابة عن ذلك من بيانات المبيعات."),
  rule("(?:Claude|Today's Claude limit) .*, so the built-in reader answered\\.", () => "القارئ الذكي غير متاح الآن، لذلك أجاب القارئ المدمج."),

  // Questions to try, which the Arabic reader can read back
  rule(`Which buildings(?: in (.+?))? have (.+) (${ASKED})\\?`, (m) => `ما المباني${m[1] ? ` في ${eitherPlace(m[1], askablePlace)}` : ""} التي فيها ${arabicHomes(m[2]!, false)} ${asked(m[3]!)}؟`),
  rule(`Rent for (.+?)(?: in (.+))? (${ASKED}) a year`, (m) => `إيجار ${arabicHomes(m[1]!)}${m[2] ? ` في ${askablePlace(m[2])}` : ""} ${asked(m[3]!)} في السنة`),
  rule(`Where can I buy an? (.+) (${ASKED})\\?`, (m) => `أين يمكنني شراء ${arabicHomes(m[1]!, false)} ${asked(m[2]!)}؟`),
  rule(`(.+?) in (.+) (${ASKED})`, (m) => `${arabicHomes(m[1]!, false)} في ${askablePlace(m[2]!)} ${asked(m[3]!)}`),
  rule(`Is (${MONEY})( per sq ft)? fair for an? (.+?)(?: of (${N}) sq ft)? in (.+)\\?`, (m) => `هل ${arabicMoney(m[1]!)}${m[2] ? " للقدم المربعة" : ""} سعر عادل ${forThe(arabicHomes(m[3]!, false)!)}${m[4] ? ` مساحتها ${m[4]} قدم مربعة` : ""} في ${askablePlace(m[5]!)}؟`),
  rule("What did (.+) in (.+) sell for in the last (\\d+) months\\?", (m) => `بكم بيعت ${arabicHomes(m[1]!)} في ${askablePlace(m[2]!)} خلال آخر ${m[3]} أشهر؟`),
  rule("What did (.+) in (.+) sell for in (.+)\\?", (m) => `بكم بيعت ${arabicHomes(m[1]!)} في ${askablePlace(m[2]!)} في ${arabicPeriod(m[3]!)}؟`),
  rule("What did (.+) in (.+) sell for\\?", (m) => `بكم بيعت ${arabicHomes(m[1]!)} في ${askablePlace(m[2]!)}؟`),
  rule("How have (.+) (studio apartment|[1-4]-bed|5\\+ bed) prices changed since (\\d{4})\\?", (m) => `كيف تغيرت أسعار ${arabicHomes(m[2] === "studio apartment" ? "studio apartments" : `${m[2]} homes`)} في ${askablePlace(m[1]!)} منذ ${m[3]}؟`),
  rule("(?:What's the r|R)ental yield for (.+?) in (.+?)(?: since (\\d{4}))?\\??", (m) => `العائد الإيجاري ${forThe(arabicHomes(m[1]!)!)} في ${m[2]!.split(" and ").map(askablePlace).join(" و")}${m[3] ? ` منذ ${m[3]}` : ""}`),
  rule(`Apartments over (${N}) sq ft in (.+)`, (m) => `شقق أكثر من ${m[1]} قدم مربعة في ${askablePlace(m[2]!)}`),
  rule("Rent for (.+) in (.+)", (m) => `إيجار ${arabicHomes(m[1]!)} في ${askablePlace(m[2]!)}`),
  rule("((?:\\S+|5\\+ bed) (?:apartments|villas|townhouses)) in (.+)", (m) => {
    const homes = arabicHomes(m[1]!, false);
    return homes && `${homes} في ${askablePlace(m[2]!)}`;
  }),
  rule("Compare (.+) and (.+) 1-bed (apartment )?prices(?: in (\\d{4}))?", (m) => `قارن بين أسعار ${m[3] ? "الشقق" : "المنازل"} بغرفة نوم واحدة في ${askablePlace(m[1]!)} و${askablePlace(m[2]!)}${m[4] ? ` في ${m[4]}` : ""}`),
  rule("Price per sq ft for (.+) in (.+) in the last (\\d+) months", (m) => `سعر القدم المربعة ${forThe(arabicHomes(m[1]!)!)} في ${askablePlace(m[2]!)} خلال آخر ${m[3]} أشهر`),
  rule("How many (off-plan|ready) sales were recorded in ([A-Z][a-z]+ \\d{4})\\?", (m) => `كم عدد صفقات البيع ${m[1] === "ready" ? "الجاهزة" : "على الخارطة"} المسجلة في ${arabicPeriod(m[2]!)}؟`),
  rule("How many (off-plan|ready) sales were recorded in (.+)\\?", (m) => `كم عدد صفقات البيع ${m[1] === "ready" ? "الجاهزة" : "على الخارطة"} المسجلة في ${askablePlace(m[2]!)}؟`),
  rule("How many (.+) sales were recorded in (.+) in the last (\\d+) months\\?", (m) => `كم عدد صفقات بيع ${arabicHomes(m[1]!)} في ${askablePlace(m[2]!)} خلال آخر ${m[3]} أشهر؟`),
  rule("Median 1-bed price in (.+) last year", (m) => `السعر الوسيط للمنازل بغرفة نوم واحدة في ${askablePlace(m[1]!)} العام الماضي`),
  rule("Price per sq ft in (.+) month by month this year", (m) => `سعر القدم المربعة في ${askablePlace(m[1]!)} شهرًا بشهر هذا العام`),
  rule("How many off-plan sales in (.+) last year\\?", (m) => `كم عدد صفقات البيع على الخارطة في ${askablePlace(m[1]!)} العام الماضي؟`),
  rule("Villa prices in (.+) over time since (\\d{4})", (m) => `أسعار الفلل في ${askablePlace(m[1]!)} مع الوقت منذ ${m[2]}`),
  rule("Will prices in (.+) go up next year\\?", (m) => `هل سترتفع الأسعار في ${askablePlace(m[1]!)} العام القادم؟`),
];

/** One English sentence in Arabic, or null when there's no pattern for it. */
export function arabicSentence(text: string, reading: ArabicReading | null = null): string | null {
  const quote = (phrase: string) => (hasArabic(phrase) ? phrase : reading?.original(phrase) ?? phrase);
  for (const [pattern, write] of SENTENCES) {
    const match = pattern.exec(text);
    const written = match && write(match, { quote });
    if (written) return written;
  }
  return null;
}

/** Short labels: how the question was read, chart lines and table rows. */
const LABELS: Record<string, string> = {
  "All property types": "كل أنواع العقارات", Apartments: "شقق", Villas: "فلل", Townhouses: "منازل تاون هاوس", "Any size": "أي عدد من الغرف", Studios: "استوديو",
  "1-bedroom": "غرفة نوم واحدة", "2-bedroom": "غرفتا نوم", "3-bedroom": "3 غرف نوم", "4-bedroom": "4 غرف نوم", "5+ bedroom": "5 غرف نوم أو أكثر",
  "New rents and ready sales": "إيجارات جديدة ومبيعات جاهزة", "Renewed contracts": "عقود مجددة", "New contracts": "عقود جديدة", "New and renewed contracts": "عقود جديدة ومجددة",
  "Off-plan and ready": "على الخارطة وجاهز", "Off-plan only": "على الخارطة فقط", "Ready only": "جاهز فقط", "Gross rental yield": "العائد الإيجاري الإجمالي", "Number of rent contracts": "عدد عقود الإيجار",
  "Median yearly rent per sq ft": "الإيجار السنوي الوسيط للقدم المربعة", "Median yearly rent": "الإيجار السنوي الوسيط", "Median price": "السعر الوسيط", "Median price per sq ft": "السعر الوسيط للقدم المربعة", "Number of sales": "عدد صفقات البيع", "Areas with the most sales": "المناطق الأكثر مبيعًا",
  "Month by month": "شهرًا بشهر", "Year by year": "سنة بسنة", Ready: "جاهز", "Off-plan": "على الخارطة", Sales: "صفقات البيع", "Gross yield": "العائد الإجمالي",
};

export function arabicLabel(text: string): string {
  if (LABELS[text]) return LABELS[text];
  const asking = /^Asking price (AED [\d,]+)( per sq ft)?$/.exec(text);
  if (asking) return `السعر المطلوب ${arabicMoney(asking[1]!)}${asking[2] ? " للقدم المربعة" : ""}`;
  const rent = /^Rent (AED [\d,]+) a (month|year)$/.exec(text);
  if (rent) return `إيجار ${arabicMoney(rent[1]!)} ${rent[2] === "month" ? "في الشهر" : "في السنة"}`;
  const most = /^Up to (AED [\d,]+)$/.exec(text);
  if (most) return `حتى ${arabicMoney(most[1]!)}`;
  if (new RegExp(`^${LIMIT}$`).test(text)) return limit(text);
  const rents = new RegExp(`^Rent of (${LIMIT}) a year$`).exec(text);
  if (rents) return `إيجار ${limit(rents[1]!)} في السنة`;
  const about = /^About ([\d,]+) sq ft$/.exec(text);
  if (about) return `نحو ${about[1]} قدم مربعة`;
  if (new RegExp(`^${SIZE}$`).test(text)) return size(text);
  if (/^[A-Z][a-z]+ \d{4}(?: – [A-Z][a-z]+ \d{4})?$/.test(text)) return arabicPeriod(text);
  return text.split(" vs ").map(place).join(" مقابل ");
}

/** The whole answer in Arabic. Figures, SQL and the query plan are left as they are. */
export function arabicResult(result: AskResult, reading: ArabicReading | null): AskResult {
  const say = (text: string) => arabicSentence(text, reading) ?? text;
  const rename = <T extends object>(row: T): T => Object.fromEntries(Object.entries(row).map(([key, value]) => [result.seriesKeys.includes(key) && key !== "value" ? place(key) : key, value])) as T;
  // A building choice is the visitor's question with the full name put in.
  const choice = (suggestion: string) => {
    const known = arabicSentence(suggestion);
    if (known || !reading) return known ?? suggestion;
    const [, words] = /^(?:The official records split )?"(.+)" (?:matches more than one building|into smaller areas)/.exec(result.unsupported ?? "") ?? /^I don't recognise '(.+)' yet\.$/.exec(result.unsupported ?? "") ?? [];
    const at = words ? reading.english.toLowerCase().indexOf(words.toLowerCase()) : -1;
    if (!words || at < 0) return suggestion;
    const name = suggestion.slice(at, suggestion.length - (reading.english.length - at - words.length));
    return reading.replace(words, result.unsupported!.startsWith("The official records split") ? askablePlace(name) : name);
  };
  const sides = <T extends { area: string }>(areas: T[]): T[] => areas.map((area) => ({ ...area, area: place(area.area) }));
  const sale = (record: AskResult["records"][number]) => ({ ...record, area_name_en: arabicPlace(record.area_name_en), project_name: record.project_name === "Unspecified project" ? "مشروع غير محدد" : arabicPlace(record.project_name) });
  return {
    ...result,
    planner: { ...result.planner, note: result.planner.note && say(result.planner.note) },
    interpretation: result.interpretation.map(arabicLabel),
    placeLabels: result.placeLabels.map(place),
    unsupported: result.unsupported && say(result.unsupported),
    ...(result.suggestions ? { suggestions: result.suggestions.map(choice)
      // An Arabic question put into English words can't be offered back.
      .filter((suggestion) => !reading || hasArabic(suggestion)) } : {}),
    answer: result.answer && { headline: say(result.answer.headline), details: result.answer.details.map(say) },
    warnings: result.warnings.map(say),
    areas: sides(result.areas),
    ...(result.comparedSplit ? { comparedSplit: { ready: result.comparedSplit.ready && sides(result.comparedSplit.ready), offPlan: result.comparedSplit.offPlan && sides(result.comparedSplit.offPlan) } } : {}),
    series: result.series.map(rename),
    seriesKeys: result.seriesKeys.map((key) => (key === "value" ? key : place(key))),
    seriesCounts: result.seriesCounts.map(rename),
    records: result.records.map(sale),
    ...(result.unusual ? { unusual: { ...result.unusual, records: result.unusual.records.map(sale) } } : {}),
    registrationSplit: result.registrationSplit && {
      offPlan: { ...result.registrationSplit.offPlan, line: say(result.registrationSplit.offPlan.line) },
      ready: { ...result.registrationSplit.ready, line: say(result.registrationSplit.ready.line) },
    },
    history: result.history && {
      ...result.history,
      lines: result.history.lines.map((line) => ({ ...line, label: arabicLabel(line.label) })),
      partial: result.history.partial && { ...result.history.partial, label: arabicPeriod(result.history.partial.label) },
    },
    ...(result.busiest ? { busiest: { ...result.busiest, rows: result.busiest.rows.map((row) => ({ ...row, name: place(row.name), subtitle: row.subtitle && place(row.subtitle), question: say(row.question) })) } } : {}),
    ...(result.budget ? { budget: {
      ...result.budget, check: result.budget.check && say(result.budget.check),
      rows: result.budget.rows.map((row) => ({ ...row, name: place(row.name), subtitle: row.subtitle && place(row.subtitle), question: row.question && say(row.question) })),
    } } : {}),
    ...(result.priceCheck?.buildings ? { priceCheck: { ...result.priceCheck, buildings: result.priceCheck.buildings.map((building) => ({ ...building, shown: place(building.name.replace(/ in .+$/, "")) })) } } : {}),
    ...(result.rent ? { rent: {
      ...result.rent, period: arabicPeriod(result.rent.period),
      rows: result.rent.rows.map((row) => ({ ...row, place: place(row.place), home: arabicHomes(row.home, false) ?? row.home })),
      ...(result.rent.sides ? { sides: result.rent.sides.map((side) => ({ ...side, name: arabicHomes(side.name, false) ?? place(side.name) })) } : {}),
    } } : {}),
  };
}

/** The home page's monthly figures in Arabic. */
export function arabicSnapshot(snapshot: Snapshot): Snapshot {
  const say = (text: string) => arabicSentence(text) ?? text;
  const homes = (text: string) => {
    const compared = /^(.+), (\d+) projects compared$/.exec(text);
    if (compared) return `${arabicHomes(compared[1]!, false) ?? compared[1]}، مقارنة ${count(compared[2]!, "project")}`;
    const single = /^(.+?) in (.+)$/.exec(text);
    return arabicHomes(text, false) ?? (single && arabicHomes(single[1]!, false) ? `${arabicHomes(single[1]!, false)} في ${place(single[2]!)}` : place(text));
  };
  const subtitle = (text: string | null) => text && text.split(" · ").map(homes).join(" · ");
  const row = <T extends { name: string; subtitle: string | null; question: string }>(item: T): T => ({ ...item, name: place(item.name), subtitle: subtitle(item.subtitle), question: say(item.question) });
  return {
    ...snapshot,
    monthLabel: arabicPeriod(snapshot.monthLabel),
    busiest: snapshot.busiest.map(row), rising: snapshot.rising.map(row), falling: snapshot.falling.map(row),
    launches: snapshot.launches.map((launch) => ({ ...launch, name: place(launch.name), question: say(launch.question), detail: launch.detail.replace(/^([\d,]+) (.+) sales$/, (_, n: string, kind: string) => `${count(n, "sale")}، ${arabicHomes(kind, false) ?? kind}`) })),
    registration: { ...snapshot.registration, offPlanQuestion: say(snapshot.registration.offPlanQuestion), readyQuestion: say(snapshot.registration.readyQuestion) },
  };
}
