// Words and addresses that the pages of offices and shops share.

import { KIND_SLUGS, kindOf, type CommercialKind } from "../../server/commercial";
import { commercialPath } from "./areaRoute";
import { t, type Language } from "./language";
import { choiceHash, readChoice, type SalesChoice } from "./sales";

export const kindName = (kind: CommercialKind): string => (kind === "office" ? t("Offices") : t("Shops"));
/** One of them, for a row in a list of sales. */
export const oneOf = (kind: CommercialKind): string => (kind === "office" ? t("Office") : t("Shop"));

export const pricesIn = (kind: CommercialKind, place: string): string => (kind === "office" ? t("Office prices in {place}", { place }) : t("Shop prices in {place}", { place }));

/** #kind=shops&area=jvc&status=ready. Offices open when no kind is given. */
export const readKind = (hash: string): CommercialKind => kindOf(new URLSearchParams(hash.replace(/^#/, "")).get("kind") ?? "") ?? "office";
/** There are no bedrooms or kinds of home here. */
export const readCommercialChoice = (hash: string): SalesChoice => ({ ...readChoice(hash), type: "any", beds: "any" });
export const commercialHash = (kind: CommercialKind, choice: Partial<SalesChoice>): string => {
  const rest = choiceHash(choice);
  return kind === "office" ? rest : `#kind=${KIND_SLUGS[kind]}${rest && `&${rest.slice(1)}`}`;
};
const SHOW_AREAS = "show=areas";
/** The same address, opened at the areas of the matching sales. The page takes this part out of the address. */
export const withAreas = (path: string): string => `${path}${path.includes("#") ? "&" : "#"}${SHOW_AREAS}`;
export const opensAtAreas = (hash: string): boolean => hash.replace(/^#/, "").split("&").includes(SHOW_AREAS);
export const commercialSalesPath = (language: Language, kind: CommercialKind = "office", choice: Partial<SalesChoice> = {}): string => `${commercialPath("sales", language)}${commercialHash(kind, choice)}`;
