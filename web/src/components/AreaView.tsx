import { BriefcaseBusiness, Building2, Check, ChevronDown, ChevronRight, Coins, CornerDownRight, KeyRound, Link2, Scale, MapPin, Percent, ReceiptText, Store, Table2, Tag, type LucideIcon } from "lucide-react";
import { Fragment, lazy, Suspense, useState, type ReactNode } from "react";
import type { AreaHome, AreaPage, AreaSide, HomeRange } from "../../../server/areaPages";
import type { OnTheWayFigures } from "../../../server/homesOnTheWay";
import type { KindSlug } from "../../../server/commercial";
import type { HomeStanding } from "../../../server/areaStanding";
import type { PageMeta } from "../api";
import { areaPath, askPath, buildingPath, commercialPath, marketPath, rentBuyPath, reportsPath } from "../areaRoute";
import type { AreaRoute } from "../areaRoute";
import { aed, dirhams, keepAmounts, moneyRange, monthLong, num, salesCount } from "../format";
import { getLanguage, t, type Language } from "../language";
import { yieldAfterCharges, type ChargeFor } from "../../../server/yields";
import { salesPath } from "../sales";
import { priceStartPath } from "../shareLink";
import { FEW_SALES, LOW_SAMPLE_THRESHOLD, MIN_LEFT_OUT } from "../../../server/thresholds";
import { Footer } from "./Footer";
import { Header } from "./Header";
import type { AreaSpot } from "../../../server/areaSpot";
import { AreaSpotMap } from "./AreaSpotMap";
import type { MortgageFigures } from "../../../server/mortgages";
import type { AreaHomesFigures } from "../../../server/homeCounts";
import { AreaHomesCard } from "./AreaHomesCard";
import { AreaMortgageCard } from "./MortgageCards";
import { OnTheWayCard } from "./OnTheWayCard";
import { RentCard } from "./RentCard";
import { SaveButton } from "./SaveButton";
import { SkipLink } from "./SkipLink";
import { SectionNav } from "./SectionNav";
import { StandingCard } from "./StandingCard";

const HistoryChart = lazy(() => import("./HistoryChart").then((module) => ({ default: module.HistoryChart })));

export const chip = "focus-ring tap inline-flex items-center gap-1.5 rounded-full border border-line/10 bg-line/[0.03] px-3.5 py-1.5 text-start text-sm text-ink-300 transition hover:border-gulf-400/40 hover:text-gulf-300";

export function AreaShell({ path, meta, children }: { /** This page's address in a language. */ path: (language: Language) => string; meta: PageMeta | null; children: ReactNode }) {
  const language = getLanguage();
  return (
    <div className="backdrop min-h-dvh overflow-x-clip">
      <SkipLink />
      <Header meta={meta} languageHref={path(language === "ar" ? "en" : "ar")} homeHref={askPath(null, language)} />
      <main id="main" tabIndex={-1} className="scroll-mt-20 outline-none relative mx-auto flex max-w-5xl flex-col gap-5 px-4 pt-6 pb-20 sm:px-6 sm:pt-8">{children}</main>
      <Footer meta={meta} />
    </div>
  );
}

export function Crumbs({ name, section = "areas" }: { name?: string; section?: AreaRoute["section"] | "compare-buildings" }) {
  const list = section === "areas" ? t("Areas") : section === "buildings" ? t("Buildings") : section === "compare" ? t("Compare areas") : section === "compare-buildings" ? t("Compare buildings") : section === "find" ? t("Find by budget") : section === "market" ? t("Market") : section === "reports" ? t("Market reports") : section === "sales" ? t("Sales records") : section === "commercial" ? t("Offices and shops") : section === "about-data" ? t("About the data") : section === "privacy" ? t("Privacy policy") : section === "terms" ? t("Terms of use") : section === "saved" ? t("Saved places") : t("Rent or buy");
  const listPath = section === "areas" ? areaPath : section === "reports" ? reportsPath : section === "market" ? (_slug: string | null, to: Language) => marketPath(to) : buildingPath;
  return name ? <Trail steps={[[list, listPath(null, getLanguage())]]} here={name} /> : <Trail here={list} />;
}

/** The way back to the home page. Search engines read it too (data/structuredData.ts). */
export function Trail({ steps = [], here }: { steps?: [label: string, href: string][]; here: string }) {
  const link = "focus-ring tap rounded hover:text-gulf-300";
  const arrow = <ChevronRight className="size-3 text-ink-500 rtl:-scale-x-100" aria-hidden />;
  return (
    <nav aria-label={t("You are here")} className="flex flex-wrap items-center gap-1.5 text-xs text-ink-400">
      <a href={askPath(null, getLanguage())} className={link}>{t("Home page")}</a>{arrow}
      {steps.map(([label, href]) => <Fragment key={href}><a href={href} className={link}>{label}</a>{arrow}</Fragment>)}
      <span aria-current="page" className="text-ink-300">{steps.length ? <bdi>{here}</bdi> : here}</span>
    </nav>
  );
}

/** Holds a page's title and its copy button, which sits beside the title on phones. */
export const TITLE_ROW = "relative flex flex-wrap items-start justify-between gap-4 max-sm:[&_h1]:pe-14";

/** Holds the Save and copy buttons. On phones Save is a line of its own under the title, where its word fits. */
export const TITLE_BUTTONS = "flex shrink-0 flex-wrap items-center gap-2 max-sm:contents";

export function CopyLink({ query = "" }: { query?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}${query}`).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        }).catch(() => setCopied(false));
      }}
      className="focus-ring inline-flex shrink-0 items-center gap-2 rounded-xl border border-line/10 bg-night-850 px-4 py-2 text-sm font-semibold text-ink-100 hover:border-gulf-400/40 max-sm:absolute max-sm:end-0 max-sm:top-0 max-sm:size-11 max-sm:justify-center max-sm:p-0"
    >
      {copied ? <Check className="size-4 text-gulf-300" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
      <span className="max-sm:sr-only" aria-live="polite">{copied ? t("Link copied") : t("Copy link")}</span>
    </button>
  );
}

/** Under a page's introduction: the same subject for homes, or for offices and shops. */
export function NearLink({ href, children }: { href: string; children: ReactNode }) {
  return <p className="mt-3"><a href={href} className="focus-ring tap inline-flex items-center gap-1 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{children}<ChevronRight className="size-4 shrink-0 rtl:-scale-x-100" aria-hidden /></a></p>;
}

export function ToolLink({ icon: Icon, href, children }: { icon: LucideIcon; href: string; children: ReactNode }) {
  return (
    <a href={href} className="card focus-ring flex items-center justify-between gap-3 px-5 py-4 text-sm font-semibold text-gulf-300 hover:border-gulf-400/40 sm:px-7">
      <span className="flex items-center gap-2"><Icon className="size-4 shrink-0" aria-hidden />{children}</span>
      <ChevronRight className="size-4 shrink-0 rtl:-scale-x-100" aria-hidden />
    </a>
  );
}

/** To the list of every sale here. */
export function SalesLink({ area, building }: { area: string; building?: string }) {
  return <ToolLink icon={ReceiptText} href={salesPath(getLanguage(), { area, building })}>{t("See every sale here, with filters")}</ToolLink>;
}

/** To the calculator, already filled in for this place. */
export function RentBuyLink({ place, home }: { place: string; home: string }) {
  return <ToolLink icon={Scale} href={rentBuyPath(getLanguage(), place, home)}>{t("Rent or buy here? Compare the costs")}</ToolLink>;
}

export function Tiles({ page }: { page: Pick<AreaPage, "main" | "mainYield" | "rent"> & Partial<Pick<AreaPage, "villas">> & { service?: ChargeFor | null } }) {
  // Without bedroom counts, the page is about every villa together, and the rent is the most common one.
  const mixed = page.main === null;
  const main = page.main ?? page.villas;
  if (!main) return null;
  const rentRow = mixed ? [...page.rent?.rows ?? []].sort((a, b) => b.new.count - a.new.count)[0] : page.rent?.rows.find((row) => row.type === main.type && row.rooms === main.rooms);
  const after = rentRow ? yieldAfterCharges(rentRow, page.service) : null;
  const price = (side: AreaSide, range: HomeRange | null) => ({
    value: aed(side.median),
    hint: side.median === null ? t("Too few sales") : (
      <>
        {t("Median, {sales}", { sales: salesCount(side.count) })}{side.count < FEW_SALES && ` · ${t("rough guide")}`}
        {range && <span className="mt-1.5 block text-sm leading-snug text-ink-300 tabular-nums"><span className="block text-xs text-ink-500">{t("Usual range")}</span>{moneyRange(range.price)}</span>}
      </>
    ),
  });
  const tiles = [
    { icon: Building2, label: t("Ready"), ...price(main.ready, main.ranges.ready) },
    { icon: Coins, label: t("Off-plan"), ...price(main.offPlan, main.ranges.offPlan) },
    { icon: KeyRound, label: mixed && rentRow?.new.rent ? t("Annual rent · {home}", { home: rentRow.home }) : t("Annual rent"), ...(() => {
      const rent = rentRow?.new;
      return { value: dirhams(rent?.rent), hint: !rent?.rent ? t("Too few contracts") : t("Median of new contracts") };
    })() },
    { icon: Percent, label: t("Gross yield"), value: page.mainYield === null ? "–" : `${page.mainYield.toFixed(1)}%`, hint: mixed ? t("Needs the bedrooms of the villas sold") : page.mainYield === null ? t("Not enough similar homes") : after === null ? t("Before charges and tax") : t("{percent}% after service charges", { percent: after.toFixed(1) }) },
  ];
  return (
    <section aria-labelledby="main-heading">
      <h2 id="main-heading" className="section-title">{mixed ? t("Villas sold here") : t("Most sold here: {home}", { home: main.home })}</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ icon: Icon, label, value, hint }) => (
          <div key={label} className="card row-span-3 grid grid-rows-subgrid gap-0 px-4 py-4 sm:px-5">
            <p className="flex items-center gap-2 text-xs font-medium text-ink-400"><Icon className="size-3.5 shrink-0 text-ink-500" aria-hidden />{label}</p>
            <p className="mt-2 key-figure">{value}</p>
            <div className="mt-1 text-xs text-ink-500">{hint}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Side({ side, range, label }: { side: AreaSide; range: HomeRange | null; label: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-xs text-ink-500 sm:hidden">{label}</span>
      <span className="block font-semibold whitespace-nowrap text-ink-100 tabular-nums">{side.median === null ? "–" : aed(side.median)}</span>
      {range && <span className="block text-xs text-ink-300 tabular-nums"><span className="sr-only">{t("Usual range")}: </span>{moneyRange(range.price)}</span>}
      <span className="block text-xs text-ink-500 tabular-nums">{side.count === 0 ? t("No sales") : salesCount(side.count)}{range && side.count < FEW_SALES && ` · ${t("rough guide")}`}</span>
    </span>
  );
}

const HOME_COLUMNS = "sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_1rem]";

function HomeRow({ home }: { home: AreaHome }) {
  const row = `grid grid-cols-2 items-center gap-x-4 gap-y-2 py-3 ${HOME_COLUMNS}`;
  const cells = (
    <>
      <span className="col-span-2 font-medium text-ink-100 first-letter:uppercase sm:col-span-1">{home.home}</span>
      <Side side={home.ready} range={home.ranges.ready} label={t("Ready")} />
      <Side side={home.offPlan} range={home.ranges.offPlan} label={t("Off-plan")} />
    </>
  );
  if (!home.question) return <div className={row}>{cells}</div>;
  return <a href={askPath(home.question, getLanguage())} className={`focus-ring rounded-lg hover:bg-line/[0.03] ${row}`}>{cells}<ChevronRight className="hidden size-4 text-ink-500 sm:block rtl:-scale-x-100" aria-hidden /></a>;
}

/** For each home: the usual price per sq ft, and a price check that already has the place, the home and its status. */
function HomeChecks({ homes }: { homes: AreaHome[] }) {
  const rows = homes.filter(({ ranges }) => ranges.ready ?? ranges.offPlan);
  if (rows.length === 0) return null;
  const side = (home: AreaHome, range: HomeRange | null, label: string) => (
    <span className="min-w-0">
      <span className="block text-xs text-ink-500 sm:hidden">{label}</span>
      {range ? (
        <>
          <span className="block text-sm text-ink-200 tabular-nums">{moneyRange(range.psf, dirhams)}</span>
          {range.check && <a href={priceStartPath(range.check, getLanguage())} aria-label={`${t("Check a price")}: ${home.home}, ${label}`} className="focus-ring tap inline-block rounded py-0.5 text-xs font-semibold text-gulf-300 hover:text-gulf-400">{t("Check a price")}</a>}
        </>
      ) : <span className="block text-ink-500">–</span>}
    </span>
  );
  return (
    <details className="group mt-3 border-t border-line/[0.06] pt-3">
      <summary className="focus-ring tap flex cursor-pointer list-none items-center gap-1.5 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400 [&::-webkit-details-marker]:hidden">
        {t("Price per sq ft, and check an asking price")}<ChevronDown className="size-4 shrink-0 transition group-open:rotate-180" aria-hidden />
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-ink-500">{t("The usual range per sq ft. A check opens with this home filled in: change the price, and add the size for a closer match.")}</p>
      <ul className="mt-2 divide-y divide-line/[0.06]">
        {rows.map((home) => (
          <li key={`${home.type}-${home.rooms}`} className={`grid grid-cols-2 gap-x-4 gap-y-2 py-3 ${HOME_COLUMNS}`}>
            <span className="col-span-2 font-medium text-ink-100 first-letter:uppercase sm:col-span-1">{home.home}</span>
            {side(home, home.ranges.ready, t("Ready"))}
            {side(home, home.ranges.offPlan, t("Off-plan"))}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** `building`: the page is about one building, so "often in newer buildings" would say nothing. */
export function Homes({ page, building = false }: { page: Pick<AreaPage, "homes" | "otherSales"> & Partial<Pick<AreaPage, "villas" | "villasLeftOut">>; building?: boolean }) {
  const villas = page.villas && (page.villasLeftOut ?? 0) >= MIN_LEFT_OUT ? page.villas : null;
  const rows = [...page.homes, ...(villas ? [villas] : [])];
  const ranged = rows.some(({ ranges }) => ranges.ready ?? ranges.offPlan);
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="homes-heading">
      <h2 id="homes-heading" className="flex items-center gap-2 section-title"><Table2 className="size-4 text-ink-500" aria-hidden />{t("Median prices by home")}</h2>
      <p className="mt-1 text-xs leading-relaxed text-ink-500">{ranged && `${t("The median price, with the usual range under it.")} `}{t("Choose one to see the sales behind it.")}</p>
      <div className={`mt-4 hidden gap-x-4 pb-2 text-xs text-ink-500 sm:grid ${HOME_COLUMNS}`} aria-hidden><span>{t("Home")}</span><span>{t("Ready")}</span><span>{t("Off-plan")}</span></div>
      <ul className="mt-3 divide-y divide-line/[0.06] border-t border-line/[0.06] sm:mt-0">
        {rows.map((home) => <li key={`${home.type}-${home.rooms}`}><HomeRow home={home} /></li>)}
      </ul>
      {villas && <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-400">{page.homes.some((home) => home.type === "villa")
        ? t("“Villas, any bedrooms” counts every villa sold here. {sales} are in no other villa row, mostly because the records give no bedroom count. It mixes small and large villas, so it has no yield.", { sales: salesCount(page.villasLeftOut!) })
        : t("The records give no bedroom count for most villas sold here, so they are shown together. That mixes small and large villas, so there is no yield.")}</p>}
      <HomeChecks homes={page.homes} />
      {page.homes.map(({ home, initial }) => initial && (
        <p key={home} className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-400">
          {t(building ? "{home}: {count} of the {total} ready sales are recorded as initial sales. Without them, the ready median would be {price}." : "{home}: {count} of the {total} ready sales are recorded as initial sales, often in newer buildings. Without them, the ready median would be {price}.", { home: home[0]!.toUpperCase() + home.slice(1), count: num(initial.count), total: num(initial.total), price: aed(initial.without) })}
        </p>
      ))}
      <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
        {t("Half sold for more and half for less. A price needs at least {count} sales.", { count: LOW_SAMPLE_THRESHOLD })}
        {ranged && ` ${t("The usual range is the middle half of sales: a quarter sold for less and a quarter for more. Size, floor, view and condition all matter, so this isn't a valuation.")}`}
        {page.otherSales > 0 && ` ${t("Not in the table: {sales} of homes with too few alike, or with no bedroom count in the records.", { sales: salesCount(page.otherSales) })}`}
      </p>
    </section>
  );
}

/** A yearly chart for each kind of home, one at a time. */
function YearlyCharts({ trends, id, label, headingId, note }: { trends: AreaPage["trends"]; id: string; label: string; headingId?: string; note?: string }) {
  const [chosen, setChosen] = useState(0);
  const trend = trends[chosen];
  if (!trend) return null;
  return (
    <section id={id} className="scroll-mt-32" aria-label={label}>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={t("Home")}>
        {trends.map(({ home }, index) => (
          <button key={home} type="button" aria-pressed={index === chosen} onClick={() => setChosen(index)}
            className={`focus-ring tap rounded-full border px-3.5 py-1.5 text-sm first-letter:uppercase ${index === chosen ? "border-gulf-400/40 bg-gulf-400/10 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40"}`}>
            {home}
          </button>
        ))}
      </div>
      <Suspense fallback={<div className="card h-96 animate-pulse bg-line/[0.03]" aria-label={t("Loading chart")} />}><HistoryChart result={{ history: trend.history }} id={headingId} note={note} /></Suspense>
    </section>
  );
}

export const Trends = ({ page }: { page: Pick<AreaPage, "trends"> }) => <YearlyCharts trends={page.trends} id="trends" label={t("Prices by year")} />;

const RentTrends = ({ page }: { page: Pick<AreaPage, "rentTrends"> }) => <YearlyCharts trends={page.rentTrends} id="rent-trends" headingId="rent-history-heading" label={t("Rents by year")} note={t("One-year contracts. Different homes are rented each year, so part of a change can come from that.")} />;

/** Price per sq ft, with ready and off-plan sales apart when a project has both. */
export function ProjectPrices({ project }: { project: Pick<AreaPage["projects"][number], "count" | "offPlan" | "readyPsf" | "offPlanPsf"> }) {
  const mixed = project.offPlan > 0 && project.offPlan < project.count;
  const prices = [{ label: mixed ? t("Ready, per sq ft") : t("Median per sq ft"), psf: project.readyPsf }, { label: mixed ? t("Off-plan, per sq ft") : t("Median per sq ft"), psf: project.offPlanPsf }].filter(({ psf }) => psf !== null);
  return (
    <span className="flex shrink-0 flex-col gap-1 text-end">
      {prices.map(({ label, psf }) => <span key={label}><span className="block font-semibold whitespace-nowrap text-ink-100 tabular-nums">{dirhams(psf)}</span><span className="block text-xs text-ink-500">{label}</span></span>)}
      {prices.length === 0 && <span className="text-xs text-ink-500">{t("Too few sales")}</span>}
    </span>
  );
}

function Projects({ page }: { page: AreaPage }) {
  if (page.projects.length === 0) return null;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="projects-heading">
      <h2 id="projects-heading" className="flex items-center gap-2 section-title"><Building2 className="size-4 text-ink-500" aria-hidden />{t("Projects with the most sales")}</h2>
      <ol className="mt-3 grid sm:grid-cols-2 sm:gap-x-10">
        {page.projects.map((project) => {
          const share = project.offPlan / project.count;
          const status = share === 1 ? t("Off-plan") : share === 0 ? t("Ready") : t("Off-plan and ready");
          const content = (
            <span className="flex w-full min-w-0 items-start justify-between gap-4 py-3">
              <span className="min-w-0"><span className="block font-medium text-ink-100"><bdi>{project.name}</bdi></span><span className="block text-xs text-ink-500">{salesCount(project.count)} · {status}</span></span>
              <ProjectPrices project={project} />
            </span>
          );
          const href = project.page ? buildingPath(project.page, getLanguage()) : project.question && askPath(project.question, getLanguage());
          return <li key={project.name} className="border-t border-line/[0.06]">{href ? <a href={href} className="focus-ring block rounded-lg hover:bg-line/[0.03]">{content}</a> : content}</li>;
        })}
      </ol>
    </section>
  );
}

/** Shown before "Show all". The rest are in the page but hidden, so search engines still find their links. */
const FIRST_BUILDINGS = 12;

function MoreBuildings({ buildings, listed }: { buildings: { slug: string; name: string }[]; /** True when the projects above are buildings too. */ listed: boolean }) {
  const [all, setAll] = useState(false);
  if (buildings.length === 0) return null;
  return (
    <section aria-labelledby="buildings-heading">
      <h2 id="buildings-heading" className="section-title">{listed ? t("More buildings") : t("Buildings")}</h2>
      <p className="mt-1 text-sm text-ink-400">{t("Buildings and projects with at least 30 sales in this period.")}</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {buildings.map(({ slug, name }, i) => <li key={slug} hidden={!all && i >= FIRST_BUILDINGS}><a href={buildingPath(slug, getLanguage())} className={chip}><bdi>{name}</bdi></a></li>)}
      </ul>
      {buildings.length > FIRST_BUILDINGS && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-2 rounded py-2 text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: buildings.length })}</button>}
    </section>
  );
}

/** "1,234 sales from December 2025 to November 2026, 40% of them off-plan." */
export function salesSummary(page: Pick<AreaPage, "sales" | "offPlan" | "ready" | "period">): string {
  const dates = { sales: salesCount(page.sales), from: monthLong(page.period.from), to: monthLong(page.period.to) };
  return page.offPlan === 0 ? t("{sales} from {from} to {to}, all of ready homes.", dates)
    : page.ready === 0 ? t("{sales} from {from} to {to}, all off-plan.", dates)
      : t("{sales} from {from} to {to}, {percent}% of them off-plan.", { ...dates, percent: Math.min(99, Math.max(1, Math.round((page.offPlan / page.sales) * 100))) });
}

export function AreaView({ page, spot = null, onTheWay, wait, rentBuy, standing, mortgages = null, homes = null, commercial = [], moreBuildings = [], meta }: { page: AreaPage; spot?: AreaSpot | null; mortgages?: MortgageFigures | null; homes?: AreaHomesFigures | null; /** The pages of offices and shops here. */ commercial?: KindSlug[]; /** The buildings with a page here that the list of projects leaves out. */ moreBuildings?: { slug: string; name: string }[]; onTheWay: OnTheWayFigures | null; wait: number | null; rentBuy: string | null; standing: HomeStanding[]; meta: PageMeta | null }) {
  const language = getLanguage();
  const places = [...(page.parent ? [page.parent] : []), ...page.inside];
  const priceQuestion = page.questions.find((question) => /fair for a|سعر عادل/.test(question));
  return (
    <AreaShell path={(to) => areaPath(page.slug, to)} meta={meta}>
      <Crumbs name={page.name} />
      <div className="flex flex-col gap-5 md:flex-row md:justify-between md:gap-8">
        <div className={`${TITLE_ROW} md:block`}>
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{page.name}{page.fullName && <span className="mt-1 block text-lg font-semibold tracking-normal text-ink-300 sm:text-2xl">{page.fullName}</span>}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">
            {salesSummary(page)}
          </p>
          {(page.official.length > 0 || page.subtitle) && (
            <p className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-400"><MapPin className="mt-0.5 size-3.5 shrink-0 text-ink-500" aria-hidden />
              <span>{[page.official.length ? t("Official area: {area}", { area: page.official.join(t(", ")) }) : "", page.subtitle ?? ""].filter(Boolean).join(" · ").replace(/^m/, "M")}</span></p>
          )}
        </div>
        <div className={`${TITLE_BUTTONS} md:mt-5`}><SaveButton kind="areas" slug={page.slug} /><CopyLink /></div>
        </div>
        {spot && <AreaSpotMap spot={spot} name={page.name} />}
      </div>
      <SectionNav items={[(page.main ?? page.villas) !== null && ["main-heading", t("Overview")], standing.length > 0 && ["standing-heading", t("Comparison")], ["homes-heading", t("Prices")], page.trends.length > 0 && ["trends", t("By year")],
        page.rent !== null && page.rent.rows.length > 0 && ["rent-heading", t("Rents")], mortgages !== null && ["mortgage-heading", t("Mortgages")], homes !== null && ["stock-heading", t("Number of homes")], onTheWay !== null && ["on-the-way-heading", t("Being built")], page.projects.length > 0 && ["projects-heading", t("Projects")]]} />
      <Tiles page={page} />
      {priceQuestion && <ToolLink icon={Tag} href={priceStartPath(priceQuestion, language)}>{t("Check an asking price in {place}", { place: page.name })}</ToolLink>}
      <StandingCard key={`standing-${page.slug}`} slug={page.slug} name={page.name} similar={page.similar} homes={standing} />
      <Homes page={page} />
      <SalesLink area={page.slug} />
      <Trends key={page.slug} page={page} />
      <RentCard result={{ rent: page.rent, dataAttribution: meta?.dataAttribution }} villasWithoutBedrooms={page.villasLeftOut >= MIN_LEFT_OUT ? (page.main ? "some" : "all") : undefined} />
      <RentTrends key={`rents-${page.slug}`} page={page} />
      {rentBuy && <RentBuyLink place={`area:${page.slug}`} home={rentBuy} />}
      {mortgages && <AreaMortgageCard figures={mortgages} from={page.period.from} to={page.period.to} />}
      {homes && <AreaHomesCard homes={homes} selling={onTheWay?.projects ?? null} />}
      {onTheWay && <OnTheWayCard figures={onTheWay} wait={wait} />}
      <Projects page={page} />
      <MoreBuildings key={`buildings-${page.slug}`} buildings={moreBuildings} listed={page.projects.some((project) => project.page)} />
      {commercial.map((kind) => <ToolLink key={kind} icon={kind === "offices" ? BriefcaseBusiness : Store} href={commercialPath(`${kind}/${page.slug}`, language)}>{kind === "offices" ? t("Office prices in {place}", { place: page.name }) : t("Shop prices in {place}", { place: page.name })}</ToolLink>)}
      {page.questions.length > 0 && (
        <section aria-labelledby="ask-heading">
          <h2 id="ask-heading" className="section-title">{t("Ask more about {place}", { place: page.name })}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {page.questions.map((question) => <li key={question}><a href={askPath(question, language)} className={chip}><CornerDownRight className="size-3.5 shrink-0 text-ink-500 rtl:-scale-x-100" aria-hidden /><span className="first-letter:uppercase">{keepAmounts(question)}</span></a></li>)}
          </ul>
        </section>
      )}
      {places.length > 0 && (
        <section aria-labelledby="near-heading">
          <h2 id="near-heading" className="section-title">{t("In the same official area")}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">{places.map((place) => <li key={place.slug}><a href={areaPath(place.slug, language)} className={chip}>{place.name}</a></li>)}</ul>
        </section>
      )}
      <section aria-labelledby="similar-heading">
        <h2 id="similar-heading" className="section-title">{page.similar.length && page.main ? t("Closest median prices for {home}", { home: page.main.home }) : t("Other areas")}</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {page.similar.map((place) => <li key={place.slug}><a href={areaPath(place.slug, language)} className={chip}>{place.name}</a></li>)}
          <li><a href={areaPath(null, language)} className={`${chip} font-semibold text-gulf-300`}>{t("All areas")}</a></li>
        </ul>
      </section>
    </AreaShell>
  );
}
