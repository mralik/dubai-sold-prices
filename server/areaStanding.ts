// Where one area stands among the others, for the same kind of home: price per sq ft,
// new rent, yield and yearly price change. They're the figures on the areas' own pages.

import { arabicHomes } from "./arabic/homes";
import { byFamiliarity, recordsBehind } from "./areaMap";
import type { AreaHome, AreaPage } from "./areaPages";
import type { PriceChanges } from "./priceChange";

/** An area needs this many sales, or new contracts, of a home to be compared. */
export const MIN_COMPARED = 20;
/** Fewer other areas than this say little about where one stands. */
export const MIN_OTHERS = 10;

/** Ready and off-plan prices stay apart, because the mix differs from area to area. */
export const MEASURES = ["readyPsf", "offPlanPsf", "rent", "yield", "change"] as const;
export type Measure = (typeof MEASURES)[number];

export interface StandingEnd { slug: string; name: string; value: number }

export interface Standing {
  measure: Measure;
  value: number;
  /** Deals behind the value. A yield rests on ready sales and new contracts, so this is the smaller of the two. */
  count: number;
  deals: "sales" | "contracts";
  /** The others' values, lowest first. */
  others: number[];
  /** The others with the lowest and the highest value. */
  lowest: StandingEnd;
  highest: StandingEnd;
}

export interface HomeStanding { /** "apartment-1" */ id: string; home: string; standings: Standing[] }

export type Figure = Pick<Standing, "value" | "count" | "deals">;

function figureOf(page: AreaPage, home: Pick<AreaHome, "type" | "rooms">, measure: Measure, changes: PriceChanges): Figure | null {
  const own = page.homes.find((item) => item.type === home.type && item.rooms === home.rooms);
  if (!own) return null;
  if (measure === "readyPsf" || measure === "offPlanPsf") {
    const { psf, count } = measure === "readyPsf" ? own.ready : own.offPlan;
    return psf === null || count < MIN_COMPARED ? null : { value: psf, count, deals: "sales" };
  }
  if (measure === "change") {
    const found = changes[`${page.kind}:${page.place}`]?.[`${home.type}:${home.rooms}`];
    return found ? { value: found.change, count: found.sales, deals: "sales" } : null;
  }
  const row = page.rent?.rows.find((item) => item.type === home.type && item.rooms === home.rooms);
  if (!row || row.new.count < MIN_COMPARED) return null;
  if (measure === "rent") return row.new.rent === null ? null : { value: row.new.rent, count: row.new.count, deals: "contracts" };
  if (row.yield === null || row.sales.count < MIN_COMPARED) return null;
  return { value: row.yield, ...(row.sales.count <= row.new.count ? { count: row.sales.count, deals: "sales" } : { count: row.new.count, deals: "contracts" }) };
}

/** One figure beside the same figure elsewhere. Empty with too few others. */
export function standingFrom(measure: Measure, own: Figure, others: StandingEnd[], minOthers: number): Standing[] {
  if (others.length < minOthers) return [];
  const sorted = [...others].sort((a, b) => a.value - b.value || a.slug.localeCompare(b.slug));
  return [{ measure, ...own, others: sorted.map((item) => item.value), lowest: sorted[0]!, highest: sorted.at(-1)! }];
}

/** Places that share sales: one is inside the other. */
export const related = (page: AreaPage, other: AreaPage): boolean => page.inside.some((item) => item.slug === other.slug) || other.inside.some((item) => item.slug === page.slug);

/** One entry for each kind of home that can be compared, the most sold first. Places with exactly the same records, such as Dubai Harbour and Emaar Beachfront inside it, count once. */
export function areaStanding(page: AreaPage, pages: AreaPage[], changes: PriceChanges, language: "en" | "ar"): HomeStanding[] {
  const others = pages.filter((other) => other.slug !== page.slug && !related(page, other)).sort(byFamiliarity);
  return [...page.homes].sort((a, b) => b.all.count - a.all.count).flatMap((home): HomeStanding[] => {
    const key = `${home.type}:${home.rooms}`;
    const records = (place: AreaPage, measure: Measure) => recordsBehind(place, key, changes[`${place.kind}:${place.place}`]?.[key] ?? null)[measure];
    const standings = MEASURES.flatMap((measure): Standing[] => {
      const own = figureOf(page, home, measure, changes);
      if (!own) return [];
      const seen = new Set([records(page, measure)]);
      const found = others.flatMap((other): StandingEnd[] => {
        const figure = figureOf(other, home, measure, changes);
        if (!figure || seen.has(records(other, measure))) return [];
        seen.add(records(other, measure));
        return [{ slug: other.slug, name: language === "ar" ? other.arabicName : other.name, value: figure.value }];
      });
      return standingFrom(measure, own, found, MIN_OTHERS);
    });
    return standings.length ? [{ id: `${home.type}-${home.rooms}`, home: language === "ar" ? arabicHomes(home.home, false) ?? home.home : home.home, standings }] : [];
  });
}
