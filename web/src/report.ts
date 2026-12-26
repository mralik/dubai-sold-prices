import type { AskResult } from "./api";
import type { QueryPlan } from "../../server/plan";
import type { SaleRecord } from "../../server/sampleData";
import { sourceTextLines } from "./dataSource";
import { arabicHomes } from "../../server/arabic/homes";
import { sizeText } from "./budget";
import { aed, dirhams, monthLong, num, perSqft, salesCount } from "./format";
import { isArabic, t } from "./language";

export interface AgentDetails {
  name: string;
  agency: string;
  note: string;
}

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
  // Each label already names its homes: "1-bed in JVC".
  if (plan.compareRooms) return t("Sales evidence: {place}, {period}", { place: places.join(isArabic() ? "، " : ", "), period: reportPeriod(plan) }) + size;
  return t("Sales evidence: {homes} in {place}, {period}", { homes, place: places.length > 2 ? places.join(isArabic() ? "، " : ", ") : places.join(isArabic() ? " و" : " and "), period: reportPeriod(plan) }) + size;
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

export function buildWhatsAppSummary(result: AskResult, agent: Pick<AgentDetails, "name" | "agency">): string {
  const summary = result.summary;
  if (!summary || summary.count === 0) return "";
  const comparing = (result.areas?.length ?? 0) > 1;
  const preparedBy = agent.agency.trim() ? `${agent.name.trim()}${isArabic() ? "،" : ","} ${agent.agency.trim()}` : agent.name.trim();
  return [
    buildReportTitle(result.plan, result.placeLabels),
    ...((result.priceCheck || result.budget || comparing) && result.answer ? [result.answer.headline] : []),
    ...(comparing ? result.areas.map((side) => `${side.area}: ${aed(side.medianPrice)}, ${perSqft(side.medianPricePerSqft)}, ${salesCount(side.count)}`) : [
      t("Median price: {value}", { value: aed(summary.medianPrice) }),
      t("Median per sq ft: {value}", { value: dirhams(summary.medianPricePerSqft) }),
      t("Sales: {value}", { value: num(summary.count) }),
    ]),
    t("Period: {value}", { value: reportPeriod(result.plan) }),
    t("Prepared by: {value}", { value: preparedBy }),
    ...sourceTextLines(result.dataAttribution),
  ].join("\n");
}
