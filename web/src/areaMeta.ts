// Titles and descriptions of the area pages, for browser tabs, search results and link previews.

import type { AreaData } from "./AreaApp";
import type { BuildingPage } from "../../server/buildingPages";
import type { AreaPage } from "../../server/areaPages";
import type { CommercialArea, CommercialOverview } from "../../server/commercialPages";
import { monthLong, salesCount } from "./format";
import type { Report } from "../../server/reports";
import { t } from "./language";
import { headline } from "./marketReport";

export const areaTitle = (page: Pick<AreaPage, "name" | "fullName">): string => (page.fullName ? `${page.name} (${page.fullName})` : page.name);

/** A page without bedroom counts has villas of all sizes, and no yields. */
export const areaPageMeta = (page: AreaPage): { title: string; description: string } => (page.main === null && page.villas ? {
  title: `${t("Villa prices and rents in {place}", { place: areaTitle(page) })} · ${t("Sold in Dubai")}`,
  description: t("What villas in {place} sold for from {from} to {to}, from {sales}. The usual price range, yearly prices and rents, from official records.", {
    place: areaTitle(page), from: monthLong(page.period.from), to: monthLong(page.period.to), sales: salesCount(page.sales),
  }),
} : {
  title: `${t("{place} property prices, rents and yields", { place: areaTitle(page) })} · ${t("Sold in Dubai")}`,
  description: t("What homes in {place} sold for from {from} to {to}, from {sales}. Prices by bedroom, yearly trends, rents and gross yields from official records.", {
    place: areaTitle(page), from: monthLong(page.period.from), to: monthLong(page.period.to), sales: salesCount(page.sales),
  }),
});

export const areaListMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai property prices by area")} · ${t("Sold in Dubai")}`,
  description: t("Compare Dubai areas by past home sales, median price and gross rental yield, from official records."),
});

export const areaMapMeta = (): { title: string; description: string } => ({
  title: `${t("Map of Dubai property prices, rents and yields")} · ${t("Sold in Dubai")}`,
  description: t("Compare Dubai areas on a map by price per sq ft, rent, gross rental yield and yearly price change for the same kind of home, from official records."),
});

export const buildingPageMeta = (page: BuildingPage): { title: string; description: string } => ({
  title: `${t("{place} sold prices, {area}", { place: page.name, area: page.areaName })} · ${t("Sold in Dubai")}`,
  description: t("What homes in {place} sold for from {from} to {to}, from {sales}. Prices by bedroom, latest sales and how they compare with {area}, from official records.", {
    place: page.name, area: page.areaName, from: monthLong(page.period.from), to: monthLong(page.period.to), sales: salesCount(page.sales),
  }),
});

export const buildingListMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai sold prices by building")} · ${t("Sold in Dubai")}`,
  description: t("Find a Dubai building or project and see what its homes sold for, from official records."),
});

export const rentBuyMeta = (): { title: string; description: string } => ({
  title: `${t("Rent or buy in Dubai? Calculator")} · ${t("Sold in Dubai")}`,
  description: t("Compare the cost of renting and buying a similar home in Dubai, starting from real sale prices and rents by area and building."),
});

export const compareMeta = (): { title: string; description: string } => ({
  title: `${t("Compare Dubai areas: prices, rents and yields")} · ${t("Sold in Dubai")}`,
  description: t("Compare 2 to 4 Dubai areas side by side: sold prices, rents, gross yields and price history for the same kind of home, from official records."),
});

export const compareBuildingsMeta = (): { title: string; description: string } => ({
  title: `${t("Compare Dubai buildings: prices, rents and yields")} · ${t("Sold in Dubai")}`,
  description: t("Compare 2 to 4 Dubai buildings or projects side by side: sold prices, rents, gross yields and price history for the same kind of home, from official records."),
});

export const findMeta = (): { title: string; description: string } => ({
  title: `${t("Find a Dubai area for your budget")} · ${t("Sold in Dubai")}`,
  description: t("See which Dubai areas fit your budget to buy, rent out or rent a home, or to buy an office or a shop, from official records of past deals."),
});

export const marketMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai property market: sales, off-plan and mortgages")} · ${t("Sold in Dubai")}`,
  description: t("Dubai home sales by month and by year, with the share sold off-plan and the share of ready homes bought with a mortgage, from official records."),
});

export const priceChangesMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai property price changes by area")} · ${t("Sold in Dubai")}`,
  description: t("How sold prices per sq ft changed over 6 and 12 months in each Dubai area, for ready and off-plan homes, comparing each project only with itself."),
});

export const reportMeta = (report: Report): { title: string; description: string } => ({
  title: `${t("Dubai property market report, {month}", { month: monthLong(report.month) })} · ${t("Sold in Dubai")}`,
  description: headline(report.market),
});

export const reportListMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai property market reports")} · ${t("Sold in Dubai")}`,
  description: t("One short report a month: how many homes sold, where, and how that compares with the month and the year before."),
});

export const salesMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai home sales records: every sale, with filters")} · ${t("Sold in Dubai")}`,
  description: t("Browse registered Dubai home sales one by one. Filter by area, building, bedrooms, price, size and date, from official records."),
});

export const commercialMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai office and shop prices")} · ${t("Sold in Dubai")}`,
  description: t("What offices and shops in Dubai really sold for: median price per sq ft by area, ready and off-plan apart, from official records."),
});

export const commercialKindMeta = ({ kind, sales, period }: Pick<CommercialOverview, "kind" | "sales" | "period">): { title: string; description: string } => {
  const values = { sales: salesCount(sales), from: monthLong(period.from), to: monthLong(period.to) };
  return {
    title: `${kind === "office" ? t("Dubai office prices per sq ft, by area") : t("Dubai shop prices per sq ft, by area")} · ${t("Sold in Dubai")}`,
    description: kind === "office" ? t("What Dubai offices sold for from {from} to {to}, from {sales}. Median price per sq ft by area, size and year, from official records.", values)
      : t("What Dubai shops sold for from {from} to {to}, from {sales}. Median price per sq ft by area, size and year, from official records.", values),
  };
};

export const commercialAreaMeta = (page: Pick<CommercialArea, "kind" | "name" | "fullName" | "sales" | "period">): { title: string; description: string } => {
  const values = { place: areaTitle(page), sales: salesCount(page.sales), from: monthLong(page.period.from), to: monthLong(page.period.to) };
  return {
    title: `${page.kind === "office" ? t("{place} office prices and sales", values) : t("{place} shop prices and sales", values)} · ${t("Sold in Dubai")}`,
    description: page.kind === "office" ? t("What offices in {place} sold for from {from} to {to}, from {sales}. Prices per sq ft, by size, year and building, from official records.", values)
      : t("What shops in {place} sold for from {from} to {to}, from {sales}. Prices per sq ft, by size, year and building, from official records.", values),
  };
};

export const commercialSalesMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai office and shop sales records")} · ${t("Sold in Dubai")}`,
  description: t("Browse registered Dubai office and shop sales one by one. Filter by area, building, price, size and date, from official records."),
});

export const aboutDataMeta = (): { title: string; description: string } => ({
  title: `${t("Dubai property data sources and methodology")} · ${t("Sold in Dubai")}`,
  description: t("Learn how Sold in Dubai turns Dubai Land Department records into property prices, rental yields, mortgage estimates and market trends."),
});

export const savedMeta = (): { title: string; description: string } => ({
  title: `${t("Your saved places")} · ${t("Sold in Dubai")}`,
  description: t("The areas and buildings you saved, with their latest figures."),
});

export const legalMeta = (kind: "privacy" | "terms"): { title: string; description: string } => ({
  title: `${kind === "privacy" ? t("Privacy policy") : t("Terms of use")} · ${t("Sold in Dubai")}`,
  description: kind === "privacy" ? t("What this site knows about you, why, and for how long.") : t("The rules for using this site, in plain words. By using it, you agree to them."),
});

/** The home page's, which index.html already has in English. */
export const homeMeta = (): { title: string; description: string; socialTitle: string } => ({
  title: `${t("Sold in Dubai")} | ${t("Dubai Property Prices, Sales & Rental Data")}`,
  description: t("Dubai property prices from real sales: what homes sold for, plus rents and gross rental yields, from Dubai Land Department data. Free in English and Arabic."),
  socialTitle: `${t("What did Dubai homes")} ${t("actually sell for?")}`,
});

export const notFoundMeta = (): { title: string; description: string } => ({
  title: `${t("Page not found")} · ${t("Sold in Dubai")}`,
  description: t("This page doesn't exist."),
});

export const metaFor = (data: AreaData): { title: string; description: string } => ("notFound" in data ? notFoundMeta() : "aboutData" in data ? aboutDataMeta() : "legal" in data ? legalMeta(data.legal) : "saved" in data ? savedMeta() : "page" in data ? areaPageMeta(data.page) : "map" in data ? areaMapMeta() : "building" in data ? buildingPageMeta(data.building) : "buildings" in data ? buildingListMeta() : "calculator" in data ? rentBuyMeta() : "compare" in data ? (data.compare.kind === "buildings" ? compareBuildingsMeta() : compareMeta()) : "find" in data ? findMeta() : "reports" in data ? reportListMeta() : "market" in data ? marketMeta() : "priceChanges" in data ? priceChangesMeta() : "report" in data ? reportMeta(data.report) : "salesPlaces" in data ? salesMeta() : "commercialHome" in data ? commercialMeta() : "commercialKind" in data ? commercialKindMeta(data.commercialKind) : "commercialArea" in data ? commercialAreaMeta(data.commercialArea) : "commercialSales" in data ? commercialSalesMeta() : areaListMeta());
