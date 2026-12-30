// Text on the share card, copied from the answer. No statistics are recalculated here.

import type { AskResult } from "./api";
import type { AreaSummary } from "../../server/aggregate";
import type { BusiestResult } from "../../server/busiest";
import type { BudgetResult } from "../../server/budget";
import type { History } from "../../server/history";
import type { RentHeadline } from "../../server/rents";
import { LINE_COLORS } from "./lineColors";
import { LOW_SAMPLE_THRESHOLD } from "../../server/thresholds";

export const APP_NAME = "Sold in Dubai";
export { DLD_SOURCE_LINE } from "./dataSource";
import { DLD_SOURCE_URL, RENT_SOURCE_URL, sourceTextLines } from "./dataSource";
import { yieldAtPrice } from "./priceCheck";
import { fitText, limitText, shareOf, sizeText, usualLabel, usualValue, withinLabel } from "./budget";
import { leadingSides } from "./compared";
import { aed, contractsCount, dirhams, monthMedium, num, perSqft, roomsLabel, salesCount, signedPercent } from "./format";
import { historyTitle, historyValue } from "./history";
import { isArabic, t } from "./language";

export interface CardColors {
  bg: string;
  bgDeep: string;
  ink: string;
  muted: string;
  soft: string;
  gold: string;
  gulf: string;
  line: string;
  skyTop: string;
  skyBottom: string;
  skyEdge: string;
  skyLight: string;
  skyGlow: string;
  noteBg: string;
  dial: string;
  lines: readonly string[];
}

export const CARD_COLORS: Record<"light" | "dark", CardColors> = {
  light: {
    bg: "#faf7f1",
    bgDeep: "#f3ecdf",
    ink: "#121827",
    muted: "#5b6479",
    soft: "#3b4459",
    gold: "#a98242",
    gulf: "#0e8c7f",
    line: "rgba(42, 34, 20, 0.12)",
    skyTop: "#e7d7b8",
    skyBottom: "#f6efe2",
    skyEdge: "#a98242",
    skyLight: "#a98242",
    skyGlow: "#c4a266",
    noteBg: "rgba(169, 130, 66, 0.12)",
    dial: "#d8ccb6",
    lines: LINE_COLORS.light,
  },
  dark: {
    bg: "#070b16",
    bgDeep: "#10182b",
    ink: "#eef1f7",
    muted: "#8e99b3",
    soft: "#b7c0d4",
    gold: "#cbb47b",
    gulf: "#3fd3bd",
    line: "rgba(255, 255, 255, 0.12)",
    skyTop: "#1a2540",
    skyBottom: "#0b1120",
    skyEdge: "#b89452",
    skyLight: "#cbb47b",
    skyGlow: "#b89452",
    noteBg: "rgba(203, 180, 123, 0.12)",
    dial: "#2f3d5e",
    lines: LINE_COLORS.dark,
  },
};

export interface CardRow {
  name: string;
  value: string;
  note: string;
  /** Length of the bar, 0 to 100. Null for no bar. */
  bar: number | null;
}

/** Figures a card shows in place of the median: one row as a big number, several as a list. */
export interface CardFigures {
  heading: string;
  /** The heading over the figures on the other side of a list. */
  side: string;
  rows: CardRow[];
  /** What a card about one place shows large, when it isn't the row's value. */
  single?: { value: string; note: string };
  /** Shown under a single figure. */
  stats: { label: string; value: string }[];
  foot: string;
  chart: { key: string; values: (number | null)[] }[];
}

/** The change in a yield, in percentage points. */
const signedPoints = (change: number) => t("{change} points", { change: signedPercent(change).replace("%", "") });
const bar = (value: number, all: number[]) => Math.max(1, Math.round((value / Math.max(...all)) * 100));
const between = (from: string, to: string) => `${from} – ${to}`;

function limitFigures(budget: BudgetResult): CardFigures {
  const [first] = budget.rows;
  return {
    heading: withinLabel(budget),
    side: usualLabel(budget),
    rows: budget.rows.map((row) => ({ name: row.name, value: usualValue(budget, row), note: `\u2066${shareOf(row)}\u2069 · ${fitText(row, budget.of)}`, bar: row.pct })),
    ...(first ? { single: { value: `\u2066${shareOf(first)}\u2069`, note: fitText(first, budget.of) } } : {}),
    stats: first ? [{ label: usualLabel(budget), value: usualValue(budget, first) }] : [],
    foot: budget.of === "rent" ? t("Past contracts in Dubai, not homes to rent now.") : t("Past sales in Dubai, not homes for sale now."),
    chart: [],
  };
}

function busiestFigures({ rows }: BusiestResult): CardFigures {
  return {
    heading: t("Number of sales"),
    side: "",
    rows: rows.map((row) => ({ name: row.name, value: num(row.count), note: t("{share} of Dubai", { share: `\u2066${row.share}\u2069` }), bar: bar(row.count, rows.map((item) => item.count)) })),
    stats: [], foot: "", chart: [],
  };
}

function yearlyFigures(history: History): CardFigures {
  const { measure, metric, partial } = history;
  const label = (year: string) => (partial?.year === year ? partial.label : year);
  const lines = history.lines.flatMap(({ label: name, points }) => {
    // Part of a year has fewer sales than a full one, so counts stop at the last full year.
    const known = points.filter((point) => point.value !== null && point.count > 0 && !(metric === "count" && point.year === partial?.year));
    return known.length > 0 ? [{ name, first: known[0]!, last: known.at(-1)!, values: points.map((point) => (known.includes(point) ? point.value : null)) }] : [];
  });
  const change = ({ first, last }: (typeof lines)[number]) => (first === last ? "" : measure === "yield" ? signedPoints(last.value! - first.value!) : signedPercent((last.value! / first.value! - 1) * 100, 0));
  const [only] = lines;
  return {
    heading: historyTitle(history),
    // Only when every line ends in the same year.
    side: lines.every((line) => line.last.year === lines[0]!.last.year) && lines[0] ? label(lines[0].last.year) : "",
    rows: lines.map((line) => ({ name: cardPlaceName(line.name), value: historyValue(history, line.last.value!), note: line.first === line.last ? label(line.last.year) : `${t("{value} in {year}", { value: historyValue(history, line.first.value!), year: label(line.first.year) })} · ${change(line)}`, bar: null })),
    stats: only && only.first !== only.last ? [
      { label: label(only.first.year), value: historyValue(history, only.first.value!) },
      { label: t("Change to {year}", { year: label(only.last.year) }), value: change(only) },
    ] : [],
    foot: measure === "yield" ? t("Before service charges, empty months, fees and tax. Not a forecast.") : "",
    chart: lines.filter((line) => line.first !== line.last).map((line) => ({ key: line.name, values: line.values })),
  };
}

function rentFigures(result: AskResult, sides: RentHeadline[]): CardFigures {
  const { rentals, metric } = result.plan;
  const isYield = rentals === "yield";
  const isPsf = metric === "median_price_per_sqft";
  const percent = (value: number) => `${value.toFixed(1)}%`;
  const show = (side: RentHeadline) => (isYield ? (side.to !== null && side.to !== side.value ? between(percent(side.value), percent(side.to)) : percent(side.value)) : metric === "count" ? num(side.value) : isPsf ? perSqft(side.value) : dirhams(side.value));
  const note = (side: RentHeadline) => (isYield && side.low !== null && side.price !== null ? t("{rent} a year, {price} to buy", { rent: dirhams(side.low), price: aed(side.price) }) : metric === "count" && !isYield ? "" : contractsCount(side.count));
  const [first] = sides;
  return {
    heading: isYield ? t("Gross rental yield") : metric === "count" ? t("Rent contracts") : isPsf ? t("Median yearly rent per sq ft") : t("Median yearly rent"),
    side: "",
    rows: sides.map((side) => ({ name: cardPlaceName(side.name), value: show(side), note: note(side), bar: bar(side.to ?? side.value, sides.map((item) => item.to ?? item.value)) })),
    stats: !first ? [] : isYield ? (first.low !== null && first.price !== null ? [{ label: t("Median rent a year"), value: dirhams(first.low) }, { label: t("Median ready price"), value: aed(first.price) }] : [])
      : metric === "count" ? [] : [...(first.low !== null && first.high !== null ? [{ label: t("Middle half"), value: between(dirhams(first.low), dirhams(first.high)) }] : []), { label: t("Contracts"), value: num(first.count) }],
    foot: isYield ? t("Before service charges, empty months, fees and tax. Not a forecast.") : t("One-year contracts for a single home."),
    chart: [],
  };
}

function sideFigures(result: AskResult): CardFigures {
  const { metric } = result.plan;
  const value = (side: AreaSummary) => (metric === "count" ? side.count : metric === "median_price_per_sqft" ? side.medianPricePerSqft : side.medianPrice);
  const sides = leadingSides(result);
  const all = sides.map((side) => value(side) ?? 0);
  const show = (side: AreaSummary) => (metric === "count" ? num(side.count) : metric === "median_price_per_sqft" ? perSqft(side.medianPricePerSqft) : aed(side.medianPrice));
  return {
    heading: metric === "count" ? t("Number of sales") : metric === "median_price_per_sqft" ? t("Median price per sq ft") : t("Median sale price"),
    side: "",
    rows: sides.map((side) => ({ name: cardPlaceName(side.area), value: show(side), note: metric === "count" ? t("Median price: {value}", { value: aed(side.medianPrice) }) : salesCount(side.count), bar: value(side) ? bar(value(side)!, all) : 0 })),
    stats: [], foot: "", chart: [],
  };
}

/** Null when the card shows a median, two places or a dial instead. */
export function cardFigures(result: AskResult): CardFigures | null {
  if (result.priceCheck || result.rentCheck) return null;
  if (result.budget) return limitFigures(result.budget);
  if (result.busiest) return busiestFigures(result.busiest);
  if (result.plan?.groupBy === "year" && result.history) return yearlyFigures(result.history);
  if (result.rent?.sides) return rentFigures(result, result.rent.sides);
  return result.areas?.length > 2 || (result.areas?.length === 2 && result.plan.metric === "count") ? sideFigures(result) : null;
}

export function canShareCard(result: AskResult): boolean {
  if (result.unsupported !== null) return false;
  const figures = cardFigures(result);
  return figures ? figures.rows.length > 0 : result.rentCheck !== undefined || (result.summary?.count ?? 0) > 0;
}

/** Any card for one answer about one or more places. A list of areas is called a list. */
export const isAreaList = (result: AskResult): boolean => result.budget?.scope === "city" || result.busiest !== undefined;

export function cardPlaceName(label: string): string {
  const match = /^(.*) \([^()]+\)$/.exec(label);
  return match?.[1] ?? label;
}

export function cardPlaces(result: AskResult): string[] {
  if (result.busiest) return [t("Areas with the most sales")];
  if (result.budget?.unit === "building") return [`${result.placeLabels.map(cardPlaceName).join(isArabic() ? "، " : ", ") || t("Dubai")} · ${limitText(result.budget)}`];
  if (isAreaList(result)) return [limitText(result.budget!)];
  const labels = result.areas.length > 1 ? result.areas.map((area) => area.area) : result.placeLabels;
  if (labels.length === 0) return [t("Dubai")];
  // The rows already name each of them.
  return labels.length > 2 || (labels.length === 2 && result.plan.compareRooms) ? [t("Side by side")] : labels.map(cardPlaceName);
}

export function cardFilters(result: AskResult): string {
  const { rooms, compareRooms, propertyType, registration, rentals, contracts, size } = result.plan;
  const bedrooms = compareRooms ? compareRooms.map(roomsLabel).join(" + ") : rooms === "any" ? t("Any bedrooms") : rooms === "studio" ? t("Studios")
    : rooms === "1" || rooms === "2" ? t(`${rooms}-bedroom`) : t("{rooms}-bedroom", { rooms });
  const type = propertyType === "any" ? t("All property types") : t(`${propertyType[0]!.toUpperCase()}${propertyType.slice(1)}s`);
  const status = rentals === "yield" ? t("New rents and ready sales")
    : contracts === "renewed" ? t("Renewed contracts") : result.rentCheck || (rentals === "rent" && result.plan.metric === "count" && !contracts) ? t("New and renewed contracts") : rentals === "rent" || result.budget?.of === "rent" ? t("New contracts")
      // A card has room for one set of figures. A budget counts both kinds.
      : result.comparedSplit?.ready && !result.budget ? t("Ready") : registration === "any" ? t("Off-plan and ready") : registration === "off-plan" ? t("Off-plan") : t("Ready");
  // A building's name alone doesn't say where it is once the card leaves the site.
  const within = result.plan.buildings?.length === 1 && result.placeLabels.length === 1 ? /\(([^()]+)\)$/.exec(result.placeLabels[0]!)?.[1] : undefined;
  return [...(within ? [within] : []), bedrooms, type, status, ...(size ? [sizeText(size)] : []), ...(result.budget && !isAreaList(result) ? [limitText(result.budget)] : [])].join(" · ");
}

export function cardPeriod(result: AskResult): string {
  const { dateFrom, dateTo, groupBy } = result.plan;
  const years = groupBy === "year" ? result.history?.lines[0]?.points.map((point) => point.year) : undefined;
  if (years?.length) return years.length === 1 ? years[0]! : between(years[0]!, years.at(-1)!);
  return dateFrom === dateTo ? monthMedium(dateFrom) : between(monthMedium(dateFrom), monthMedium(dateTo));
}

export function cardSourceLines(result: AskResult): string[] {
  const { rentals } = result.plan;
  // Unlike a report, a rent card shows no sale prices. A yield is worked out from both.
  const urls = rentals === "yield" ? [RENT_SOURCE_URL, DLD_SOURCE_URL] : rentals === "rent" || result.budget?.of === "rent" ? [RENT_SOURCE_URL] : yieldAtPrice(result) ? [DLD_SOURCE_URL, RENT_SOURCE_URL] : [DLD_SOURCE_URL];
  // An image can't hold a link, so the card prints a short form of the address.
  return sourceTextLines(result.dataAttribution, [urls.map((url) => url.replace("https://", "")).join(" · ")]);
}

export function comparisonCallout(result: AskResult): { pctLabel: string; sentence: string } | null {
  const arabic = result.answer?.details.map((line) => /(أعلى|أدنى) بنسبة (\d+)% من /.exec(line)).find(Boolean);
  if (arabic) return { pctLabel: `${arabic[1] === "أعلى" ? "+" : "−"}${arabic[2]}%`, sentence: arabic.input };
  const sentence = result.answer?.details.find((line) => /\d+% (higher|lower) than /.test(line));
  if (!sentence) return null;
  const match = /^(.+) is (\d+)% (higher|lower) than (.+) on this measure\.$/.exec(sentence);
  if (!match) return { pctLabel: "", sentence };
  return { pctLabel: `${match[3] === "higher" ? "+" : "−"}${match[2]}%`, sentence };
}

export function trendSeries(result: AskResult): { key: string; values: (number | null)[] }[] {
  if (result.series.length < 2) return [];
  return result.seriesKeys
    .map((key) => ({
      key,
      values: result.series.map((point) => (typeof point[key] === "number" ? point[key] : null)),
    }))
    .filter((series) => series.values.filter((value) => value !== null).length >= 2);
}

export function showLowSample(result: AskResult): boolean {
  if (result.lowSample) return true;
  return result.areas.some((area) => area.count > 0 && area.count < LOW_SAMPLE_THRESHOLD);
}
