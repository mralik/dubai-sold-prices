import { ArrowUpDown, BarChart3, Building2, ChevronDown, Coins, FileText, Info, Landmark, Map as MapIcon, Percent } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import type { Completions } from "../../../server/homesOnTheWay";
import type { MarketFigures, MarketMonth } from "../../../server/market";
import type { PageMeta } from "../api";
import { commercialPath, mapPath, marketPath, priceChangesPath, reportsPath } from "../areaRoute";
import { monthLong, monthName, monthShort, num } from "../format";
import { getLanguage, t } from "../language";
import { against, billions, byYear, changes, HOMES, leftOutLine, marketHash, monthsFor, mortgageShare, offPlanShare, readHomes, readMeasure, readSpan, recentMonths, sameMonthLastYear, yearLine, yearPairs, type Homes, type MarketSpan, type Measure } from "../market";
import { BusinessCard } from "./BusinessCard";
import { CompletionsCard } from "./CompletionsCard";
import { MortgageBandsCard } from "./MortgageCards";
import { PriceRangesCard } from "./PriceRangesCard";
import { PriceTrendCard } from "./PriceTrendCard";
import { AreaShell, CopyLink, Crumbs, NearLink, TITLE_ROW, ToolLink } from "./AreaView";

const MarketChart = lazy(() => import("./MarketCharts").then((module) => ({ default: module.MarketChart })));
const TotalChart = lazy(() => import("./MarketCharts").then((module) => ({ default: module.TotalChart })));

/** The whole of Dubai by month and by year: sales, the off-plan share and the mortgage share. */
export function MarketView({ market: figures, completions = null, report = null, meta }: { market: MarketFigures | null; completions?: Completions | null; /** The newest monthly report. */ report?: { month: string; slug: string } | null; meta: PageMeta | null }) {
  const [homes, setHomes] = useState<Homes>(() => (typeof window === "undefined" ? "all" : readHomes(window.location.hash)));
  const [view, setView] = useState<MarketSpan>(() => (typeof window === "undefined" ? "months" : readSpan(window.location.hash)));
  const [measure, setMeasure] = useState<Measure>(() => (typeof window === "undefined" ? "sales" : readMeasure(window.location.hash)));
  const [tableOpen, setTableOpen] = useState(false);
  const query = marketHash(homes, view, measure);
  // Keeps the choice when the visitor opens another page and comes back.
  useEffect(() => { window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${query}`); }, [query]);
  useEffect(() => {
    const read = () => { setHomes(readHomes(window.location.hash)); setView(readSpan(window.location.hash)); setMeasure(readMeasure(window.location.hash)); };
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const market = figures && monthsFor(figures, homes);
  const last = market?.at(-1);
  const heading = <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Dubai residential property market")}</h1>;
  if (!figures || !market || !last) {
    return (
      <AreaShell path={marketPath} meta={meta}>
        <Crumbs section="market" />
        {heading}
        <p className="card px-5 py-5 text-sm text-ink-300 sm:px-7">{t("This page needs the full official records, which aren't part of the sample data.")}</p>
      </AreaShell>
    );
  }

  const before = sameMonthLastYear(market);
  const lastYear = last.month.slice(0, 4);
  const partYear = last.month.endsWith("-12") ? null : lastYear;
  // Beside each other, the two years are the months since January of last year.
  const pairs = yearPairs(market, measure);
  const periods = view === "years" ? byYear(market) : view === "compare" ? recentMonths(market, 12 + Number(last.month.slice(5))) : recentMonths(market);
  const axisName = (key: string) => (view !== "years" ? monthShort(key) : key === partYear ? t("{year} so far", { year: key }) : key);
  const fullName = (key: string) => (view !== "years" ? monthLong(key) : key === partYear ? t("{year} so far", { year: key }) : key);
  const range = { from: fullName(periods[0]!.key), to: fullName(periods.at(-1)!.key) };
  const percent = (value: number) => `${Math.round(value)}%`;
  const was = (value: (month: MarketMonth) => number) => (before ? t("{value} in {month}", { value: percent(value(before)), month: monthLong(before.month) }) : "");
  const yearSoFar = yearLine(market, homes);
  const homesName = { all: t("All homes"), apartments: t("Apartments"), villas: t("Villas and townhouses") };
  /** Says which homes a heading is about, once the visitor has chosen some. */
  const named = (title: string) => (homes === "all" ? title : `${title} · ${homesName[homes]}`);
  const tiles = [
    { icon: BarChart3, label: t("Homes sold"), value: num(last.sales), hint: before ? against(last.sales, before.sales, before.month, "count") : "" },
    { icon: Coins, label: t("Total value"), value: billions(last.value), hint: before ? against(last.value, before.value, before.month, "value") : "" },
    { icon: Building2, label: t("Off-plan share"), value: percent(offPlanShare(last)), hint: [t("Of all sales"), was(offPlanShare)].filter(Boolean).join(" · ") },
    { icon: Landmark, label: t("Est. mortgage share"), value: percent(mortgageShare(last)), hint: [t("Ready homes only"), was(mortgageShare)].filter(Boolean).join(" · ") },
  ];
  const choice = (on: boolean) => `focus-ring tap rounded-full border px-3.5 py-1.5 text-sm transition ${on ? "border-gulf-400/50 bg-gulf-400/15 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40"}`;
  const value = measure === "value";
  const salesTitle = named(view === "compare" ? t(value ? "Total value, {year} and {before}" : "Home sales, {year} and {before}", { year: pairs.years[0], before: pairs.years[1] })
    : view === "years" ? t(value ? "Total value by year" : "Home sales by year") : t(value ? "Total value by month" : "Home sales by month"));
  const lighter = view === "years" && partYear ? t("{period} is not a full year, so its bar is lighter.", { period: partYear }) : "";
  const chartLabel = (title: string) => t("{title}, {from} to {to}. The figures are in the table below.", { title, ...range });
  const moved = changes(market);
  const leftOut = leftOutLine(figures, meta);
  const cell = "py-1.5 pe-4 whitespace-nowrap";

  return (
    <AreaShell path={(to) => marketPath(to) + query} meta={meta}>
      <Crumbs section="market" />
      <div className={TITLE_ROW}>
        <div className="min-w-0 sm:flex-1">
          {heading}
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{yearSoFar ?? t("Home sales across Dubai, from official records.")} {t("Homes only, without offices and shops.")}</p>
          <NearLink href={commercialPath(null, getLanguage())}>{t("Explore office and shop prices")}</NearLink>
        </div>
        <CopyLink query={query} />
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Type")}>
        {HOMES.map((item) => <button key={item} type="button" aria-pressed={homes === item} onClick={() => setHomes(item)} className={choice(homes === item)}>{homesName[item]}</button>)}
      </div>

      <section aria-labelledby="latest-heading">
        <h2 id="latest-heading" className="mb-3 section-title">{named(monthLong(last.month))}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map(({ icon: Icon, label, value, hint }) => (
            <div key={label} className="card row-span-3 grid grid-rows-subgrid gap-0 px-4 py-4 sm:px-5">
              <p className="flex items-start gap-2 text-xs font-medium text-ink-400"><Icon className="mt-px size-3.5 shrink-0 text-ink-500" aria-hidden />{label}</p>
              <p className="mt-2 key-figure">{value}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-400">{hint}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("Sales counts for recent months may rise as late registrations are added.")}</p>
      </section>

      {moved.length > 0 && (
        <section className="card px-5 py-5 sm:px-7" aria-labelledby="changes-heading">
          <h2 id="changes-heading" className="flex items-center gap-2 section-title"><ArrowUpDown className="size-4 shrink-0 text-ink-500" aria-hidden />{named(t("What changed since {month}", { month: monthLong(before!.month) }))}</h2>
          <ul className="mt-3 max-w-3xl list-disc space-y-2 ps-5 text-sm leading-relaxed text-ink-300">{moved.map((line) => <li key={line}>{line}</li>)}</ul>
          <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("The records show where sales changed, not why.")}</p>
        </section>
      )}
      {report && <ToolLink icon={FileText} href={reportsPath(report.slug, getLanguage())}>{t("Read the report on {month}", { month: monthLong(report.month) })}</ToolLink>}

      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Period")}>
        <button type="button" aria-pressed={view === "months"} onClick={() => setView("months")} className={choice(view === "months")}>{t("Last 24 months")}</button>
        {before && <button type="button" aria-pressed={view === "compare"} onClick={() => setView("compare")} className={choice(view === "compare")}>{t("{year} and {before}", { year: pairs.years[0], before: pairs.years[1] })}</button>}
        <button type="button" aria-pressed={view === "years"} onClick={() => setView("years")} className={choice(view === "years")}>{t("Every year since {year}", { year: market[0]!.month.slice(0, 4) })}</button>
      </div>

      <section className="card px-3 pt-5 pb-4 sm:px-6" aria-labelledby="sales-heading">
        <div className="flex flex-wrap items-start justify-between gap-3 px-2">
          <div>
            <h2 id="sales-heading" className="flex items-center gap-2 section-title"><BarChart3 className="size-4 shrink-0 text-ink-500" aria-hidden />{salesTitle}</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{[value ? t("In billions of dirhams.") : "", lighter].filter(Boolean).join(" ")}</p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("Show")}>
            {(["sales", "value"] as const).map((item) => <button key={item} type="button" aria-pressed={measure === item} onClick={() => setMeasure(item)} className={choice(measure === item)}>{item === "sales" ? t("Number of sales") : t("Total value")}</button>)}
          </div>
        </div>
        <div className="mt-4 min-h-72">
          <Suspense fallback={<div className="h-72" />}>
            {view === "compare" ? <TotalChart rows={pairs.rows.map((row) => ({ name: monthName(row.month), now: row.now, before: row.before }))} measure={{ value, names: [...pairs.years] }} label={chartLabel(salesTitle)} />
              : value ? <TotalChart rows={periods.map((period) => ({ name: axisName(period.key), now: period.value, partial: view === "years" && period.key === partYear }))} measure={{ value, names: [t("Total value")] }} label={chartLabel(salesTitle)} />
                : <MarketChart kind="sales" partial={view === "years" ? partYear : null} periods={periods} name={axisName} label={chartLabel(salesTitle)} />}
          </Suspense>
        </div>
      </section>

      <section className="card px-3 pt-5 pb-4 sm:px-6" aria-labelledby="shares-heading">
        <div className="px-2">
          <h2 id="shares-heading" className="flex items-center gap-2 section-title"><Percent className="size-4 shrink-0 text-ink-500" aria-hidden />{named(t("Off-plan and mortgage shares"))}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{[t("Off-plan is a share of all sales. The mortgage share is an estimate, of ready homes only."), view === "years" && partYear ? t("{period} is not a full year, so its dots are hollow.", { period: partYear }) : ""].filter(Boolean).join(" ")}</p>
        </div>
        <div className="mt-4 min-h-72">
          <Suspense fallback={<div className="h-72" />}><MarketChart kind="shares" partial={view === "years" ? partYear : null} periods={periods} name={axisName} label={chartLabel(named(t("Off-plan and mortgage shares")))} /></Suspense>
        </div>
      </section>

      <section className="card px-5 py-4 sm:px-7" aria-label={t("All figures")}>
        <button type="button" onClick={() => setTableOpen(!tableOpen)} aria-expanded={tableOpen} className="focus-ring tap inline-flex items-center gap-1.5 rounded-md text-sm font-semibold text-gulf-300 hover:text-gulf-400">
          {tableOpen ? t("Hide the figures") : t("Show the figures")}<ChevronDown className={`size-4 transition ${tableOpen ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {tableOpen && (
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={t("All figures")}>
            <table className="w-full text-start text-sm text-ink-300 tabular-nums">
              <thead className="text-xs text-ink-500"><tr>{[view !== "years" ? t("Month") : t("Year"), t("Homes sold"), t("Total value"), t("Off-plan"), t("Mortgaged (estimate)")].map((label) => <th key={label} scope="col" className="py-1.5 pe-4 text-start font-medium whitespace-nowrap">{label}</th>)}</tr></thead>
              <tbody>
                {[...periods].reverse().map((period) => (
                  <tr key={period.key} className="border-t border-line/[0.06]">
                    <th scope="row" className={`${cell} text-start font-medium`}>{fullName(period.key)}</th>
                    <td className={cell}>{num(period.sales)}</td><td className={cell}>{billions(period.value)}</td><td className={cell}>{percent(offPlanShare(period))}</td><td className={cell}>{percent(mortgageShare(period))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PriceTrendCard prices={figures.prices} homes={homes} lastMonth={last.month} />
      <ToolLink icon={ArrowUpDown} href={priceChangesPath(getLanguage())}>{t("See yearly price changes by area")}</ToolLink>
      {figures.ranges && <PriceRangesCard ranges={figures.ranges} homes={homes} title={named(t("Sales by price"))} from={market.at(-12)!.month} to={last.month} />}
      <MortgageBandsCard bands={figures.bands} homes={homes} title={named(t("Estimated mortgage share by price"))} from={market.at(-12)!.month} to={last.month} />
      {completions && completions[homes].sales > 0 && <CompletionsCard figures={completions[homes]} title={named(t("Off-plan sales in unfinished projects"))} />}


      <section className="card px-5 py-5 sm:px-7" aria-labelledby="how-heading">
        <h2 id="how-heading" className="flex items-center gap-2 section-title"><Info className="size-4 text-ink-500" aria-hidden />{t("How these are counted")}</h2>
        <ul className="mt-3 max-w-3xl list-disc space-y-2 ps-5 text-sm leading-relaxed text-ink-300">
          <li>{t("Homes are apartments, villas and townhouses. Land, offices and shops aren't counted, and unusually low prices are left out.")}{leftOut && <> {leftOut}</>}</li>
          <li>{t("A ready home counts as mortgaged when a mortgage was registered the same day for a home of the same size in the same building or project. The records don't link the two, so it's an estimate.")}</li>
          <li>{t("The other buyers didn't all pay cash. Some loans are registered later or in another way.")}</li>
          <li>{t("The price lines follow ready homes with the same number of bedrooms in the same project. Off-plan homes are left out, because developers set those prices, and so are sales without a project name. The lines start in 2020, as earlier years had too few sales to compare well.")}</li>
          <li>{t("These are past sales, not a forecast.")}</li>
        </ul>
      </section>
      <ToolLink icon={MapIcon} href={mapPath(getLanguage())}>{t("See prices and yearly changes by area on the map")}</ToolLink>
      <BusinessCard />
    </AreaShell>
  );
}
