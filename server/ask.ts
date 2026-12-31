// The full pipeline: question -> plan -> SQL -> statistics -> answer.

import Anthropic from "@anthropic-ai/sdk";
import { readArabic } from "./arabic/read";
import { arabicResult } from "./arabic/write";
import { byPlace, comparedSplit, monthlySeries, summarize, trendChange, type AreaSummary, type ComparedSplit, type SeriesPoint, type Summary } from "./aggregate";
import { registrationSplit as buildRegistrationSplit, writeAnswer, type Answer, type RegistrationSplit } from "./answer";
import { AREAS, EVERYDAY_NAMES } from "./areas";
import { claudePlan, CLAUDE_MODEL, estimateCostUsd, PlannerError } from "./claudePlanner";
import { findBusiest, type BusiestResult } from "./busiest";
import { budgetInPlaces, findAreas, type BudgetResult } from "./budget";
import { decimalCommas } from "./decimals";
import { findBuildingsWithin } from "./buildingFits";
import { buildingPageFor, type BuildingLink } from "./buildingDirectory";
import { buildingKey, loadBuildingSales, mergeSales, tidyName } from "./buildings";
import { compilePlan, ROW_LIMIT } from "./compile";
import { query } from "./database";
import { commercialPageFor, HOMES_ONLY_REASON, largeHomeQuestions, PENTHOUSE_REASON, asksAboutPrice, asksBusiest, asksWithLimits, buildingChoices, comparisonUnsupportedReason, demoPlan, filterIntentUnsupportedReason, MONTH_WORDS, namesBuilding, partOfArea, relatedQuestions, rentQuestion, similarBuildings, unusedPhrases, MORTGAGE_REASON } from "./demoPlanner";
import { applyFilters, filterChoices } from "./applyFilters";
import { hasFilters, type FilterChoices, type Filters } from "./filters";
import { assist, ASSIST_MODEL, assistantReady, isUnsure } from "./assist";
import { clarify, correctionNote, similarPlaces } from "./wording";
import { initialSalesNote } from "./initialSales";
import { loadHistory, writeHistoryAnswer, type History } from "./history";
import { buildingsToCheck, checkPrice, closestInSize, formatAsking, newestFirst, tooFewToCheck, type PriceCheck } from "./priceCheck";
import { addMonths, describePlan, monthLabel, priceLimits, validatePlan, type QueryPlan } from "./plan";
import { DATA_INFO } from "./dataMode";
import type { SaleRecord } from "./sampleData";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";
import { resolvedPlacesForQuestion, saleMatchesPlace, type ResolvedPlace } from "./placeLabels";
import { isBlankPlaceName, projectSubtitle } from "./projectLabel";
import { checkRent, type RentCheck } from "./rentCheck";
import { answerRentLimit } from "./rentLimit";
import { isWithin } from "./limits";
import { answerRents, rentsForSales, type RentResult } from "./rents";
import { isUnusual, unusualNote } from "./unusual";

/** How one answer was read. "assisted": the built-in reader ("demo"), with an AI model's help on the wording. The site's default is never "assisted". */
export type PlannerMode = "claude" | "demo" | "assisted";

/** A sale listed under an answer, with the address of its building's page if it has one. */
export type AnswerSale = SaleRecord & { page?: string };

export interface AskResult {
  question: string;
  planner: { mode: PlannerMode; model: string | null; costUsd: number | null; note: string | null; /** The AI backup was needed but didn't reply, so this answer isn't kept. */ retry?: boolean };
  plan: QueryPlan;
  interpretation: string[];
  placeLabels: string[];
  unsupported: string | null;
  /** Questions to try instead, when a building name was unclear. */
  suggestions?: string[];
  /** For a mortgage question: the place it names, such as "area:Mirdif", or null. Its page may have an estimate. */
  mortgagePlace?: string | null;
  /** For a question about offices or shops: the part of the site that shows them. */
  commercialPage?: "offices" | "shops" | "both";
  /** True when the suggestions are other questions, not choices for an unclear name. */
  suggestionsRelated?: boolean;
  sql: string | null;
  answer: Answer | null;
  summary: Summary | null;
  areas: AreaSummary[];
  series: SeriesPoint[];
  seriesKeys: string[];
  seriesCounts: Record<string, number>[];
  records: AnswerSale[];
  /** Matching sales at unusually low prices. They're in no figure above. */
  unusual?: { count: number; records: AnswerSale[] };
  truncated: boolean;
  warnings: string[];
  dataAsOf: string;
  dataSourceLabel?: string;
  dataAttribution?: string;
  lowSample: boolean;
  registrationSplit: RegistrationSplit | null;
  /** The same for each side of a comparison. The headline and the monthly figures then cover ready homes, if every side has enough. */
  comparedSplit?: ComparedSplit | null;
  /** Yearly figures for the same places and filters. Null when there are none. */
  history: History | null;
  /** Rents and gross yields: the answer itself, or extra lines next to a sales answer. */
  rent?: RentResult | null;
  /** Where an asking price sits among past sales. The other figures then cover only those sales. */
  priceCheck?: PriceCheck;
  /** Where a rent sits among past contracts. */
  rentCheck?: RentCheck;
  /** The page about the building asked about, if it has one. */
  buildingPage?: BuildingLink | null;
  /** Where past sales fit a budget. */
  budget?: BudgetResult;
  /** The areas with the most sales. */
  busiest?: BusiestResult;
  /** What can be changed under the answer. Missing when the question itself can't be answered. */
  filters?: FilterChoices;
  /** True when the visitor changed something, so the question alone doesn't describe the answer. */
  filtered?: boolean;
  timingMs: number;
}

const DAILY_LIMIT = Number(process.env.DAILY_CLAUDE_CALL_LIMIT ?? 50);

/**
 * Limits for the public demo on Cloudflare's free plan, which allows 5 million
 * database rows read a day and 10 ms of computing per request. A Dubai-wide
 * question reads every sale, so the demo asks for a place instead.
 * Set by worker/setup.ts. Local runs have no limits.
 */
const FREE_PLAN_LIMITS = process.env.FREE_PLAN_LIMITS === "1";
export const FREE_PLAN_MAX_SALES = 25_000;
export const NEEDS_A_PLACE = "This free demo answers one area or community at a time. Add a place, for example \"1-bed apartments in JVC\" or \"Compare Dubai Marina and JVC\".";
export const TOO_MANY_SALES = `That matches more than ${FREE_PLAN_MAX_SALES.toLocaleString("en-US")} sales, which is more than this free demo can work through. Add a property type, a bedroom count or a shorter period.`;
/** Shown when the AI backup read the question, because it can misread one. */
export const AI_HELPED = "An AI model helped read this question. Check that the details shown match what you meant.";
export const NOT_IN_THE_RECORDS = "The sales and rent records can't answer that.";
let usage = { day: "", calls: 0 };

export function plannerMode(): PlannerMode {
  return process.env.ANTHROPIC_API_KEY ? "claude" : "demo";
}

function claudeAllowance(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (usage.day !== today) usage = { day: today, calls: 0 };
  if (usage.calls >= DAILY_LIMIT) return false;
  usage.calls++;
  return true;
}

function placeLabel(place: ResolvedPlace, rows: SaleRecord[]): string {
  if (place.kind !== "area" || place.rooms) return place.label;
  const aliases = AREAS.find((area) => area.name === place.name)?.aliases ?? [];
  if (aliases.length > 0 || (EVERYDAY_NAMES[place.name] && place.label !== place.name)) return place.label;
  const subtitle = projectSubtitle(rows.filter((row) => row.area_name_en === place.name).map((row) => ({ master: row.master_project ?? "", project: row.project_name })));
  if (!subtitle) return place.label;
  const labels = subtitle.replace(/^mostly /, "").split(", ").filter((label) => label.toLowerCase() !== place.label.toLowerCase() && label.toLowerCase() !== place.name.toLowerCase());
  return labels.length > 0 ? `${place.label} · mostly ${labels.join(", ")}` : place.label;
}

function monthsInRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

/** Matching sales, from the sales table, the building table or both when they're compared. */
async function loadSales(plan: QueryPlan): Promise<{ rows: SaleRecord[]; sql: string }> {
  const buildings = plan.buildings?.length ? await loadBuildingSales(plan) : null;
  if (buildings && plan.areas.length === 0 && plan.communities.length === 0) return { rows: mergeSales(buildings.sales), sql: buildings.sql };
  const { sql, params } = compilePlan(plan);
  const rows = await query<SaleRecord>(FREE_PLAN_LIMITS ? `${sql}\nLIMIT ${FREE_PLAN_MAX_SALES + 1}` : sql, params);
  return buildings ? { rows: mergeSales([...rows, ...buildings.sales]), sql: `${buildings.sql}\n\n${sql}` } : { rows, sql };
}

/** Places asked about by bedrooms where the records give no bedroom count for any sale, as in The Villa. */
async function withoutBedrooms(rows: SaleRecord[], plan: QueryPlan, places: ResolvedPlace[]): Promise<ResolvedPlace[]> {
  // Only villas lack them, so a question about apartments never costs a second read.
  if ((plan.rooms === "any" && !plan.compareRooms) || plan.rooms === "studio" || plan.propertyType === "apartment") return [];
  const empty = places.filter((place) => !rows.some((sale) => saleMatchesPlace(sale, place)));
  if (empty.length === 0) return [];
  const { compareRooms: _dropped, ...rest } = plan;
  const every = (await loadSales({ ...rest, rooms: "any" })).rows.filter((sale) => !isUnusual(sale.transaction_id));
  return empty.filter((place) => {
    const sales = every.filter((sale) => saleMatchesPlace(sale, place));
    return sales.length > 0 && sales.every((sale) => sale.rooms === "unknown");
  });
}

/** The same price in the area around a building with too few sales. */
function askInstead(plan: QueryPlan, area: string): string {
  const { price, perSqft, sizeSqft } = plan.asking!;
  const type = plan.propertyType === "any" ? "apartment" : plan.propertyType;
  const home = `${plan.rooms === "any" ? "" : plan.rooms === "studio" ? "studio " : `${plan.rooms}-bed `}${type}`;
  return `Is ${formatAsking(price)}${perSqft ? " per sq ft" : ""} fair for ${plan.rooms === "any" && type === "apartment" ? "an" : "a"} ${home}${sizeSqft ? ` of ${sizeSqft.toLocaleString("en-US")} sq ft` : ""} in ${area}?`;
}

export type Language = "en" | "ar";

/** Answers a question in English or Arabic. A question in Arabic is read either way. */
export async function ask(question: string, language: Language = "en", filters: Filters = {}): Promise<AskResult> {
  const text = decimalCommas(question);
  const reading = readArabic(text);
  const result = { ...await answerQuestion(reading?.english ?? text, question, filters), question };
  return language === "ar" ? arabicResult(result, reading) : result;
}

/** `typed` is the visitor's own text, which may be Arabic. `original` is that text in English. */
async function answerQuestion(original: string, typed: string, filters: Filters): Promise<AskResult> {
  const started = Date.now();
  const clarified = clarify(original);
  const { corrected } = clarified;
  let question = clarified.text;
  let rawPlan: QueryPlan;
  let planner: AskResult["planner"] = { mode: "demo", model: null, costUsd: null, note: null };

  const comparisonReason = comparisonUnsupportedReason(question);
  if (comparisonReason) {
    rawPlan = { ...demoPlan("apartments in Dubai"), status: "unsupported", unsupportedReason: comparisonReason };
  } else if (partOfArea(question) !== null || namesBuilding(question) || rentQuestion(question).asked || asksAboutPrice(question) || asksWithLimits(question) || asksBusiest(question)) {
    // There are thousands of building names, too many to list for Claude, so code reads these questions. It reads rent, asking-price and budget questions too.
    rawPlan = demoPlan(question);
  } else if (plannerMode() === "claude" && claudeAllowance()) {
    try {
      const result = await claudePlan(original);
      rawPlan = result.plan;
      planner = { mode: "claude", model: result.model ?? CLAUDE_MODEL, costUsd: estimateCostUsd(result.usage), note: null };
    } catch (err) {
      // Fall back to the free reader so the app keeps working.
      rawPlan = demoPlan(question);
      planner.note = err instanceof PlannerError ? err.message
        : err instanceof Anthropic.RateLimitError ? "Claude is busy right now, so the built-in reader answered."
        : err instanceof Anthropic.APIError ? `Claude returned an error (${err.status ?? "network"}), so the built-in reader answered.`
        : "Claude couldn't be reached, so the built-in reader answered.";
    }
  } else {
    rawPlan = demoPlan(question);
    if (plannerMode() === "claude") planner.note = "Today's Claude limit was reached, so the built-in reader answered.";
  }

  // A misspelled building is asked about, never guessed: many names differ by one word or number.
  const nearby = planner.mode === "demo" && isUnsure(rawPlan, question) ? similarBuildings(question) : null;
  if (nearby) rawPlan = { ...rawPlan, status: "unsupported", unsupportedReason: `I don't recognise '${nearby.typed}' yet.` };
  else if (planner.mode === "demo" && assistantReady() && isUnsure(rawPlan, question)) {
    const helped = await assist(question, typed);
    if (helped.kind === "reworded") {
      question = helped.question;
      rawPlan = demoPlan(question);
    } else if (helped.kind === "unanswerable") {
      rawPlan = { ...rawPlan, status: "unsupported", unsupportedReason: NOT_IN_THE_RECORDS };
    }
    if (helped.kind === "none") planner.retry = helped.retry;
    else planner = { ...planner, mode: "assisted", model: ASSIST_MODEL };
  }

  const filterReason = rawPlan.status === "ok" ? filterIntentUnsupportedReason(question, rawPlan) : null;
  if (filterReason) rawPlan = { ...rawPlan, status: "unsupported", unsupportedReason: filterReason };

  const { plan: checkedPlan, warnings } = validatePlan(applyFilters(rawPlan, filters));
  let plan = checkedPlan;
  if (DATA_INFO.mode === "dld" && plan.status === "ok" && plan.propertyType === "townhouse") {
    plan.propertyType = "villa";
    warnings.push("DLD records townhouses as villas, so this includes both.");
  }
  if (planner.mode === "assisted" && plan.status === "ok") warnings.push(AI_HELPED);
  if (planner.mode !== "claude") warnings.push(...corrected.map(correctionNote));
  // The built-in reader says which words it left out. Claude reads the whole question.
  if (planner.mode === "demo" && plan.status === "ok") {
    const unused = unusedPhrases(question);
    if (unused.length > 0) warnings.push(`I didn't understand ${unused.map((phrase) => `"${phrase}"`).join(" or ")}, so this answer doesn't take it into account.`);
  }
  // Words about what to show, or when, don't count once a filter has replaced them.
  const rentWords = rentQuestion(filters.show ? "" : question);
  const monthWords = !filters.period && MONTH_WORDS.test(question.toLowerCase());
  const resolvedPlaces = resolvedPlacesForQuestion(question, plan);
  const placeLabels = resolvedPlaces.map((place) => place.label);
  const base = {
    question, planner, plan, warnings, dataAsOf: DATA_INFO.latestTransactionDate,
    dataSourceLabel: DATA_INFO.sourceLabel, dataAttribution: DATA_INFO.attribution,
    placeLabels, interpretation: describePlan(plan, placeLabels),
    ...(plan.status === "ok" ? { filters: filterChoices(plan) } : {}),
    ...(hasFilters(filters) ? { filtered: true } : {}),
    ...(plan.buildings?.length === 1 && resolvedPlaces.length === 1 ? { buildingPage: await buildingPageFor(plan.buildings[0]!) } : {}),
    registrationSplit: null,
    history: null as History | null,
    areas: [] as AreaSummary[], series: [] as SeriesPoint[], seriesKeys: [] as string[], seriesCounts: [] as Record<string, number>[], records: [] as AnswerSale[],
  };

  const refuse = (reason: string): AskResult => ({ ...base, unsupported: reason, sql: null, answer: null, summary: null, lowSample: false, truncated: false, timingMs: Date.now() - started });
  if (plan.status === "unsupported") {
    const part = partOfArea(question);
    if (part && plan.unsupportedReason === part.reason) {
      return part.split ? { ...refuse(part.reason), suggestions: part.questions }
        : { ...refuse(part.reason), suggestions: [...part.questions, ...relatedQuestions(part.questions[0]!)].slice(0, 3), suggestionsRelated: true };
    }
    if (plan.unsupportedReason.startsWith(PENTHOUSE_REASON)) {
      const found = await Promise.all(largeHomeQuestions(question).map(async (text) => {
        const tried = await answerQuestion(text, text, {});
        return tried.rent || tried.summary?.count ? [text] : [];
      }));
      const suggestions = found.flat().length ? found.flat().slice(0, 3) : relatedQuestions(question);
      return { ...refuse(plan.unsupportedReason), ...(suggestions.length ? { suggestions, suggestionsRelated: true } : {}) };
    }
    const choices = nearby?.questions ?? buildingChoices(question);
    const asked = plan.unsupportedReason.startsWith(HOMES_ONLY_REASON) ? commercialPageFor(plan.unsupportedReason) : null;
    const refused = { ...refuse(plan.unsupportedReason || "I can't answer that from sales data."), ...(asked ? { commercialPage: asked } : {}) };
    if (choices.length) return { ...refused, suggestions: choices };
    const similar = plan.unsupportedReason.startsWith("I don't recognise") ? similarPlaces(question) : [];
    if (similar.length) return { ...refused, suggestions: similar };
    const related = relatedQuestions(question);
    if (plan.unsupportedReason === MORTGAGE_REASON) {
      const named = related.length ? demoPlan(related[0]!) : null;
      const places = named ? [...named.areas.map((name) => `area:${name}`), ...named.communities.map((name) => `community:${name}`)] : [];
      return { ...refused, suggestions: related, suggestionsRelated: true, mortgagePlace: places.length === 1 ? places[0]! : null };
    }
    return related.length ? { ...refused, suggestions: related, suggestionsRelated: true } : refused;
  }

  if (plan.rentCheck) {
    const checked = await checkRent(plan, resolvedPlaces);
    if ("refusal" in checked) return { ...refuse(checked.refusal), ...(checked.suggestions ? { suggestions: checked.suggestions } : {}) };
    warnings.push(...checked.warnings);
    return { ...base, plan: checked.plan, filters: filterChoices(checked.plan), interpretation: describePlan(checked.plan, placeLabels), unsupported: null, sql: checked.sql, answer: checked.answer, history: checked.history, rent: checked.rent, rentCheck: checked.check, summary: null, lowSample: false, truncated: false, timingMs: Date.now() - started };
  }
  if (plan.rentLimit) {
    const limited = await answerRentLimit(plan, resolvedPlaces);
    if ("refusal" in limited) return { ...refuse(limited.refusal), ...(limited.suggestions ? { suggestions: limited.suggestions } : {}) };
    return { ...base, unsupported: null, sql: limited.sql, answer: limited.answer, history: limited.history, rent: limited.rent, budget: limited.budget, summary: null, lowSample: false, truncated: false, timingMs: Date.now() - started };
  }
  if (plan.rentals) {
    const { monthly, namesPrice } = rentWords;
    if (plan.rentals === "rent" && namesPrice) warnings.push("This answer is about rents only. Ask about sale prices separately.");
    if (monthWords && plan.groupBy === "year" && !monthly) warnings.push("Rents are worked out by year, so this shows yearly figures.");
    const rents = await answerRents(plan, resolvedPlaces, { monthly });
    if ("refusal" in rents) return { ...refuse(rents.refusal), ...(rents.suggestions ? { suggestions: rents.suggestions } : {}) };
    warnings.push(...rents.warnings);
    return { ...base, unsupported: null, sql: rents.sql, answer: rents.answer, history: rents.history, rent: rents.rent, summary: null, lowSample: false, truncated: false, timingMs: Date.now() - started };
  }

  const limits = priceLimits(plan);
  if (limits && (resolvedPlaces.length === 0 || plan.listBuildings)) {
    const found = plan.listBuildings ? await findBuildingsWithin(plan, resolvedPlaces) : await findAreas(plan);
    if ("refusal" in found) return { ...refuse(found.refusal), ...(found.suggestions ? { suggestions: found.suggestions } : {}) };
    warnings.push(...found.warnings);
    return { ...base, unsupported: null, sql: found.sql, answer: found.answer, budget: found.budget, summary: null, lowSample: false, truncated: false, timingMs: Date.now() - started };
  }

  if (plan.busiest) {
    const found = await findBusiest(plan);
    if ("refusal" in found) return refuse(found.refusal);
    return { ...base, unsupported: null, sql: found.sql, answer: found.answer, busiest: found.busiest, summary: null, lowSample: false, truncated: false, timingMs: Date.now() - started };
  }

  // The yearly figures are extra to a normal answer, so a problem reading them never blocks one.
  const loadYearly = () => loadHistory(plan, resolvedPlaces).catch((err: unknown) => {
    console.error("price history failed:", err);
    return null;
  });
  // A price check first has to choose which homes to compare.
  let yearly = plan.asking || plan.size ? null : await loadYearly();
  const noBedroomsIn = (place: ResolvedPlace) => `The records don't give the number of bedrooms for sales in ${place.label}.`;
  // No yield is offered, because it needs sales and rents with the same bedrooms.
  const refuseBedrooms = (reason: string): AskResult => ({
    ...refuse(`${reason} ${plan.asking ? "Give the size in sq ft instead" : "Leave out the bedrooms to see them"}.`),
    suggestions: relatedQuestions(`villas in ${resolvedPlaces[0]!.label}`).slice(0, 2), suggestionsRelated: true,
  });
  if (plan.groupBy === "year") {
    if (!yearly) return refuse("Yearly prices aren't available right now. Ask about the last 12 months instead.");
    if (resolvedPlaces.length === 1 && yearly.history.lines.every((line) => line.points.every((point) => point.value === null))) {
      const [place] = await withoutBedrooms([], { ...plan, dateFrom: DATA_INFO.from, dateTo: DATA_INFO.to }, resolvedPlaces);
      if (place) return refuseBedrooms(noBedroomsIn(place));
    }
    if (monthWords) warnings.push(`Monthly figures start in ${monthLabel(DATA_INFO.from)}, so this shows yearly figures.`);
    return {
      ...base,
      unsupported: null,
      sql: yearly.sql,
      answer: writeHistoryAnswer(plan, yearly.history, placeLabels),
      history: yearly.history,
      summary: null,
      lowSample: false,
      truncated: false,
      timingMs: Date.now() - started,
    };
  }
  if (FREE_PLAN_LIMITS && resolvedPlaces.length === 0) return refuse(NEEDS_A_PLACE);

  const { rows: matching, sql } = await loadSales(plan);
  if (FREE_PLAN_LIMITS && matching.length > FREE_PLAN_MAX_SALES) return refuse(TOO_MANY_SALES);
  // Everything below uses `rows`. The unusual sales are only listed.
  let rows = matching.filter((sale) => !isUnusual(sale.transaction_id));
  const unusual = matching.filter((sale) => isUnusual(sale.transaction_id));
  const noBedrooms = (await withoutBedrooms(rows, plan, resolvedPlaces)).map(noBedroomsIn);
  if (noBedrooms.length > 0 && noBedrooms.length === resolvedPlaces.length) return refuseBedrooms(noBedrooms[0]!);
  warnings.push(...noBedrooms);
  // The first sales for the table, from the rows already loaded.
  const listed = (sales: SaleRecord[]): Promise<AnswerSale[]> => Promise.all(sales
    .slice(0, ROW_LIMIT)
    .map(async ({ building_keys: _found, ...sale }) => {
      if (isBlankPlaceName(sale.project_name)) return sale;
      const page = await buildingPageFor(buildingKey(sale.project_name, sale.area_name_en));
      return { ...sale, project_name: tidyName(sale.project_name), ...(page ? { page: page.slug } : {}) };
    }));
  const checked = plan.asking ? checkPrice(rows, plan, placeLabels) : null;
  if (plan.asking && !checked) {
    const [place] = resolvedPlaces;
    const area = place?.kind === "building" ? /\(([^()]+)\)$/.exec(place.label)?.[1] : undefined;
    return { ...refuse(tooFewToCheck(placeLabels[0]!, Boolean(area))), ...(area ? { suggestions: [askInstead(plan, area)] } : {}) };
  }
  if (checked) {
    ({ rows, plan } = checked);
    if (resolvedPlaces.length === 1 && resolvedPlaces[0]!.kind !== "building") checked.check.buildings = buildingsToCheck(rows);
    warnings.push(...checked.warnings);
    yearly = await loadYearly();
  }
  // With a price limit, the figures cover every matching sale but the table lists only those within it.
  // With a size to check, the sales closest to it come first.
  const shown = limits ? rows.filter((sale) => isWithin(sale.price_aed, limits)) : rows;
  const records = await listed(checked?.check.sizeSqft ? closestInSize(shown, checked.check.sizeSqft) : [...shown].sort(newestFirst));

  const summary = summarize(rows);
  const labels = resolvedPlaces.map((place) => placeLabel(place, rows));
  const areas = resolvedPlaces.length > 1 ? byPlace(rows, resolvedPlaces) : [];
  const compared = comparedSplit(rows, plan, resolvedPlaces);
  const { series, keys, counts } = monthlySeries(compared?.ready ? rows.filter((sale) => sale.registration === "ready") : rows, plan, monthsInRange(plan.dateFrom, plan.dateTo), resolvedPlaces);
  const change: Record<string, number | null> = {};
  if (plan.groupBy === "month") {
    const enoughSales = keys.every((key) => counts.every((month) => (month[key] ?? 0) >= 10));
    if (!enoughSales) warnings.push("Not enough sales in some months to calculate a reliable month-on-month change.");
    for (const key of keys) change[key] = enoughSales ? trendChange(series, key) : null;
  }

  const budget = limits ? budgetInPlaces(plan, resolvedPlaces, labels, resolvedPlaces.map((place) => (resolvedPlaces.length === 1 ? rows : rows.filter((sale) => saleMatchesPlace(sale, place))))) : null;
  const answer = checked?.answer ?? writeAnswer(plan, summary, areas, change, labels, compared);
  if (budget) Object.assign(answer, { headline: budget.answer.headline, details: [...budget.answer.details, answer.headline, ...answer.details] });
  const split = buildRegistrationSplit(rows, plan);
  // Across different homes, the median would move because the mix does.
  const oneHome = plan.propertyType !== "any" && (plan.rooms !== "any" || Boolean(plan.compareRooms));
  if (oneHome && (plan.metric !== "count" || checked)) {
    const perSqft = checked ? checked.check.basis === "psf" : plan.metric === "median_price_per_sqft";
    const ready = plan.registration === "ready" || split !== null || Boolean(compared?.ready);
    const sides = resolvedPlaces.length > 1
      ? resolvedPlaces.map((place, i) => ({ sales: rows.filter((sale) => saleMatchesPlace(sale, place) && (!compared?.ready || sale.registration === "ready")), side: labels[i], building: place.kind === "building" }))
      : [{ sales: split ? rows.filter((sale) => sale.registration === "ready") : rows, side: undefined, building: resolvedPlaces[0]?.kind === "building" }];
    answer.details.push(...sides.flatMap(({ sales, ...side }) => initialSalesNote(sales, { ready, perSqft, ...side }) ?? []));
  }
  if (unusual.length > 0 && !checked) answer.details.push(unusualNote(unusual.length));
  // Rents are extra to a sales answer, so a problem reading them never blocks one.
  const rent = plan.size ? null : await rentsForSales(plan, resolvedPlaces).catch((err: unknown) => {
    console.error("rents failed:", err);
    return null;
  });
  if (!rent && rentWords.asked && !plan.size) warnings.push("I couldn't find enough rent contracts for this, so it only covers sales.");

  return {
    ...base,
    plan,
    // The homes that were compared, which the question may not have named.
    ...(checked ? { priceCheck: checked.check, filters: filterChoices(plan) } : {}),
    ...(budget ? { budget: budget.budget } : {}),
    history: yearly?.history ?? null,
    rent,
    placeLabels: labels,
    interpretation: describePlan(plan, labels),
    registrationSplit: split,
    comparedSplit: compared,
    unsupported: null,
    sql,
    answer,
    summary,
    lowSample: summary.count > 0 && summary.count < LOW_SAMPLE_THRESHOLD,
    areas,
    series,
    seriesKeys: keys,
    seriesCounts: counts,
    records,
    ...(unusual.length > 0 && !checked ? { unusual: { count: unusual.length, records: await listed([...unusual].sort(newestFirst)) } } : {}),
    truncated: (budget ? budget.budget.rows.reduce((sum, row) => sum + row.within, 0) : rows.length) > ROW_LIMIT,
    timingMs: Date.now() - started,
  };
}
