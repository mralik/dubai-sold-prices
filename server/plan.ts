// The query plan: the only thing the AI is allowed to produce.
//
// The AI never writes SQL. It fills in this plan, the plan is checked here,
// and compile.ts turns it into safe, parameterised SQL.

import { z } from "zod";
import { AREA_NAMES, canonicalArea } from "./areas";
import { DATA_INFO } from "./dataMode";
import { canonicalCommunity } from "./communities";
import { canonicalBuilding } from "./buildings";
import { MAX_SIDES, priceLabel, rentLabel, sizeWords, type Limits } from "./limits";

const DATA_START = DATA_INFO.from;
const DATA_END = DATA_INFO.to;
/** First month covered by the yearly price history, or null when there is none. */
const HISTORY_START = DATA_INFO.historyFrom ? `${DATA_INFO.historyFrom}-01` : null;

const LimitsSchema = z.object({ from: z.number().positive().nullable(), to: z.number().positive().nullable() });

export const QueryPlanSchema = z.object({
  status: z.enum(["ok", "unsupported"]).describe("Use 'unsupported' when the data can't answer the question."),
  unsupportedReason: z.string().describe("Short reason when status is 'unsupported'; empty string otherwise."),
  areas: z.array(z.enum(AREA_NAMES)).describe("0 to 4 areas. Empty means all areas in the dataset."),
  communities: z.array(z.string()).max(MAX_SIDES).describe("0 to 4 exact communities. Empty means all communities."),
  buildings: z.array(z.string()).max(MAX_SIDES).optional().describe("0 to 4 building keys. Filled in by code, never by the AI."),
  propertyType: z.enum(["any", "apartment", "villa", "townhouse"]),
  rooms: z.enum(["any", "studio", "1", "2", "3", "4", "5+"]),
  compareRooms: z.array(z.enum(["studio", "1", "2", "3", "4", "5+"])).max(MAX_SIDES).optional().describe("Bedroom counts to compare in each place. `rooms` is then \"any\". Filled in by code, never by the AI."),
  registration: z.enum(["any", "off-plan", "ready"]),
  dateFrom: z.string().describe("First month included, format YYYY-MM."),
  dateTo: z.string().describe("Last month included, format YYYY-MM."),
  metric: z.enum(["median_price", "median_price_per_sqft", "count"]),
  groupBy: z.enum(["none", "month", "year", "area"]),
  rentals: z.enum(["rent", "yield"]).optional().describe("Set for rent and yield questions. Filled in by code, never by the AI."),
  asking: z.object({ price: z.number().positive(), perSqft: z.boolean(), sizeSqft: z.number().positive().nullable() }).optional().describe("An asking price to compare with past sales. Filled in by code, never by the AI."),
  rentCheck: z.object({ amount: z.number().positive(), monthly: z.boolean(), sizeSqft: z.number().positive().nullable(), assumed: z.boolean() }).optional().describe("A rent to compare with past contracts. Filled in by code, never by the AI."),
  budget: z.number().positive().optional().describe("The most to pay for a home. Filled in by code, never by the AI."),
  priceFrom: z.number().positive().optional().describe("The least to pay for a home. Filled in by code, never by the AI."),
  rentLimit: LimitsSchema.optional().describe("Yearly rents to count among past contracts. Filled in by code, never by the AI."),
  size: LimitsSchema.optional().describe("Sizes to include, in sq ft. Filled in by code, never by the AI."),
  listBuildings: z.boolean().optional().describe("List the buildings where past sales fit a price. Filled in by code, never by the AI."),
  busiest: z.boolean().optional().describe("List the areas with the most sales. Filled in by code, never by the AI."),
  contracts: z.enum(["new", "renewed"]).optional().describe("Only new or only renewed rent contracts. Filled in by code, never by the AI."),
});

export type QueryPlan = z.infer<typeof QueryPlanSchema>;

export const placesIn = (plan: QueryPlan): number => plan.areas.length + plan.communities.length + (plan.buildings?.length ?? 0);
/** How many things an answer compares: places, bedroom counts, or both together. */
export const sidesIn = (plan: QueryPlan): number => placesIn(plan) * (plan.compareRooms?.length ?? 1);
/** The prices a home has to be within, if the question gives any. */
export const priceLimits = (plan: QueryPlan): Limits | null => (plan.budget || plan.priceFrom ? { from: plan.priceFrom ?? null, to: plan.budget ?? null } : null);

export const SIZE_NEEDS_SALES = "I can only filter by size for sales in a place you name, over the last 12 months. For example, \"apartments over 1,000 sq ft in JVC\".";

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

  plan.areas = [...new Set(plan.areas.map((a) => canonicalArea(a)).filter((a): a is string => a !== null))].slice(0, MAX_SIDES);
  plan.communities = [...new Set(plan.communities.map((community) => canonicalCommunity(community)).filter((community): community is string => community !== null))].slice(0, MAX_SIDES);
  if (plan.areas.length + plan.communities.length > MAX_SIDES) plan.communities = plan.communities.slice(0, Math.max(0, MAX_SIDES - plan.areas.length));

  if (plan.buildings) {
    plan.buildings = [...new Set(plan.buildings.map((key) => canonicalBuilding(key)).filter((key): key is string => key !== null))];
    plan.communities = plan.communities.slice(0, Math.max(0, MAX_SIDES - plan.buildings.length));
    plan.areas = plan.areas.slice(0, Math.max(0, MAX_SIDES - plan.buildings.length - plan.communities.length));
  }
  if (plan.compareRooms) {
    plan.compareRooms = [...new Set(plan.compareRooms)].slice(0, Math.floor(MAX_SIDES / Math.max(1, placesIn(plan))));
    plan.rooms = "any";
    if (plan.compareRooms.length < 2) {
      plan.rooms = plan.compareRooms[0] ?? "any";
      delete plan.compareRooms;
    }
  }

  if (!MONTH.test(plan.dateFrom) || !MONTH.test(plan.dateTo)) {
    Object.assign(plan, defaultDateRange());
    warnings.push("I couldn't read the dates, so I used the last 12 months.");
  }
  if (plan.dateFrom > plan.dateTo) [plan.dateFrom, plan.dateTo] = [plan.dateTo, plan.dateFrom];
  if (plan.size && (plan.rentals || placesIn(plan) === 0)) return { plan: { ...plan, status: "unsupported", unsupportedReason: SIZE_NEEDS_SALES }, warnings };
  if (plan.rentals) return { plan: fitToRents(plan, warnings), warnings };
  // A price is only checked against single recent sales, not yearly figures.
  if (plan.asking) Object.assign(plan, { groupBy: "none", metric: plan.asking.perSqft ? "median_price_per_sqft" : "median_price" });
  const limits = priceLimits(plan);
  if (plan.busiest && (placesIn(plan) > 0 || limits || plan.asking)) delete plan.busiest;
  if (plan.busiest) Object.assign(plan, { groupBy: "none", metric: "count" });
  // Each building needs one clear figure, so ready and off-plan homes aren't mixed, nor apartments and villas.
  if (plan.listBuildings && (!limits || plan.buildings?.length || plan.asking)) delete plan.listBuildings;
  if (plan.listBuildings && plan.registration === "any") {
    plan.registration = "ready";
    if (plan.rooms !== "any" && !plan.size) warnings.push('This list counts ready homes. Add "off-plan" to see those instead.');
  }
  if (plan.listBuildings && plan.propertyType === "any") plan.propertyType = "apartment";
  if (limits) {
    if (limits.from && limits.to && limits.from > limits.to) [plan.priceFrom, plan.budget] = [limits.to, limits.from];
    if (plan.groupBy === "month" || plan.groupBy === "year") warnings.push(limits.from ? "A price range is compared with the whole period, so this shows no trend." : "A budget is compared with the whole period, so this shows no trend.");
    Object.assign(plan, { groupBy: sidesIn(plan) > 1 ? "area" : "none", metric: "median_price" });
    // Areas are compared from figures worked out in advance for the whole period.
    if (placesIn(plan) === 0 || plan.listBuildings) {
      if (plan.listBuildings) plan.groupBy = "none";
      if (plan.dateFrom !== DATA_START || plan.dateTo !== DATA_END) warnings.push(`${plan.listBuildings ? "Buildings" : "Areas"} are compared over one period, ${periodLabel(DATA_START, DATA_END)}.`);
      return { plan: { ...plan, ...defaultDateRange() }, warnings };
    }
  }
  // Whole years that start before the monthly data are answered from the yearly history.
  const wholeYears = !plan.asking && !limits && !plan.busiest && plan.dateFrom.endsWith("-01") && (plan.dateTo.endsWith("-12") || plan.dateTo >= DATA_END);
  if (HISTORY_START && HISTORY_START < DATA_START && plan.dateFrom < DATA_START && wholeYears) plan.groupBy = "year";
  if (plan.groupBy === "year") {
    if (plan.size) return { plan: { ...plan, status: "unsupported", unsupportedReason: SIZE_NEEDS_SALES }, warnings };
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
    if (HISTORY_START && HISTORY_START < DATA_START && !plan.asking && !limits && !plan.busiest) warnings.push("For earlier years, ask about a whole year, such as \"in 2022\" or \"since 2020\".");
  }
  if (plan.groupBy === "area" && sidesIn(plan) < 2) plan.groupBy = "none";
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
  if (plan.rentCheck || plan.rentLimit) {
    if (!isDefault) warnings.push(`A rent is compared with the latest 12 months, ${periodLabel(rents.windowFrom, rents.windowTo)}.`);
    return { ...recent, groupBy: plan.rentLimit && sidesIn(plan) > 1 ? "area" : "none", metric: "median_price" };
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
    ...(plan.compareRooms ? [] : [plan.rooms === "any" ? "Any size" : ROOM_LABEL[plan.rooms][0]!.toUpperCase() + ROOM_LABEL[plan.rooms].slice(1)]),
    ...(plan.rentals === "yield" ? ["New rents and ready sales"] : plan.rentals ? [plan.contracts === "renewed" ? "Renewed contracts" : plan.contracts === "new" || plan.rentLimit ? "New contracts" : "New and renewed contracts"]
      : [plan.registration === "any" ? "Off-plan and ready" : plan.registration === "off-plan" ? "Off-plan only" : "Ready only"]),
    periodLabel(plan.dateFrom, plan.dateTo),
    plan.rentCheck ? `Rent AED ${plan.rentCheck.amount.toLocaleString("en-US")} a ${plan.rentCheck.monthly ? "month" : "year"}` : plan.asking ? `Asking price ${plan.asking.perSqft ? `AED ${plan.asking.price.toLocaleString("en-US")} per sq ft` : `AED ${plan.asking.price.toLocaleString("en-US")}`}` : plan.rentals === "yield" ? "Gross rental yield" : plan.rentals ? (plan.metric === "count" ? "Number of rent contracts" : plan.metric === "median_price_per_sqft" ? "Median yearly rent per sq ft" : "Median yearly rent")
      : plan.busiest ? "Areas with the most sales" : plan.metric === "median_price" ? "Median price" : plan.metric === "median_price_per_sqft" ? "Median price per sq ft" : "Number of sales",
  ];
  const limits = priceLimits(plan);
  if (limits) parts.splice(-1, 1, priceLabel(limits));
  if (plan.rentLimit) parts.splice(-1, 1, rentLabel(plan.rentLimit));
  if (plan.size) parts.push(sizeWords(plan.size));
  const size = plan.asking?.sizeSqft ?? plan.rentCheck?.sizeSqft;
  if (size) parts.push(`About ${size.toLocaleString("en-US")} sq ft`);
  if (plan.groupBy === "month") parts.push("Month by month");
  if (plan.groupBy === "year") parts.push("Year by year");
  return parts;
}

export { ROOM_LABEL };
