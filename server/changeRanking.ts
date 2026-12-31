// Price changes by area over 6 or 12 months, ready and off-plan apart (/market/price-changes).
// The calculation is in priceChange.ts. The page is web/src/components/PriceChangesView.tsx.

import { pageMeta } from "./areaData";
import { areaMap } from "./areaMap";
import { getAreaPages } from "./areaPages";
import { arabicPlace } from "./arabic/names";
import { tidyName } from "./buildings";
import { DATA_INFO } from "./dataMode";
import { addMonths } from "./plan";
import { loadStatusChanges, PERIODS, type Period, type Status, type StatusChange, type StatusChanges } from "./priceChange";

/** `double`: another place has exactly the same sales, so the ranking leaves this one out. Its projects are listed there. */
export type RankedChange = StatusChange & { double?: true };
export interface ChangePlace { slug: string; name: string; subtitle: string | null; /** By period, then by kind of home, such as "apartment:1". */ changes: Partial<Record<Period, Record<string, Partial<Record<Status, RankedChange>>>>> }
interface Months { from: string; to: string }

export interface ChangeRanking {
  homes: { key: string; label: string }[];
  places: ChangePlace[];
  periods: Record<Period, { now: Months; before: Months; /** Places with at least 10 such sales in the latest year, but too few alike ones for a change. */ few: Record<string, Record<Status, number>> }>;
}

/** Two places can hold exactly the same sales, such as Dubai Harbour and Emaar Beachfront inside it. Only the one that comes first in `order` is ranked. */
export function markDoubles(changes: StatusChanges, order: string[]): Record<string, Record<string, Partial<Record<Status, RankedChange>>>> {
  const seen = new Set<string>();
  const marked: ReturnType<typeof markDoubles> = {};
  for (const place of order) for (const [home, found] of Object.entries(changes[place] ?? {})) for (const status of ["ready", "off-plan"] as const) {
    const change = found[status];
    if (!change) continue;
    const key = [home, status, change.sales, change.before, change.change, ...change.rows.map((row) => row.name)].join("|");
    ((marked[place] ??= {})[home] ??= {})[status] = seen.has(key) ? { ...change, rows: [], double: true } : change;
    seen.add(key);
  }
  return marked;
}

export async function priceChangesData(language: "en" | "ar") {
  const [meta, pages, ...all] = await Promise.all([pageMeta(), getAreaPages(), ...PERIODS.map(loadStatusChanges)]);
  // Communities before official areas, whose names fewer people know, and the smaller of two communities first.
  const order = [...pages].sort((a, b) => Number(a.kind === "area") - Number(b.kind === "area") || a.sales - b.sales).map((page) => `${page.kind}:${page.place}`);
  const arabic = language === "ar";
  const { homes } = areaMap(pages, language);
  const inLanguage = (change: RankedChange): RankedChange => ({ ...change, rows: change.rows.map((row) => ({ ...row, name: arabic ? arabicPlace(tidyName(row.name)) : tidyName(row.name) })) });
  const marked = all.map((changes) => markDoubles(changes, order));
  const places = pages.flatMap((page): ChangePlace[] => {
    const key = `${page.kind}:${page.place}`;
    const changes = Object.fromEntries(PERIODS.flatMap((months, i) => {
      const found = marked[i]![key];
      return found ? [[months, Object.fromEntries(Object.entries(found).map(([home, change]) => [home, { ...(change.ready && { ready: inLanguage(change.ready) }), ...(change["off-plan"] && { "off-plan": inLanguage(change["off-plan"]) }) }]))]] : [];
    })) as ChangePlace["changes"];
    return Object.keys(changes).length ? [{ slug: page.slug, name: arabic ? page.arabicName : page.name, subtitle: arabic ? page.subtitle && arabicPlace(page.subtitle) : page.fullName ?? page.subtitle, changes }] : [];
  });
  const few = (changes: StatusChanges) => Object.fromEntries(homes.map(({ key }) => {
    const count = (status: Status) => pages.filter((page) => {
      const home = page.homes.find((item) => `${item.type}:${item.rooms}` === key);
      return home && (status === "ready" ? home.ready : home.offPlan).psf !== null && !changes[`${page.kind}:${page.place}`]?.[key]?.[status];
    }).length;
    return [key, { ready: count("ready"), "off-plan": count("off-plan") }];
  }));
  const { to } = DATA_INFO;
  const periods = Object.fromEntries(PERIODS.map((months, i) => [months, {
    now: { from: addMonths(to, 1 - months), to }, before: { from: addMonths(to, 1 - 2 * months), to: addMonths(to, -months) }, few: few(all[i]!),
  }])) as ChangeRanking["periods"];
  return { meta, priceChanges: { homes, places, periods } satisfies ChangeRanking };
}
