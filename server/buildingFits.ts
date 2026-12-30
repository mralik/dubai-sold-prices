// Answers "Which buildings in JVC have 1-beds under 1.2M?" with the buildings where past
// sales fit the budget. The figures are prepared in advance (buildingFitData.ts), so a
// question reads no database rows. It shows past sales, not homes for sale.

import { formatNumber, subject } from "./answer";
import { askedAs, homesName, MAX_ROWS, share, shareText, toSteps, when, type BudgetAnswer, type BudgetRow } from "./budget";
import { salesBetween, unpackFits, type FitBuilding, type PackedFits } from "./buildingFitRows";
import { limitWords } from "./limits";
import type { ResolvedPlace } from "./placeLabels";
import { priceLimits, type QueryPlan } from "./plan";
import { formatAsking } from "./priceCheck";
import { LOW_SAMPLE_THRESHOLD } from "./thresholds";

let source: (() => Promise<PackedFits>) | null = null;
/** Where the figures come from locally. The Worker has them in its bundle instead (worker/setup.ts). */
export function useFitSource(next: () => Promise<PackedFits>): void {
  source = next;
}

let built: Promise<FitBuilding[]> | null = null;
function loadFits(): Promise<FitBuilding[]> {
  const injected = (globalThis as { __BUILDING_FITS__?: PackedFits }).__BUILDING_FITS__;
  if (!injected && !source) throw new Error("No building figures are configured.");
  built ??= (injected ? Promise.resolve(injected) : source!()).then(unpackFits).catch((err: unknown) => {
    built = null;
    throw err;
  });
  return built;
}

/** Shown with an answer. It runs when the data is prepared. */
const SHOWN_SQL = "-- Counted once for each building, when the data is prepared\nSELECT building, data\nFROM building_sales";

/** The buildings with the most past sales within the budget, in the places asked about or in all of Dubai. */
export async function findBuildingsWithin(plan: QueryPlan, places: ResolvedPlace[]): Promise<BudgetAnswer> {
  const wanted = priceLimits(plan)!;
  const where = places.length ? ` in ${places.map((place) => place.label.replace(/ \([^()]+\)$/, "")).join(" or ")}` : "";
  if (plan.size) return { refusal: "I can't limit a list of buildings to a size. Leave the size out to see the list." };
  if (plan.rooms === "any") {
    return {
      refusal: "Add the bedrooms, so I can compare the same kind of home in each building.",
      suggestions: (plan.propertyType === "apartment" ? ["studio apartments", "1-bed apartments", "2-bed apartments"] : [`3-bed ${plan.propertyType}s`, `4-bed ${plan.propertyType}s`]).map((homes) => `Which buildings${where} have ${homes} ${askedAs(wanted)}?`),
    };
  }
  const { limits, warnings } = toSteps(wanted);
  const isRange = limits.from !== null;
  const wantedPlaces = new Set(places.map((place) => `${place.kind}:${place.name}`));
  const here = (await loadFits()).filter((item) => wantedPlaces.size === 0 || item.areas.some((area) => wantedPlaces.has(area.place)));
  const all = here.flatMap((item): (BudgetRow & { area: string })[] => {
    const home = item.homes.find(({ id }) => id === `${plan.propertyType}-${plan.rooms}`);
    const side = home?.[plan.registration === "ready" ? "ready" : "offPlan"];
    if (!home || !side) return [];
    const within = salesBetween(side.steps, limits.from, limits.to);
    return [{
      area: item.areas.find((place) => wantedPlaces.has(place.place))?.slug ?? "",
      name: item.name, subtitle: wantedPlaces.size === 1 ? null : item.areas[0]!.name, count: side.count, within, pct: share(within, side.count), median: side.median,
      yield: plan.registration === "ready" ? home.yield : null, question: `${homesName(plan)} in ${item.ask} ${askedAs(limits)}`,
    }];
  });
  const homes = subject(plan, "x").replace(/ in x$/, "");
  const area = places.length === 1 ? all[0]?.area : undefined;
  const text = limitWords(limits, formatAsking);
  if (all.length === 0) {
    const [other, side] = plan.registration === "ready" ? (["off-plan", "offPlan"] as const) : (["ready", "ready"] as const);
    const hasOther = here.some((item) => item.homes.some((home) => home.id === `${plan.propertyType}-${plan.rooms}` && home[side]));
    return { refusal: `No building${where} has enough past sales of ${homes} to compare.`, ...(hasOther ? { suggestions: [`Which buildings${where} have ${homesName({ ...plan, registration: other })} ${askedAs(limits)}?`] } : {}) };
  }
  // The same rule as the page that finds areas: the usual price fits the budget.
  const matching = all.filter((row) => (isRange ? row.within > 0 : row.median <= limits.to!)).sort((a, b) => b.within - a.within || b.pct - a.pct || a.name.localeCompare(b.name));
  const [first] = matching;
  const details: string[] = [];
  let headline: string;
  if (first) {
    headline = `${first.name} had the most ${homes} sold for ${text}: ${formatNumber(first.within)} of ${formatNumber(first.count)} sales (${shareText(first.within, first.count)}) ${when(plan)}.`;
    details.push(isRange ? `Buildings with sales in this price range: ${formatNumber(matching.length)}.` : `Buildings whose usual price for these homes is within the budget: ${formatNumber(matching.length)}.`);
  } else {
    headline = isRange ? `In no building${where} did ${homes} sell for ${text} ${when(plan)}.` : `No building${where} had a usual price of ${text} for ${homes} ${when(plan)}.`;
    if (!isRange) details.push("The list shows the buildings with the lowest usual prices.");
  }
  details.push(`Only buildings with their own page and at least ${LOW_SAMPLE_THRESHOLD} of these sales are counted.`, "These are past sales, not homes for sale now.");
  const listed = first ? matching.slice(0, MAX_ROWS) : isRange ? [] : all.sort((a, b) => a.median - b.median).slice(0, 5);
  const rows = listed.map(({ area: _, ...row }): BudgetRow => row);
  return { answer: { headline, details }, budget: { budget: limits.to, from: limits.from, of: "sale", scope: "city", unit: "building", ...(area ? { area } : {}), rows, matching: matching.length, check: null }, sql: SHOWN_SQL, warnings };
}
