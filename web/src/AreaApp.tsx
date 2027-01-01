// The area and building pages, their lists and the map. On the live site the figures are already
// in the page (data/cfPages.tsx). Locally they come from the API.

import { useEffect, useState } from "react";
import type { AreaSpot } from "../../server/areaSpot";
import type { AreaMap } from "../../server/areaMap";
import type { AreaListRow, AreaPage } from "../../server/areaPages";
import type { BuildingPage } from "../../server/buildingPages";
import type { AreaComparison } from "../../server/compareAreas";
import type { HomeStanding } from "../../server/areaStanding";
import type { FindPlace } from "../../server/findArea";
import type { MarketFigures } from "../../server/market";
import type { MortgageFigures } from "../../server/mortgages";
import type { Report, ReportRow } from "../../server/reports";
import type { CommercialKind, KindSlug } from "../../server/commercial";
import type { CommercialSummary } from "../../server/commercialData";
import type { CommercialArea, CommercialOverview } from "../../server/commercialPages";
import type { AreaName, SalesPlace } from "../../server/saleRows";
import type { ChangeRanking } from "../../server/changeRanking";
import type { Completions, OnTheWayFigures } from "../../server/homesOnTheWay";
import type { OffPlanHistory } from "../../server/offPlanHistory";
import type { RentBuyPlace } from "../../server/rentOrBuy";
import { t } from "./language";
import { salesPath } from "./sales";
import { readJson, type PageMeta } from "./api";
import { metaFor } from "./areaMeta";
import { aboutDataPath, areaPath, buildingPath, commercialPath, compareBuildingsPath, comparePath, findPath, marketPath, priceChangesPath, privacyPath, rentBuyPath, reportsPath, savedPath, termsPath, type AreaRoute } from "./areaRoute";
import { AboutDataView } from "./components/AboutDataView";
import { AreaMapView } from "./components/AreaMapView";
import { CompareView } from "./components/CompareView";
import { FindView } from "./components/FindView";
import { MarketView } from "./components/MarketView";
import { PriceChangesView } from "./components/PriceChangesView";
import { NotFoundView } from "./components/NotFoundView";
import { PrivacyView, TermsView } from "./components/LegalViews";
import { MarketReportListView, MarketReportView } from "./components/MarketReportView";
import { SavedView } from "./components/SavedView";
import { CommercialAreaView, CommercialKindView, CommercialView } from "./components/CommercialViews";
import { CommercialSalesView } from "./components/CommercialSalesView";
import { SalesView } from "./components/SalesView";
import { RentBuyView } from "./components/RentBuyView";
import { BuildingView } from "./components/BuildingView";
import { AreaListView, type PlaceRow } from "./components/AreaListView";
import { AreaShell, AreaView, Crumbs } from "./components/AreaView";
import type { AreaHomesFigures } from "../../server/homeCounts";
import { ErrorState } from "./components/States";

export type AreaData = { meta: PageMeta } & ({ page: AreaPage; spot: AreaSpot | null; mortgages: MortgageFigures | null; homes: AreaHomesFigures | null; /** The pages of offices and shops in the same place. */ commercial: KindSlug[]; /** The buildings with a page here that the list of projects leaves out. */ moreBuildings: { slug: string; name: string }[]; onTheWay: OnTheWayFigures | null; /** The usual time from first sale to handover, in years. */ wait: number | null; /** The home the rent-or-buy calculator opens with, if it has this place. */ rentBuy: string | null; standing: HomeStanding[] } | { aboutData: { /** Counted sales in the same months as the homes. */ offices: number; shops: number } } | { legal: "privacy" | "terms" } | { rows: AreaListRow[] } | { map: AreaMap } | { building: BuildingPage; rentBuy: string | null; /** The area and building on the sales page, if it lists exactly the same sales. */ sales: [area: string, building: string] | null; standing: HomeStanding[]; /** The buildings to compare with, for each kind of home. */ closest: Record<string, string[]> } | { buildings: PlaceRow[] } | { calculator: RentBuyPlace[] } | { compare: AreaComparison } | { find: FindPlace[]; offPlanHistory: OffPlanHistory | null } | { market: MarketFigures | null; completions: Completions | null; /** The newest report. */ newestReport: { month: string; slug: string } | null } | { priceChanges: ChangeRanking } | { reports: ReportRow[] } | { report: Report } | { salesPlaces: SalesPlace[]; elsewhere: AreaName[] } | { commercialHome: { period: { from: string; to: string }; summaries: CommercialSummary[] } } | { commercialKind: CommercialOverview } | { commercialArea: CommercialArea } | { commercialSales: Record<CommercialKind, SalesPlace[]>; elsewhere: AreaName[] } | { saved: true } | { notFound: true });

/** The figures written into the page, if there are any. */
export function embeddedAreaData(): AreaData | null {
  const text = document.getElementById("area-data")?.textContent;
  return text ? JSON.parse(text) as AreaData : null;
}

export function AreaContent({ data }: { data: AreaData }) {
  if ("notFound" in data) return <NotFoundView meta={data.meta} />;
  if ("map" in data) return <AreaMapView map={data.map} meta={data.meta} />;
  if ("building" in data) return <BuildingView page={data.building} rentBuy={data.rentBuy} sales={data.sales} standing={data.standing} closest={data.closest} meta={data.meta} />;
  if ("buildings" in data) return <AreaListView kind="buildings" rows={data.buildings} meta={data.meta} />;
  if ("calculator" in data) return <RentBuyView places={data.calculator} meta={data.meta} />;
  if ("compare" in data) return <CompareView compare={data.compare} meta={data.meta} />;
  if ("find" in data) return <FindView places={data.find} history={data.offPlanHistory} meta={data.meta} />;
  if ("market" in data) return <MarketView market={data.market} completions={data.completions} report={data.newestReport} meta={data.meta} />;
  if ("priceChanges" in data) return <PriceChangesView ranking={data.priceChanges} meta={data.meta} />;
  if ("report" in data) return <MarketReportView report={data.report} meta={data.meta} />;
  if ("reports" in data) return <MarketReportListView reports={data.reports} meta={data.meta} />;
  if ("aboutData" in data) return <AboutDataView commercial={data.aboutData} meta={data.meta} />;
  if ("legal" in data) return data.legal === "privacy" ? <PrivacyView meta={data.meta} /> : <TermsView meta={data.meta} />;
  if ("saved" in data) return <SavedView meta={data.meta} />;
  if ("salesPlaces" in data) return <SalesView places={data.salesPlaces} elsewhere={data.elsewhere} meta={data.meta} />;
  if ("commercialSales" in data) return <CommercialSalesView places={data.commercialSales} elsewhere={data.elsewhere} meta={data.meta} />;
  if ("commercialArea" in data) return <CommercialAreaView page={data.commercialArea} meta={data.meta} />;
  if ("commercialKind" in data) return <CommercialKindView overview={data.commercialKind} meta={data.meta} />;
  if ("commercialHome" in data) return <CommercialView period={data.commercialHome.period} summaries={data.commercialHome.summaries} meta={data.meta} />;
  return "page" in data ? <AreaView page={data.page} spot={data.spot} mortgages={data.mortgages} homes={data.homes} onTheWay={data.onTheWay} wait={data.wait} rentBuy={data.rentBuy} commercial={data.commercial} moreBuildings={data.moreBuildings} standing={data.standing} meta={data.meta} /> : <AreaListView rows={data.rows} meta={data.meta} />;
}

export default function AreaApp({ route, initial }: { route: AreaRoute; initial: AreaData | null }) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initial) return;
    fetch(`/api/${route.section}${route.slug ? `/${route.slug}` : ""}?lang=${route.language}`).then((response) => readJson<AreaData>(response)).then(setData).catch((reason: Error) => setError(reason.message));
  }, [initial, route]);

  useEffect(() => {
    if (data) document.title = metaFor(data).title;
  }, [data]);

  if (data) return <AreaContent data={data} />;
  return <AreaShell path={(to) => route.section === "rent-or-buy" ? rentBuyPath(to) : route.section === "compare" ? (route.slug ? compareBuildingsPath : comparePath)(to) : route.section === "find" ? findPath(to) : route.section === "market" ? (route.slug ? priceChangesPath : marketPath)(to) : route.section === "sales" ? salesPath(to) : route.section === "about-data" ? aboutDataPath(to) : route.section === "privacy" ? privacyPath(to) : route.section === "terms" ? termsPath(to) : route.section === "saved" ? savedPath(to) : (route.section === "buildings" ? buildingPath : route.section === "reports" ? reportsPath : route.section === "commercial" ? commercialPath : areaPath)(route.slug, to)} meta={null}><Crumbs section={route.section === "compare" && route.slug ? "compare-buildings" : route.section} name={route.section === "market" && route.slug ? t("Price changes") : undefined} />{error ? <ErrorState message={error} /> : <div className="card h-96 animate-pulse bg-line/[0.03]" />}</AreaShell>;
}
