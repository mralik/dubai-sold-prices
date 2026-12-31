// The words and figures on an area's or a building's preview picture, taken from its page.

import type { AreaPage } from "../../server/areaPages";
import type { BuildingPage } from "../../server/buildingPages";
import { aed, dirhams, monthMedium, salesCount } from "./format";
import { t } from "./language";

export interface PlaceCardText {
  name: string;
  /** The long form of a short name, or the building's area. */
  under: string | null;
  home: string;
  figures: { label: string; value: string }[];
  /** "2,332 sales" and "Dec 2025 – Nov 2026" */
  sales: string;
  period: string;
  /** The same in words, for people who can't see the picture. */
  alt: string;
}

/** Null when the page has no home with enough sales. */
export function placeCard(page: AreaPage | BuildingPage): PlaceCardText | null {
  const { mainYield } = page;
  const main = page.main ?? ("villas" in page ? page.villas : null);
  if (!main) return null;
  const rent = page.rent?.rows.find((row) => row.type === main.type && row.rooms === main.rooms)?.new.rent ?? null;
  // The yield is worked out from ready homes, so the price next to it has to be theirs.
  const ready = main.ready.median !== null && (mainYield !== null || main.offPlan.median === null || main.ready.count >= main.offPlan.count);
  const price = ready ? { label: t("Median ready price"), value: main.ready.median }
    : main.offPlan.median !== null ? { label: t("Median off-plan price"), value: main.offPlan.median } : { label: t("Median price"), value: main.all.median };
  const psf = (ready ? main.ready : main.offPlan.median !== null ? main.offPlan : main.all).psf;
  const figures = [
    { label: price.label, value: aed(price.value) },
    mainYield !== null && rent !== null ? { label: t("New rent a year"), value: aed(rent) } : { label: t("Median per sq ft"), value: dirhams(psf) },
    ...(mainYield !== null ? [{ label: t("Gross yield"), value: `${mainYield.toFixed(1)}%` }] : []),
  ];
  const under = "areaName" in page ? page.areaName : page.fullName;
  return {
    name: page.name, under, home: main.home, figures,
    sales: salesCount(page.sales), period: `${monthMedium(page.period.from)} – ${monthMedium(page.period.to)}`,
    alt: `${[page.name, under].filter(Boolean).join(t(", "))}. ${main.home}: ${figures.map(({ label, value }) => `${label} ${value}`).join(t(", "))}.`,
  };
}
