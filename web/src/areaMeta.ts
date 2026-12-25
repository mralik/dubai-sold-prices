// Titles and descriptions of the area pages, for browser tabs, search results and link previews.

import type { AreaPage } from "../../server/areaPages";
import { monthLong, salesCount } from "./format";
import { t } from "./language";

export const areaTitle = (page: Pick<AreaPage, "name" | "fullName">): string => (page.fullName ? `${page.name} (${page.fullName})` : page.name);

export const areaPageMeta = (page: AreaPage): { title: string; description: string } => ({
  title: `${t("{place} property prices, rents and yields", { place: areaTitle(page) })} · ${t("Dubai Sold Prices")}`,
  description: t("What homes in {place} sold for from {from} to {to}, from {sales}. Prices by bedroom, yearly trends, rents and gross yields from official records.", {
    place: areaTitle(page), from: monthLong(page.period.from), to: monthLong(page.period.to), sales: salesCount(page.sales),
  }),
});

export const areaListMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai property prices by area")} · ${t("Dubai Sold Prices")}`,
  description: t("Compare Dubai areas by past home sales, median price and gross rental yield, from official records."),
});
