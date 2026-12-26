// Where one area stands among the others, for the same kind of home: price per sq ft,
// new rent, yield and yearly price change. They're the figures on the areas' own pages.

import { arabicHomes } from "./arabic/homes";
import type { AreaHome, AreaPage } from "./areaPages";
import type { PriceChanges } from "./priceChange";

/** An area needs this many sales, or new contracts, of a home to be compared. */
export const MIN_COMPARED = 20;
/** Fewer other areas than this say little about where one stands. */
export const MIN_OTHERS = 10;

export const MEASURES = ["psf", "rent", "yield", "change"] as const;
export type Measure = (typeof MEASURES)[number];

export interface StandingEnd { slug: string; name: string; value: number }

export interface Standing {
  measure: Measure;
  value: number;
  /** Deals behind the value. A yield rests on ready sales and new contracts, so this is the smaller of the two. */
  count: number;
  deals: "sales" | "contracts";
  /** The other areas' values, lowest first. */
  others: number[];
  /** The other areas with the lowest and the highest value. */
  lowest: StandingEnd;
  highest: StandingEnd;
}

export interface HomeStanding { /** "apartment-1" */ id: string; home: string; standings: Standing[] }

type Figure = Pick<Standing, "value" | "count" | "deals">;

function figureOf(page: AreaPage, home: Pick<AreaHome, "type" | "rooms">, measure: Measure, changes: PriceChanges): Figure | null {
  const own = page.homes.find((item) => item.type === home.type && item.rooms === home.rooms);
  if (!own) return null;
  if (measure === "psf") return own.all.count < MIN_COMPARED ? null : { value: own.psf, count: own.all.count, deals: "sales" };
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

/** Places that share sales: one is inside the other. */
export const related = (page: AreaPage, other: AreaPage): boolean => page.inside.some((item) => item.slug === other.slug) || other.inside.some((item) => item.slug === page.slug);

/** One entry for each kind of home that can be compared, the most sold first. */
export function areaStanding(page: AreaPage, pages: AreaPage[], changes: PriceChanges, language: "en" | "ar"): HomeStanding[] {
  const others = pages.filter((other) => other.slug !== page.slug && !related(page, other));
  const end = (other: AreaPage, value: number): StandingEnd => ({ slug: other.slug, name: language === "ar" ? other.arabicName : other.name, value });
  return [...page.homes].sort((a, b) => b.all.count - a.all.count).flatMap((home): HomeStanding[] => {
    const standings = MEASURES.flatMap((measure): Standing[] => {
      const own = figureOf(page, home, measure, changes);
      if (!own) return [];
      const found = others.flatMap((other) => { const figure = figureOf(other, home, measure, changes); return figure ? [{ other, value: figure.value }] : []; }).sort((a, b) => a.value - b.value || a.other.name.localeCompare(b.other.name));
      if (found.length < MIN_OTHERS) return [];
      const [first, last] = [found[0]!, found.at(-1)!];
      return [{ measure, ...own, others: found.map((item) => item.value), lowest: end(first.other, first.value), highest: end(last.other, last.value) }];
    });
    return standings.length ? [{ id: `${home.type}-${home.rooms}`, home: language === "ar" ? arabicHomes(home.home, false) ?? home.home : home.home, standings }] : [];
  });
}
