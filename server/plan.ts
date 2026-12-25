// The query plan: the only thing the AI is allowed to produce.
//
// The AI never writes SQL. It fills in this plan, the plan is checked here,
// and compile.ts turns it into safe, parameterised SQL.

import { z } from "zod";
import { AREA_NAMES, canonicalArea } from "./areas";
import { DATA_INFO } from "./dataMode";
import { canonicalCommunity } from "./communities";
import { canonicalBuilding } from "./buildings";

const DATA_START = DATA_INFO.from;
const DATA_END = DATA_INFO.to;
/** First month covered by the yearly price history, or null when there is none. */
const HISTORY_START = DATA_INFO.historyFrom ? `${DATA_INFO.historyFrom}-01` : null;

export const QueryPlanSchema = z.object({
  status: z.enum(["ok", "unsupported"]).describe("Use 'unsupported' when the data can't answer the question."),
  unsupportedReason: z.string().describe("Short reason when status is 'unsupported'; empty string otherwise."),
  areas: z.array(z.enum(AREA_NAMES)).describe("0 to 2 areas. Empty means all areas in the dataset."),
  communities: z.array(z.string()).max(2).describe("0 to 2 exact communities. Empty means all communities."),
  buildings: z.array(z.string()).max(2).optional().describe("0 to 2 building keys. Filled in by code, never by the AI."),
  propertyType: z.enum(["any", "apartment", "villa", "townhouse"]),
  rooms: z.enum(["any", "studio", "1", "2", "3", "4", "5+"]),
  registration: z.enum(["any", "off-plan", "ready"]),
  dateFrom: z.string().describe("First month included, format YYYY-MM."),
  dateTo: z.string().describe("Last month included, format YYYY-MM."),
  metric: z.enum(["median_price", "median_price_per_sqft", "count"]),
  groupBy: z.enum(["none", "month", "year", "area"]),
  rentals: z.enum(["rent", "yield"]).optional().describe("Set for rent and yield questions. Filled in by code, never by the AI."),
  asking: z.object({ price: z.number().positive(), perSqft: z.boolean(), sizeSqft: z.number().positive().nullable() }).optional().describe("An asking price to compare with past sales. Filled in by code, never by the AI."),
  rentCheck: z.object({ amount: z.number().positive(), monthly: z.boolean(), sizeSqft: z.number().positive().nullable(), assumed: z.boolean() }).optional().describe("A rent to compare with past contracts. Filled in by code, never by the AI."),
  budget: z.number().positive().optional().describe("The most to pay for a home. Filled in by code, never by the AI."),
  contracts: z.enum(["new", "renewed"]).optional().describe("Only new or only renewed rent contracts. Filled in by code, never by the AI."),
});

export type QueryPlan = z.infer<typeof QueryPlanSchema>;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Adds n months to YYYY-MM (n can be negative). */
export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** The default period when a question doesn't name one: the full available range. */
export const defaultDateRange = () => ({ dateFrom: DATA_START, dateTo: DATA_END });

export interface PlanCheck {
  plan: QueryPlan;
  warnings: string[];
}

/**
 * Checks and tidies a plan from any source (Claude or the built-in reader).
 * Throws if the plan can't be used.
 */
export function validatePlan(input: unknown): PlanCheck {
  const parsed = QueryPlanSchema.safeParse(input);
  if (!parsed.success) throw new Error("The question couldn't be turned into a valid query plan.");
  const plan = { ...parsed.data };
  const warnings: string[] = [];

  if (plan.status === "unsupported") return { plan, warnings };

  plan.areas = [...new Set(plan.areas.map((a) => canonicalArea(a)).filter((a): a is string => a !== null))].slice(0, 2);
  plan.communities = [...new Set(plan.communities.map((community) => canonicalCommunity(community)).filter((community): community is string => community !== null))].slice(0, 2);
  if (plan.areas.length + plan.communities.length > 2) plan.communities = plan.communities.slice(0, Math.max(0, 2 - plan.areas.length));

  if (plan.buildings) {
    plan.buildings = [...new Set(plan.buildings.map((key) => canonicalBuilding(key)).filter((key): key is string => key !== null))];
    plan.communities = plan.communities.slice(0, Math.max(0, 2 - plan.buildings.length));
    plan.areas = plan.areas.slice(0, Math.max(0, 2 - plan.buildings.length - plan.communities.length));
  }

  if (!MONTH.test(plan.dateFrom) || !MONTH.test(plan.dateTo)) {
    Object.assign(plan, defaultDateRange());
    warnings.push("I couldn't read the dates, so I used the last 12 months.");
  }
  if (plan.dateFrom > plan.dateTo) [plan.dateFrom, plan.dateTo] = [plan.dateTo, plan.dateFrom];
  if (plan.rentals) return { plan: fitToRents(plan, warnings), warnings };
  // A price is only checked against single recent sales, not yearly figures.
  if (plan.asking) Object.assign(plan, { groupBy: "none", metric: plan.asking.perSqft ? "median_price_per_sqft" : "median_price" });
  if (plan.budget) {
    const places = plan.areas.length + plan.communities.length + (plan.buildings?.length ?? 0);
    if (plan.groupBy === "month" || plan.groupBy === "year") warnings.push("A budget is compared with the whole period, so this shows no trend.");
    Object.assign(plan, { groupBy: places === 2 ? "area" : "none", metric: "median_price" });
    // Areas are compared from figures worked out in advance for the whole period.
    if (places === 0) {
      if (plan.dateFrom !== DATA_START || plan.dateTo !== DATA_END) warnings.push(`Areas are compared over one period, ${periodLabel(DATA_START, DATA_END)}.`);
      return { plan: { ...plan, ...defaultDateRange() }, warnings };
    }
  }
  // Whole years that start before the monthly data are answered from the yearly history.
  const wholeYears = !plan.asking && !plan.budget && plan.dateFrom.endsWith("-01") && (plan.dateTo.endsWith("-12") || plan.dateTo >= DATA_END);
  if (HISTORY_START && HISTORY_START < DATA_START && plan.dateFrom < DATA_START && wholeYears) plan.groupBy = "year";
  if (plan.groupBy === "year") {
    if (HISTORY_START) return { plan: fitToHistory(plan, HISTORY_START, warnings), warnings };
    plan.groupBy = "month";
  }
  if (plan.dateFrom < DATA_START) {
    plan.dateFrom = DATA_START;
    warnings.push(`The data starts in ${monthLabel(DATA_START)}.`);
  }
  if (plan.dateTo > DATA_END) {
    plan.dateTo = DATA_END;
    warnings.push(`The latest data is from ${monthLabel(DATA_END)}.`);
  }
  if (plan.dateFrom > DATA_END || plan.dateTo < DATA_START) {
    Object.assign(plan, defaultDateRange());
    warnings.push("That period is outside the data, so I used the last 12 months.");
    if (HISTORY_START && HISTORY_START < DATA_START && !plan.asking && !plan.budget) warnings.push("For earlier years, ask about a whole year, such as \"in 2022\" or \"since 2020\".");
  }
  if (plan.groupBy === "area" && plan.areas.length + plan.communities.length + (plan.buildings?.length ?? 0) < 2) plan.groupBy = "none";
  if (plan.groupBy === "month" && DATA_START === DATA_END) {
    warnings.push(`Trends need more than one month of data. The current data covers ${monthLongLabel(DATA_START)}.`);
  }

  return { plan, warnings };
}

/** Widens the period to whole years and keeps it inside the yearly history. */
function fitToHistory(plan: QueryPlan, start: string, warnings: string[]): QueryPlan {
  let from = `${plan.dateFrom.slice(0, 4)}-01`;
  let to = `${plan.dateTo.slice(0, 4)}-12`;
  if (from < start) {
    from = start;
    warnings.push(`Yearly figures start in ${start.slice(0, 4)}.`);
  }
  if (to < start || from > DATA_END) {
    from = start;
    to = DATA_END;
    warnings.push("That period is outside the data, so I used every year available.");
  }
  return { ...plan, dateFrom: from, dateTo: to > DATA_END ? DATA_END : to };
}

/** Rents are worked out for the latest 12 months and for whole years, so other periods move to the nearest of those. */
function fitToRents(plan: QueryPlan, warnings: string[]): QueryPlan {
  const rents = DATA_INFO.rents;
  if (!rents) return { ...plan, status: "unsupported", unsupportedReason: "This data only covers sales, not rents." };
  const recent = { ...plan, dateFrom: rents.windowFrom, dateTo: rents.windowTo, groupBy: plan.groupBy === "area" ? "area" as const : "none" as const };
  const isDefault = (plan.dateFrom === DATA_START && plan.dateTo === DATA_END) || (plan.dateFrom === rents.windowFrom && plan.dateTo === rents.windowTo);
  const isTrend = plan.groupBy === "year" || plan.groupBy === "month";
  // Yields also need sales, which go back less far.
  const first = plan.rentals === "yield" && DATA_INFO.historyFrom && DATA_INFO.historyFrom > rents.from ? DATA_INFO.historyFrom : rents.from;
  const last = rents.windowTo.slice(0, 4);
  if (plan.rentCheck) {
    if (!isDefault) warnings.push(`A rent is compared with the latest 12 months, ${periodLabel(rents.windowFrom, rents.windowTo)}.`);
    return { ...recent, groupBy: "none", metric: "median_price" };
  }
  if (isDefault && !isTrend) return recent;
  let from = isDefault ? first : plan.dateFrom.slice(0, 4);
  let to = isDefault ? last : plan.dateTo.slice(0, 4);
  const wholeYears = isDefault || (plan.dateFrom.endsWith("-01") && (plan.dateTo.endsWith("-12") || plan.dateTo >= rents.windowTo));
  if (!wholeYears && !isTrend && plan.dateFrom >= rents.windowFrom) {
    warnings.push(`Rents are worked out for 12 months or for whole years, so this covers ${periodLabel(rents.windowFrom, rents.windowTo)}.`);
    return recent;
  }
  if (!wholeYears) warnings.push(`Rents are worked out for whole years, so this covers ${from === to ? `all of ${from}` : `${from} to ${to}`}.`);
  if (to < first || from > last) {
    warnings.push(`Yearly ${plan.rentals === "yield" ? "yields" : "rents"} start in ${first}, so I used every year available.`);
    [from, to] = [first, last];
  } else if (from < first) {
    warnings.push(`Yearly ${plan.rentals === "yield" ? "yields" : "rents"} start in ${first}.`);
    from = first;
  }
  return { ...plan, groupBy: "year", dateFrom: `${from}-01`, dateTo: to >= last ? rents.windowTo : `${to}-12` };
}

export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function monthLongLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function periodLabel(dateFrom: string, dateTo: string): string {
  return dateFrom === dateTo ? monthLongLabel(dateFrom) : `${monthLongLabel(dateFrom)} – ${monthLongLabel(dateTo)}`;
}

const ROOM_LABEL: Record<QueryPlan["rooms"], string> = {
  any: "any size", studio: "studios", "1": "1-bedroom", "2": "2-bedroom", "3": "3-bedroom", "4": "4-bedroom", "5+": "5+ bedroom",
};

/** A human-readable summary of how the question was read, shown to the user. */
export function describePlan(plan: QueryPlan, placeLabels: string[] = []): string[] {
  if (plan.status === "unsupported") return [];
  const parts = [
    placeLabels.length ? placeLabels.join(" vs ") : plan.areas.length ? plan.areas.join(" vs ") : plan.communities.length ? plan.communities.join(" vs ") : "All areas",
    plan.propertyType === "any" ? "All property types" : `${plan.propertyType[0]!.toUpperCase()}${plan.propertyType.slice(1)}s`,
    plan.rooms === "any" ? "Any size" : ROOM_LABEL[plan.rooms][0]!.toUpperCase() + ROOM_LABEL[plan.rooms].slice(1),
    ...(plan.rentals === "yield" ? ["New rents and ready sales"] : plan.rentals ? [plan.contracts === "renewed" ? "Renewed contracts" : plan.contracts === "new" ? "New contracts" : "New and renewed contracts"]
      : [plan.registration === "any" ? "Off-plan and ready" : plan.registration === "off-plan" ? "Off-plan only" : "Ready only"]),
    periodLabel(plan.dateFrom, plan.dateTo),
    plan.rentCheck ? `Rent AED ${plan.rentCheck.amount.toLocaleString("en-US")} a ${plan.rentCheck.monthly ? "month" : "year"}` : plan.asking ? `Asking price ${plan.asking.perSqft ? `AED ${plan.asking.price.toLocaleString("en-US")} per sq ft` : `AED ${plan.asking.price.toLocaleString("en-US")}`}` : plan.rentals === "yield" ? "Gross rental yield" : plan.rentals ? (plan.metric === "count" ? "Number of rent contracts" : plan.metric === "median_price_per_sqft" ? "Median yearly rent per sq ft" : "Median yearly rent")
      : plan.metric === "median_price" ? "Median price" : plan.metric === "median_price_per_sqft" ? "Median price per sq ft" : "Number of sales",
  ];
  if (plan.budget) parts.splice(-1, 1, `Up to AED ${plan.budget.toLocaleString("en-US")}`);
  const size = plan.asking?.sizeSqft ?? plan.rentCheck?.sizeSqft;
  if (size) parts.push(`About ${size.toLocaleString("en-US")} sq ft`);
  if (plan.groupBy === "month") parts.push("Month by month");
  if (plan.groupBy === "year") parts.push("Year by year");
  return parts;
}

export { ROOM_LABEL };
