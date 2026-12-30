import { ArrowLeftRight, Building2, ChevronRight, CornerDownRight, MapPin, ReceiptText, Scale, Tag } from "lucide-react";
import { useState } from "react";
import type { HomeStanding } from "../../../server/areaStanding";
import type { BuildingPage } from "../../../server/buildingPages";
import type { PageMeta } from "../api";
import { areaPath, askPath, buildingPath, compareBuildingsPath } from "../areaRoute";
import { aed, dateShort, dirhams, keepAmounts, num, roomsLabel, salesCount, typeLabel } from "../format";
import { getLanguage, t } from "../language";
import { priceStartPath } from "../shareLink";
import { AreaShell, chip, CopyLink, TITLE_BUTTONS, TITLE_ROW, Crumbs, Homes, RentBuyLink, SalesLink, salesSummary, Tiles, ToolLink, Trends } from "./AreaView";
import { ConstructionCard, FinishedLine } from "./ConstructionCard";
import { HomesCard } from "./HomesCard";
import { SaveButton } from "./SaveButton";
import { SectionNav } from "./SectionNav";
import { RentCard } from "./RentCard";
import { ServiceChargeCard } from "./ServiceChargeCard";
import { BuildingStandingCard } from "./StandingCard";

/** "Ready 1-bed apartments here sold for 8% more per sq ft than in the rest of Dubai Marina." */
function comparisonLine(page: BuildingPage): string | null {
  const found = page.comparison;
  if (!found) return null;
  const gap = Math.round((found.here / found.area - 1) * 100);
  const values = { home: found.home, area: page.areaName, percent: num(Math.abs(gap)) };
  const ready = found.registration === "ready";
  return gap === 0 ? (ready ? t("Ready {home} here sold for about the same per sq ft as in the rest of {area}.", values) : t("Off-plan {home} here sold for about the same per sq ft as in the rest of {area}.", values))
    : gap > 0 ? (ready ? t("Ready {home} here sold for {percent}% more per sq ft than in the rest of {area}.", values) : t("Off-plan {home} here sold for {percent}% more per sq ft than in the rest of {area}.", values))
      : (ready ? t("Ready {home} here sold for {percent}% less per sq ft than in the rest of {area}.", values) : t("Off-plan {home} here sold for {percent}% less per sq ft than in the rest of {area}.", values));
}

function Comparison({ page }: { page: BuildingPage }) {
  const found = page.comparison;
  if (!found) return null;
  const most = Math.max(found.here, found.area);
  const bars = [
    { key: "here", label: <bdi>{page.name}</bdi>, value: found.here, sales: found.hereSales, color: "bg-gulf-400" },
    { key: "area", label: t("Rest of {area}", { area: page.areaName }), value: found.area, sales: found.areaSales, color: "bg-ink-500" },
  ];
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="compare-heading">
      <h2 id="compare-heading" className="flex items-center gap-2 section-title"><Scale className="size-4 text-ink-500" aria-hidden />{t("Compared with the area")}</h2>
      <p className="mt-2 text-base text-ink-200">{comparisonLine(page)}</p>
      <ul className="mt-4 space-y-3">
        {bars.map((bar) => (
          <li key={bar.key} className="text-sm">
            <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate text-ink-300">{bar.label} <span className="text-xs text-ink-500">· {salesCount(bar.sales)}</span></span><span className="shrink-0 font-semibold whitespace-nowrap text-ink-100 tabular-nums">{dirhams(bar.value)}</span></div>
            <div className="mt-1.5 h-2 rounded-full bg-line/[0.06]" aria-hidden><div className={`h-2 rounded-full ${bar.color}`} style={{ width: `${(bar.value / most) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("Median price per sq ft. Age, view, floor and finish differ, so a gap doesn't mean a home is cheap or dear.")}</p>
    </section>
  );
}

function LatestSales({ page }: { page: BuildingPage }) {
  const columns = "md:grid-cols-[7rem_minmax(0,1fr)_6rem_7rem_7rem]";
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="latest-heading">
      <h2 id="latest-heading" className="flex items-center gap-2 section-title"><ReceiptText className="size-4 text-ink-500" aria-hidden />{t("Latest sales")}</h2>
      <div className={`mt-4 hidden gap-x-4 pb-2 text-xs text-ink-500 md:grid ${columns}`} aria-hidden><span>{t("Date")}</span><span>{t("Home")}</span><span className="text-end">{t("Size")}</span><span className="text-end">{t("Price")}</span><span className="text-end">{t("Per sq ft")}</span></div>
      <ul className="mt-3 divide-y divide-line/[0.06] border-t border-line/[0.06] md:mt-0">
        {page.latest.map((sale) => (
          <li key={sale.transaction_id} className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 py-2.5 text-sm tabular-nums ${columns}`}>
            <span className="order-3 text-xs text-ink-500 md:order-none md:text-sm md:text-ink-400">{dateShort(sale.instance_date)}</span>
            <span className="min-w-0 text-ink-200">{sale.rooms === "unknown" ? typeLabel(sale.property_type) : `${typeLabel(sale.property_type)} · ${roomsLabel(sale.rooms)}`}<span className="text-xs text-ink-500"> · {sale.registration === "ready" ? t("Ready") : t("Off-plan")}</span></span>
            <span className="hidden text-end whitespace-nowrap text-ink-400 md:block">{num(sale.size_sqft)} {t("sq ft")}</span>
            <span className="order-2 text-end font-semibold whitespace-nowrap text-ink-100 md:order-none">{aed(sale.price_aed)}</span>
            <span className="order-4 text-end text-xs whitespace-nowrap text-ink-500 md:order-none md:text-sm md:text-ink-400"><span className="md:hidden">{num(sale.size_sqft)} {t("sq ft")} · </span>{dirhams(sale.price_per_sqft)}<span className="md:hidden"> / {t("sq ft")}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The list starts short, so prices aren't pushed far down. Hidden towers stay in the page for search engines. */
const FIRST_PARTS = 8;

/** The towers of a project. Each opens its own sales. */
function Parts({ page }: { page: BuildingPage }) {
  const language = getLanguage();
  const [all, setAll] = useState(false);
  const long = page.parts.length > FIRST_PARTS + 2;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="parts-heading">
      <h2 id="parts-heading" className="flex items-center gap-2 section-title"><Building2 className="size-4 text-ink-500" aria-hidden />{t("Buildings in this project")}</h2>
      <ul className="mt-3 grid text-sm sm:grid-cols-2 sm:gap-x-10">
        {page.parts.map((part, i) => (
          <li key={part.name} hidden={long && !all && i >= FIRST_PARTS} className={`relative justify-between gap-4 border-t border-line/[0.06] py-2.5 ${long && !all && i >= FIRST_PARTS ? "" : "flex"}`}>
            <span className="min-w-0">{part.ask ? <a href={askPath(part.ask, language)} className="focus-ring rounded font-semibold text-gulf-300 after:absolute after:inset-0 hover:text-gulf-400"><bdi>{part.name}</bdi></a> : <bdi className="text-ink-200">{part.name}</bdi>}{part.known && <span className="text-ink-400"> · <bdi>{part.known}</bdi></span>}</span>
            <span className="shrink-0 whitespace-nowrap text-ink-400 tabular-nums">{salesCount(part.count)}</span>
          </li>
        ))}
      </ul>
      {long && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-1 rounded py-2 text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: page.parts.length })}</button>}
      <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs text-ink-500">{t("Their sales are included in the figures on this page.")}{page.parts.some((part) => part.ask) && ` ${t("Choose one to see its own sales.")}`}{page.grouped && ` ${t("The official records list these towers without a project name, so this grouping is ours.")}`}</p>
    </section>
  );
}

export function BuildingView({ page, rentBuy, sales = null, standing, closest, meta }: { page: BuildingPage; rentBuy: string | null; sales?: [area: string, building: string] | null; standing: HomeStanding[]; closest: Record<string, string[]>; meta: PageMeta | null }) {
  const language = getLanguage();
  const line = comparisonLine(page);
  const priceQuestion = page.questions.find((question) => /fair for a|سعر عادل/.test(question));
  const mainHome = page.main && `${page.main.type}-${page.main.rooms}`;
  return (
    <AreaShell path={(to) => buildingPath(page.slug, to)} meta={meta}>
      <Crumbs section="buildings" name={page.name} />
      <div className={TITLE_ROW}>
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl"><bdi>{page.name}</bdi></h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{salesSummary(page)}</p>
          <p className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-400"><MapPin className="mt-0.5 size-3.5 shrink-0 text-ink-500" aria-hidden />
            <span>{page.areaPage ? <a href={areaPath(page.areaPage.slug, language)} className="focus-ring rounded font-semibold text-gulf-300 hover:text-gulf-400">{page.areaName}</a> : page.areaName}{page.official && ` · ${t("Official area: {area}", { area: page.official })}`}</span></p>
          {page.project && <FinishedLine project={page.project} />}
        </div>
        <div className={TITLE_BUTTONS}><SaveButton kind="buildings" slug={page.slug} /><CopyLink /></div>
      </div>
      <SectionNav items={[page.main !== null && ["main-heading", t("Overview")], page.parts.length > 0 && ["parts-heading", t("Buildings")], page.project?.state === "building" && ["construction-heading", t("Being built")], standing.length > 0 && ["standing-heading", t("Comparison")], ["homes-heading", t("Prices")], ["latest-heading", t("Latest sales")],
        page.stock !== null && ["stock-heading", t("Number of homes")], page.trends.length > 0 && ["trends", t("By year")], page.rent !== null && page.rent.rows.length > 0 && ["rent-heading", t("Rents")], page.service !== null && ["service-heading", t("Service charge")]]} />
      <Tiles page={page} />
      {priceQuestion && <ToolLink icon={Tag} href={priceStartPath(priceQuestion, language)}>{t("Check an asking price here")}</ToolLink>}
      {page.parts.length > 0 && <Parts key={`parts-${page.slug}`} page={page} />}
      {page.project && <ConstructionCard project={page.project} />}
      {standing.length > 0 ? <BuildingStandingCard key={`standing-${page.slug}`} slug={page.slug} name={page.name} area={page.areaName} closest={closest} line={line && mainHome ? { home: mainHome, text: line } : null} homes={standing} /> : <Comparison page={page} />}
      {standing.length === 0 && mainHome && closest[mainHome] && (
        <ToolLink icon={ArrowLeftRight} href={compareBuildingsPath(language, [page.slug, ...closest[mainHome]], mainHome)}>{t("Compare with similar buildings")}</ToolLink>
      )}
      <Homes page={page} building />
      <LatestSales page={page} />
      {sales && <SalesLink area={sales[0]} building={sales[1]} />}
      {page.stock && <HomesCard homes={page.stock} ready={page.ready} building={page.project?.state === "building"} />}
      <Trends key={page.slug} page={page} />
      <RentCard result={{ rent: page.rent, dataAttribution: meta?.dataAttribution }} service={page.service} />
      {page.service && <ServiceChargeCard service={page.service} />}
      {rentBuy && <RentBuyLink place={`building:${page.slug}`} home={rentBuy} />}
      {page.questions.length > 0 && (
        <section aria-labelledby="ask-heading">
          <h2 id="ask-heading" className="section-title">{t("Ask more about this building")}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {page.questions.map((question) => <li key={question}><a href={askPath(question, language)} className={chip}><CornerDownRight className="size-3.5 shrink-0 text-ink-500 rtl:-scale-x-100" aria-hidden /><bdi>{keepAmounts(question)}</bdi></a></li>)}
          </ul>
        </section>
      )}
      <section aria-labelledby="others-heading">
        <h2 id="others-heading" className="section-title">{page.others.length > 0 ? t("Similar prices in {area}", { area: page.areaName }) : t("Other buildings")}</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {page.others.map((other) => <li key={other.slug}><a href={buildingPath(other.slug, language)} className={chip}><bdi>{other.name}</bdi></a></li>)}
          <li><a href={buildingPath(null, language)} className={`${chip} font-semibold text-gulf-300`}>{t("All buildings")}<ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden /></a></li>
        </ul>
      </section>
    </AreaShell>
  );
}
