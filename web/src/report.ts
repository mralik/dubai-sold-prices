import type { AskResult } from "./api";
import type { QueryPlan } from "../../server/plan";
import type { SaleRecord } from "../../server/sampleData";
import { DLD_SOURCE_URL, RENT_SOURCE_URL, sourceTextLines } from "./dataSource";
import { arabicHomes } from "../../server/arabic/homes";
import { sizeText } from "./budget";
import { comparedGroups, SPLIT_TOGETHER } from "./compared";
import { aed, dirhams, monthLong, num, perSqft, salesCount } from "./format";
import { homeTitle, isArabic, t } from "./language";
import { askedPrice, fewSalesNote, yieldAtPrice, yieldLines } from "./priceCheck";

export interface AgentDetails {
  name: string;
  agency: string;
  note: string;
}

/** What a report shows: sales with their figures, rents and yields, or yearly figures. */
export type ReportKind = "sales" | "rents" | "yearly";

/** Null when an answer has nothing to report on, such as a list of areas. */
export function reportKind(result: AskResult): ReportKind | null {
  if (result.unsupported !== null) return null;
  if (result.summary && result.summary.count > 0) return "sales";
  if (result.plan.groupBy === "year" && hasYears(result.history)) return "yearly";
  return result.rent?.role === "answer" && result.rent.rows.length > 0 ? "rents" : null;
}

/** True when the yearly chart has something to draw. */
export const hasYears = (history: AskResult["history"]): boolean =>
  (history?.lines[0]?.points.length ?? 0) >= 2 && history!.lines.some((line) => line.points.some((point) => point.value !== null && point.count > 0));

/** The open data behind a report. A yield, or a rent next to a sale price, comes from both rents and sales. */
export function reportSources(result: AskResult): string[] {
  const { rentals } = result.plan;
  if (!rentals) return yieldAtPrice(result) ? [DLD_SOURCE_URL, RENT_SOURCE_URL] : [DLD_SOURCE_URL];
  const showsSales = rentals === "yield" || (reportKind(result) === "rents" && result.rent!.rows.some((row) => row.sales.price !== null));
  return showsSales ? [RENT_SOURCE_URL, DLD_SOURCE_URL] : [RENT_SOURCE_URL];
}

/** Leaves out tips on what to ask or check next, and mentions of a list the report doesn't have. They mean nothing to a client. */
export const forClient = (text: string): string => text
  .replace(/(?:^|(?<=\.) )(?:Add|Ask|Check that|If it's|أضف|اسأل|تأكد من|تحقق من|إذا كان|حدد) .*$/, "")
  .replace(/ (?:It's|They're) listed separately\.$|، وهي مدرجة على حدة(?=\.$)/, "");
/** The answer's other sentences, as a client should read them. */
export const reportDetails = (result: AskResult): string[] => (result.answer?.details ?? []).map(forClient).filter(Boolean);
/** The note about "initial sales" (server/initialSales.ts), which a client needs next to the median. */
export const initialSalesLines = (result: AskResult): string[] => reportDetails(result).filter((line) => /recorded as initial sales|«بيع مبدئي»/.test(line));

const TITLES = {
  sales: ["Sales evidence: {homes} in {place}, {period}", "Sales evidence: {place}, {period}"],
  rent: ["Rent evidence: {homes} in {place}, {period}", "Rent evidence: {place}, {period}"],
  yield: ["Rental yield evidence: {homes} in {place}, {period}", "Rental yield evidence: {place}, {period}"],
} as const;

const pluralType = (type: QueryPlan["propertyType"]): string => {
  if (type === "any") return "homes";
  return `${type}s`;
};

const subject = (plan: QueryPlan): string => {
  const type = pluralType(plan.propertyType);
  if (plan.rooms === "studio") return plan.propertyType === "apartment" || plan.propertyType === "any" ? "studios" : `studio ${type}`;
  if (plan.rooms !== "any") return `${plan.rooms}-bedroom ${type}`;
  return type;
};

export function buildReportTitle(plan: QueryPlan, placeLabels: string[] = []): string {
  const places = [placeLabels, plan.areas, plan.communities].find((names) => names.length > 0) ?? [t("Dubai")];
  const size = plan.size ? `${isArabic() ? "،" : ","} ${sizeText(plan.size)}` : "";
  const homes = isArabic() ? arabicHomes(subject(plan), false) ?? "" : subject(plan);
  const [withHomes, placesOnly] = TITLES[plan.rentals ?? "sales"];
  // Each label already names its homes: "1-bed in JVC".
  if (plan.compareRooms) return t(placesOnly, { place: places.join(isArabic() ? "، " : ", "), period: reportPeriod(plan) }) + size;
  return t(withHomes, { homes, place: places.length > 2 ? places.join(isArabic() ? "، " : ", ") : places.join(isArabic() ? " و" : " and "), period: reportPeriod(plan) }) + size;
}

/** The browser tab's title for an answer: the place first, as a tab only shows the start. Also the name of a saved PDF. */
export function answerTitle(result: AskResult): string {
  if (result.unsupported) return homeTitle();
  const { plan } = result;
  const places = [result.placeLabels, plan.areas, plan.communities].find((names) => names.length > 0) ?? [result.busiest ? t("Areas with the most sales") : t("Dubai")];
  const homes = isArabic() ? arabicHomes(subject(plan), false) ?? "" : subject(plan);
  const asked = result.priceCheck ? askedPrice(result.priceCheck) : result.rentCheck ? dirhams(result.rentCheck.rent) : "";
  return `${[places.join(isArabic() ? "، " : ", "), asked, ...(plan.compareRooms ? [] : [homes])].filter(Boolean).join(" · ")} | ${t("Sold in Dubai")}`;
}

export function reportPeriod(plan: Pick<QueryPlan, "dateFrom" | "dateTo">): string {
  return plan.dateFrom === plan.dateTo ? monthLong(plan.dateFrom) : `${monthLong(plan.dateFrom)} – ${monthLong(plan.dateTo)}`;
}

export function selectComparables(records: SaleRecord[], limit = 10): SaleRecord[] {
  if (limit <= 0) return [];
  return [...records]
    .sort((a, b) => b.instance_date.localeCompare(a.instance_date) || b.transaction_id.localeCompare(a.transaction_id))
    .slice(0, limit);
}

export function buildWhatsAppSummary(result: AskResult, agent: Pick<AgentDetails, "name" | "agency">, link = ""): string {
  const kind = reportKind(result);
  if (!kind) return "";
  const comparing = (result.areas?.length ?? 0) > 1;
  const preparedBy = agent.agency.trim() ? `${agent.name.trim()}${isArabic() ? "،" : ","} ${agent.agency.trim()}` : agent.name.trim();
  const closing = [
    // Before the source's links: WhatsApp previews the first link in a message.
    ...(link ? [t("See the full answer: {link}", { link })] : []),
    t("Period: {value}", { value: reportPeriod(result.plan) }),
    t("Prepared by: {value}", { value: preparedBy }),
    ...sourceTextLines(result.dataAttribution, reportSources(result)),
  ];
  const title = buildReportTitle(result.plan, result.placeLabels);
  if (kind !== "sales") return [title, ...(result.answer ? [result.answer.headline] : []), ...reportDetails(result), ...closing].join("\n");
  const summary = result.summary!;
  // Off-plan and ready first: their joint median fits neither, so it's labelled.
  const split = result.registrationSplit;
  return [
    title,
    ...((result.priceCheck || result.budget || comparing) && result.answer ? [result.answer.headline] : []),
    ...(comparing ? comparedGroups(result).flatMap(({ label, sides }) => [...(label ? [`${label}:`] : []), ...sides.map((side) => `${side.area}: ${aed(side.medianPrice)}, ${perSqft(side.medianPricePerSqft)}, ${salesCount(side.count)}`)]) : [
      ...(split ? [split.offPlan.line, split.ready.line, `${t(SPLIT_TOGETHER)}:`] : []),
      t("Median price: {value}", { value: aed(summary.medianPrice) }),
      t("Median per sq ft: {value}", { value: dirhams(summary.medianPricePerSqft) }),
      t("Sales: {value}", { value: num(summary.count) }),
    ]),
    ...yieldLines(result),
    ...initialSalesLines(result),
    ...[fewSalesNote(result)].filter((line) => line !== null),
    ...closing,
  ].join("\n");
}
