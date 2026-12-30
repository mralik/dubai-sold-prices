// Changes a query plan with the filters under an answer, and lists the changes that make sense for it.

import { isRentOnlyArea } from "./areas";
import { DATA_INFO } from "./dataMode";
import type { FilterChoices, Filters } from "./filters";
import { addMonths, defaultDateRange, placesIn, priceLimits, sidesIn, type QueryPlan } from "./plan";

const LAST_YEAR = Number(DATA_INFO.to.slice(0, 4));

/** A price or rent to check, or a limit on either. What it measures is fixed. */
const isCheck = (plan: QueryPlan): boolean => Boolean(plan.asking || plan.rentCheck || plan.rentLimit || priceLimits(plan));
/** These compare similar homes, so they need the number of bedrooms. */
const needsBeds = (plan: QueryPlan): boolean => Boolean(plan.rentCheck || plan.listBuildings || (plan.asking && !plan.asking.sizeSqft));

const hasBeds = (plan: QueryPlan): boolean => plan.rooms !== "any" || plan.compareRooms !== undefined;

function periodsFor(plan: QueryPlan): string[] {
  if (plan.rentCheck || plan.rentLimit || plan.listBuildings || (priceLimits(plan) && placesIn(plan) === 0)) return [];
  const recent = plan.rentals ? ["latest"] : ["latest", "6m", "3m"];
  const starts = [DATA_INFO.historyFrom, plan.rentals && DATA_INFO.rents?.from].filter((year): year is string => Boolean(year));
  const first = plan.rentals === "rent" ? DATA_INFO.rents?.from : starts.sort().at(-1);
  // A yield over time needs the number of bedrooms.
  // Yearly figures are worked out in advance, so they can't be limited to a size.
  if (isCheck(plan) || plan.busiest || plan.size || !first || (plan.rentals === "yield" && !hasBeds(plan))) return recent;
  const last = plan.rentals ? Number(DATA_INFO.rents!.windowTo.slice(0, 4)) : LAST_YEAR;
  return [...recent, ...Array.from({ length: last - Number(first) + 1 }, (_, i) => String(last - i)), "all"];
}

function showFor(plan: QueryPlan): string[] {
  if (isCheck(plan) || plan.busiest) return [];
  if (plan.areas.some(isRentOnlyArea)) return ["rent"];
  return ["price", "psf", "sales", ...(DATA_INFO.rents && !plan.size ? ["rent", "yield"] : [])];
}

const withoutTrend = (plan: QueryPlan): QueryPlan["groupBy"] => (sidesIn(plan) > 1 ? "area" : "none");

/** The plan with the visitor's changes. A change that doesn't fit the question is left out. */
export function applyFilters(original: QueryPlan, filters: Filters): QueryPlan {
  if (original.status !== "ok") return original;
  const plan = { ...original };
  if (filters.show && showFor(plan).includes(filters.show)) {
    if (filters.show === "rent" || filters.show === "yield") {
      Object.assign(plan, { rentals: filters.show, metric: "median_price", registration: "any" });
      // Rents have no monthly figures.
      if (plan.groupBy === "month") plan.groupBy = withoutTrend(plan);
      if (filters.show === "yield") delete plan.contracts;
    } else {
      delete plan.rentals;
      delete plan.contracts;
      plan.metric = ({ price: "median_price", psf: "median_price_per_sqft", sales: "count" } as const)[filters.show as "price"];
    }
  }
  if (filters.beds && !(filters.beds === "any" && needsBeds(plan))) {
    plan.rooms = filters.beds as QueryPlan["rooms"];
    delete plan.compareRooms;
    if (plan.groupBy === "area") plan.groupBy = withoutTrend(plan);
  }
  if (filters.type) plan.propertyType = filters.type as QueryPlan["propertyType"];
  if (plan.rooms === "studio" && (plan.propertyType === "villa" || plan.propertyType === "townhouse")) {
    if (filters.type && !filters.beds && !needsBeds(plan)) plan.rooms = "any";
    else plan.propertyType = "apartment";
  }
  if (filters.status && !plan.rentals) plan.registration = filters.status as QueryPlan["registration"];
  if (filters.period && periodsFor(plan).includes(filters.period)) {
    const { period } = filters;
    if (plan.groupBy === "year") plan.groupBy = withoutTrend(plan);
    if (period === "latest") Object.assign(plan, defaultDateRange());
    else if (period === "all") Object.assign(plan, { dateFrom: `${(plan.rentals === "rent" ? DATA_INFO.rents?.from : undefined) ?? DATA_INFO.historyFrom}-01`, dateTo: DATA_INFO.to, groupBy: "year" });
    else if (period === "6m" || period === "3m") Object.assign(plan, { dateFrom: addMonths(DATA_INFO.to, period === "6m" ? -5 : -2), dateTo: DATA_INFO.to });
    else Object.assign(plan, { dateFrom: `${period}-01`, dateTo: `${period}-12` > DATA_INFO.to ? DATA_INFO.to : `${period}-12` });
  }
  if ((filters.show || filters.beds) && plan.rentals === "yield" && !hasBeds(plan)) Object.assign(plan, defaultDateRange(), { groupBy: withoutTrend(plan) });
  return plan;
}

function periodOf(plan: QueryPlan): string {
  const { dateFrom, dateTo, groupBy } = plan;
  const { rents } = DATA_INFO;
  const end = plan.rentals && rents ? rents.windowTo : DATA_INFO.to;
  const range = defaultDateRange();
  if (groupBy !== "year" && ((dateFrom === range.dateFrom && dateTo === range.dateTo) || (plan.rentals && dateFrom === rents?.windowFrom && dateTo === end))) return "latest";
  if (dateTo === end && dateFrom === addMonths(end, -5)) return "6m";
  if (dateTo === end && dateFrom === addMonths(end, -2)) return "3m";
  const year = dateFrom.slice(0, 4);
  if (dateFrom.endsWith("-01") && dateTo.slice(0, 4) === year && (dateTo.endsWith("-12") || dateTo === end)) return year;
  const years = periodsFor(plan).filter((period) => /^\d+$/.test(period));
  return groupBy === "year" && dateTo === end && year === years.at(-1) ? "all" : "";
}

/** The filters to offer for a checked plan. */
export function filterChoices(plan: QueryPlan): FilterChoices {
  const bedrooms = ["any", "studio", "1", "2", "3", "4", "5+"];
  const [periods, shows] = [periodsFor(plan), showFor(plan)];
  // A check compares one type and one status, so once those are known "any" would only lead back to them.
  const only = (value: string, options: string[]) => ({ value, options: (plan.asking || plan.rentCheck || plan.listBuildings) && value !== "any" ? options.filter((option) => option !== "any") : options });
  return {
    ...(shows.length > 1 ? { show: { value: plan.rentals ?? { median_price: "price", median_price_per_sqft: "psf", count: "sales" }[plan.metric], options: shows } } : {}),
    // Several bedroom counts are being compared, so none of them is chosen.
    beds: { value: plan.compareRooms ? "" : plan.rooms, options: needsBeds(plan) ? bedrooms.slice(1) : bedrooms },
    // DLD records townhouses as villas.
    type: only(plan.propertyType, ["any", "apartment", "villa", ...(DATA_INFO.mode === "dld" ? [] : ["townhouse"])]),
    ...(plan.rentals ? {} : { status: only(plan.registration, ["any", "off-plan", "ready"]) }),
    ...(periods.length > 1 ? { period: { value: periodOf(plan), options: periods } } : {}),
  };
}
