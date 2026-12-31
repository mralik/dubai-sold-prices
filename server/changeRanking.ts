// Yearly price changes by area, ready and off-plan apart (/market/price-changes).
// The calculation is in priceChange.ts. The page is web/src/components/PriceChangesView.tsx.

import { pageMeta } from "./areaData";
import { areaMap } from "./areaMap";
import { getAreaPages } from "./areaPages";
import { arabicPlace } from "./arabic/names";
import { tidyName } from "./buildings";
import { DATA_INFO } from "./dataMode";
import { addMonths } from "./plan";
import { loadStatusChanges, type Status, type StatusChange, type StatusChanges } from "./priceChange";

export interface ChangePlace { slug: string; name: string; subtitle: string | null; /** By kind of home, such as "apartment:1". */ homes: StatusChanges[string] }

export interface ChangeRanking {
  homes: { key: string; label: string }[];
  places: ChangePlace[];
  /** Places with at least 10 such sales in the latest year, but too few alike ones for a change. */
  few: Record<string, Record<Status, number>>;
  /** The 12 months compared with those of the data. */
  before: { from: string; to: string };
}

/** Two places can hold exactly the same sales, such as Dubai Harbour and Emaar Beachfront inside it. They're listed once, under the one that comes first in `order`. */
export function withoutDoubles(changes: StatusChanges, order: string[]): StatusChanges {
  const seen = new Set<string>();
  const kept: StatusChanges = {};
  for (const place of order) for (const [home, found] of Object.entries(changes[place] ?? {})) for (const status of ["ready", "off-plan"] as const) {
    const change = found[status];
    const key = change && [home, status, change.sales, change.before, change.change, ...change.rows.map((row) => row.name)].join("|");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    ((kept[place] ??= {})[home] ??= {})[status] = change;
  }
  return kept;
}

export async function priceChangesData(language: "en" | "ar") {
  const [meta, pages, all] = await Promise.all([pageMeta(), getAreaPages(), loadStatusChanges()]);
  // Communities before official areas, whose names fewer people know, and the smaller of two communities first.
  const order = [...pages].sort((a, b) => Number(a.kind === "area") - Number(b.kind === "area") || a.sales - b.sales).map((page) => `${page.kind}:${page.place}`);
  const changes = withoutDoubles(all, order);
  const arabic = language === "ar";
  const { homes } = areaMap(pages, language);
  const inLanguage = (change: StatusChange): StatusChange => ({ ...change, rows: change.rows.map((row) => ({ ...row, name: arabic ? arabicPlace(tidyName(row.name)) : tidyName(row.name) })) });
  const places = pages.flatMap((page): ChangePlace[] => {
    const found = changes[`${page.kind}:${page.place}`];
    return found ? [{
      slug: page.slug, name: arabic ? page.arabicName : page.name, subtitle: arabic ? page.subtitle && arabicPlace(page.subtitle) : page.fullName ?? page.subtitle,
      homes: Object.fromEntries(Object.entries(found).map(([home, change]) => [home, { ...(change.ready && { ready: inLanguage(change.ready) }), ...(change["off-plan"] && { "off-plan": inLanguage(change["off-plan"]) }) }])),
    }] : [];
  });
  const few = Object.fromEntries(homes.map(({ key }) => {
    const count = (status: Status) => pages.filter((page) => {
      const home = page.homes.find((item) => `${item.type}:${item.rooms}` === key);
      return home && (status === "ready" ? home.ready : home.offPlan).psf !== null && !all[`${page.kind}:${page.place}`]?.[key]?.[status];
    }).length;
    return [key, { ready: count("ready"), "off-plan": count("off-plan") }];
  }));
  return { meta, priceChanges: { homes, places, few, before: { from: addMonths(DATA_INFO.from, -12), to: addMonths(DATA_INFO.to, -12) } } satisfies ChangeRanking };
}
