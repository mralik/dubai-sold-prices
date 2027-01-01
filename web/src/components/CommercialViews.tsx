import { BarChart3, BriefcaseBusiness, Building2, ChevronRight, Coins, House, Info, MapPin, ReceiptText, Ruler, Store, Tag, TriangleAlert, type LucideIcon } from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { COMMERCIAL_PAGE, COMMERCIAL_RULES, KIND_SLUGS, type CommercialKind } from "../../../server/commercial";
import type { CommercialSummary } from "../../../server/commercialData";
import type { CommercialArea, CommercialAreaRow, CommercialOverview, CommercialSide, Figure, SizeRow } from "../../../server/commercialPages";
import { matchKey } from "../../../server/arabic/letters";
import { FEW_SALES, LOW_SAMPLE_THRESHOLD } from "../../../server/thresholds";
import type { PageMeta } from "../api";
import { aboutDataPath, areaPath, commercialPath, marketPath } from "../areaRoute";
import { commercialSalesPath, kindName, pricesIn } from "../commercial";
import { aed, dateShort, dirhams, keepAmounts, monthLong, monthShort, moneyRange, num, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { billions } from "../market";
import { NearLink, AreaShell, chip, CopyLink, ProjectPrices, salesSummary, TITLE_ROW, ToolLink, Trail } from "./AreaView";
import { CommercialChargesCard } from "./CommercialCharges";
import { CommercialBudget } from "./CommercialBudget";
import { CompletionsCard } from "./CompletionsCard";
import { OnTheWayCard } from "./OnTheWayCard";
import { FIELD } from "./PlacePicker";
import { Select } from "./SalesView";
import { SectionNav } from "./SectionNav";

const HistoryChart = lazy(() => import("./HistoryChart").then((module) => ({ default: module.HistoryChart })));
const MarketChart = lazy(() => import("./MarketCharts").then((module) => ({ default: module.MarketChart })));

const ICONS: Record<CommercialKind, LucideIcon> = { office: BriefcaseBusiness, shop: Store };
const H1 = "text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl";
const INTRO = "mt-3 max-w-2xl text-base leading-relaxed text-ink-300";
const LINK = "focus-ring tap rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400";

const first = (): [string, string] => [t("Offices and shops"), commercialPath(null, getLanguage())];
type Figures = Pick<CommercialOverview, "kind" | "sales" | "ready" | "offPlan" | "period" | "leftOut" | "sizes" | "trend" | "value">;

/** "5,215 sales from December 2025 to November 2026, 63% of them off-plan, worth AED 26B together." */
function summaryOf({ sales, ready, offPlan, period, value }: Figures): string {
  const line = offPlan.count === 0
    ? t("{sales} from {from} to {to}, all ready.", { sales: salesCount(sales), from: monthLong(period.from), to: monthLong(period.to) })
    : salesSummary({ sales, ready: ready.count, offPlan: offPlan.count, period });
  return keepAmounts(`${line} ${t("Total value: {value}.", { value: value >= 1e9 ? billions(value) : aed(value) })}`);
}

/** The two prices per sq ft first: offices and shops differ too much in size to compare whole prices. */
function Tiles({ page }: { page: Figures }) {
  const tile = (icon: LucideIcon, label: string, side: CommercialSide, figure: Figure | null, money: (n: number) => string) => ({
    icon, label, value: figure ? money(figure.median) : "–",
    hint: !figure ? (side.count ? t("Too few sales") : t("No sales")) : <>
      {t("Median, {sales}", { sales: salesCount(side.count) })}{side.count < FEW_SALES && ` · ${t("rough guide")}`}
      <span className="mt-1.5 block text-sm leading-snug text-ink-300 tabular-nums"><span className="block text-xs text-ink-500">{t("Usual range")}</span>{moneyRange(figure.range, money)}</span>
    </>,
  });
  const tiles = [
    tile(Building2, t("Ready, per sq ft"), page.ready, page.ready.psf, dirhams), tile(Coins, t("Off-plan, per sq ft"), page.offPlan, page.offPlan.psf, dirhams),
    tile(Building2, t("Ready, whole price"), page.ready, page.ready.price, aed), tile(Coins, t("Off-plan, whole price"), page.offPlan, page.offPlan.price, aed),
  ];
  return (
    <section aria-labelledby="main-heading">
      <h2 id="main-heading" className="sr-only">{t("Overview")}</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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

const SIZE_COLUMNS = "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]";
const bandName = ({ from, to }: SizeRow) => (from === 0 ? t("Under {size} sq ft", { size: num(to) }) : to === null ? t("{size} sq ft or more", { size: num(from) }) : t("{from} to {to} sq ft", { from: num(from), to: num(to - 1) }));

function SizeSide({ side, label }: { side: CommercialSide; label: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-xs text-ink-500 sm:hidden">{label}</span>
      <span className="block font-semibold whitespace-nowrap text-ink-100 tabular-nums">{side.price ? aed(side.price.median) : "–"}</span>
      {side.psf && <span className="block text-xs text-ink-300 tabular-nums">{t("{price} per sq ft", { price: dirhams(side.psf.median) })}</span>}
      <span className="block text-xs text-ink-500 tabular-nums">{side.count === 0 ? t("No sales") : salesCount(side.count)}{side.price && side.count < FEW_SALES && ` · ${t("rough guide")}`}</span>
    </span>
  );
}

function Sizes({ rows }: { rows: SizeRow[] }) {
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="sizes-heading">
      <h2 id="sizes-heading" className="flex items-center gap-2 section-title"><Ruler className="size-4 text-ink-500" aria-hidden />{t("Median prices by size")}</h2>
      <div className={`mt-4 hidden gap-x-4 pb-2 text-xs text-ink-500 sm:grid ${SIZE_COLUMNS}`} aria-hidden><span>{t("Size")}</span><span>{t("Ready")}</span><span>{t("Off-plan")}</span></div>
      <ul className="mt-3 divide-y divide-line/[0.06] border-t border-line/[0.06] sm:mt-0">
        {rows.map((row) => (
          <li key={row.from} className={`grid grid-cols-2 gap-x-4 gap-y-2 py-3 ${SIZE_COLUMNS}`}>
            <span className="col-span-2 font-medium text-ink-100 sm:col-span-1">{bandName(row)}</span>
            <SizeSide side={row.ready} label={t("Ready")} /><SizeSide side={row.offPlan} label={t("Off-plan")} />
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{t("Half of these sales were for more and half for less. A price needs at least {count} sales.", { count: LOW_SAMPLE_THRESHOLD })}</p>
    </section>
  );
}

function Trend({ page }: { page: Figures }) {
  if (!page.trend) return null;
  return <section id="trends" className="scroll-mt-32" aria-label={t("Prices by year")}><Suspense fallback={<div className="card h-96 animate-pulse bg-line/[0.03]" aria-label={t("Loading chart")} />}><HistoryChart result={{ history: page.trend }} note={t("Each year shows whatever sold then, so part of a change can come from different buildings.")} /></Suspense></section>;
}

const officeRents = () => t("Rents and yields aren't shown. Most registered office rents are for virtual offices and shared desks, so a typical rent would mislead.");
const SHOP_RENTS = "Some shop rent contracts cover several units at once, and rents per sq ft in one area often differ by more than double.";
const shopRents = () => `${t("Rents and yields aren't shown.")} ${t(SHOP_RENTS)}`;

/** What is counted, what isn't, and what the records can't show. */
function Notes({ page, area }: { page: Pick<Figures, "kind" | "leftOut">; area?: string }) {
  const { kind, leftOut } = page;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="how-heading">
      <h2 id="how-heading" className="flex items-center gap-2 section-title"><Info className="size-4 text-ink-500" aria-hidden />{t("How these are counted")}</h2>
      <ul className="mt-3 max-w-3xl list-disc space-y-2 ps-5 text-sm leading-relaxed text-ink-300">
        <li>{kind === "office" ? t("Offices registered as commercial units. Whole buildings, warehouses and land aren't counted.") : t("Shops registered as commercial units. Whole buildings, showrooms and land aren't counted.")}</li>
        <li>{t("The usual range is the middle half of sales: a quarter sold for less and a quarter for more.")}</li>
        <li>{t("Ready and off-plan sales are always apart. Off-plan prices are mostly set by developers.")}</li>
        {leftOut > 0 && <li>{t("Listed but not counted: {sales} smaller than {size} sq ft or registered far below others in the same building. The records don't say why.", { sales: salesCount(leftOut), size: COMMERCIAL_RULES.minSqft })} <a href={commercialSalesPath(getLanguage(), kind, { area: area ?? null, unusual: true })} className={LINK}>{t("Show them")}</a></li>}
        <li>{t("The records don't show the floor, the fit-out, how many parking spaces come with a unit or whether a tenant was in place, and these can change a price a lot. This isn't a valuation.")}</li>
        <li>{kind === "office" ? officeRents() : shopRents()}</li>
      </ul>
      <p className="mt-3 text-sm"><a href={aboutDataPath(getLanguage())} className={LINK}>{t("About the data")}</a></p>
    </section>
  );
}

/** The first page: offices and shops side by side. */
export function CommercialView({ period, summaries, meta }: { period: { from: string; to: string }; summaries: CommercialSummary[]; meta: PageMeta | null }) {
  const language = getLanguage();
  return (
    <AreaShell path={(to) => commercialPath(null, to)} meta={meta}>
      <Trail here={t("Offices and shops")} />
      <div className={TITLE_ROW}>
        <div className="min-w-0">
          <h1 className={H1}>{t("Office and shop prices in Dubai")}</h1>
          <p className={INTRO}>{t("What offices and shops really sold for from {from} to {to}, from official records.", { from: monthLong(period.from), to: monthLong(period.to) })}</p>
          <NearLink href={marketPath(language)}>{t("Explore the home market")}</NearLink>
        </div>
        <CopyLink />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {summaries.map((item) => {
          const Icon = ICONS[item.kind], slug = KIND_SLUGS[item.kind];
          const facts: [string, ReactNode][] = [
            [t("Sales"), num(item.sales)], [t("Total value"), billions(item.value)],
            [t("Ready, per sq ft"), dirhams(item.readyPsf)], [t("Off-plan, per sq ft"), dirhams(item.offPlanPsf)],
          ];
          return (
            <section key={item.kind} className="card flex flex-col px-5 py-5 sm:px-7" aria-labelledby={`${item.kind}-heading`}>
              <h2 id={`${item.kind}-heading`} className="flex items-center gap-2.5 font-display text-xl font-bold text-ink-100"><Icon className="size-5 shrink-0 text-ink-500" aria-hidden />{kindName(item.kind)}</h2>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
                {facts.map(([label, value]) => <div key={label}><dt className="text-xs text-ink-400">{label}</dt><dd className="mt-0.5 text-lg font-bold whitespace-nowrap text-ink-100 tabular-nums">{value}</dd></div>)}
              </dl>
              {item.areas.length > 0 && <>
                <h3 className="mt-5 text-xs font-medium text-ink-400">{t("Areas with the most sales")}</h3>
                <ul className="mt-2 mb-5 flex flex-wrap gap-2">{item.areas.map((area) => <li key={area.slug}><a href={commercialPath(`${slug}/${area.slug}`, language)} className={chip}>{area.name}</a></li>)}</ul>
              </>}
              <p className="mt-auto border-t border-line/[0.06] pt-4"><a href={commercialPath(slug, language)} className={`${LINK} inline-flex items-center gap-1`}>{item.kind === "office" ? t("See office prices by area") : t("See shop prices by area")}<ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden /></a></p>
            </section>
          );
        })}
      </div>
      <p className="text-xs leading-relaxed text-ink-500">{t("Prices are medians. Ready and off-plan sales are always apart.")}</p>
      <CommercialBudget />
      <ToolLink icon={ReceiptText} href={commercialSalesPath(language)}>{t("See every office and shop sale, with filters")}</ToolLink>
      <section className="card px-5 py-5 sm:px-7" aria-labelledby="left-heading">
        <h2 id="left-heading" className="flex items-center gap-2 section-title"><Info className="size-4 text-ink-500" aria-hidden />{t("What isn't here, and why")}</h2>
        <ul className="mt-3 max-w-3xl list-disc space-y-2 ps-5 text-sm leading-relaxed text-ink-300">
          <li>{officeRents()} {t(SHOP_RENTS)}</li>
          <li>{t("Land and whole buildings aren't shown. Plots differ in size and in what may be built on them, and the records don't say what that is.")}</li>
          <li>{t("Warehouses, showrooms and workshops aren't shown. Too few are sold for a reliable median.")}</li>
          <li>{t("Hotel rooms and hotel apartments aren't shown. They are sold as investments in a hotel, so they aren't like homes or offices.")}</li>
        </ul>
      </section>
      <ToolLink icon={House} href={areaPath(null, language)}>{t("Home prices by area")}</ToolLink>
    </AreaShell>
  );
}

const AREA_COLUMNS = "sm:grid-cols-[minmax(0,1.6fr)_6rem_minmax(0,1fr)_minmax(0,1fr)_1rem]";

function AreaRow({ row, kind }: { row: CommercialAreaRow; kind: CommercialKind }) {
  const language = getLanguage();
  const href = row.slug ? commercialPath(`${KIND_SLUGS[kind]}/${row.slug}`, language) : commercialSalesPath(language, kind, { area: row.salesSlug });
  const price = (label: string, value: number | null) => <span className="min-w-0"><span className="block text-xs text-ink-500 sm:hidden">{label}</span><span className="block font-semibold whitespace-nowrap text-ink-100 tabular-nums">{dirhams(value)}</span></span>;
  return (
    <a href={href} className={`focus-ring grid grid-cols-2 items-center gap-x-4 gap-y-1 rounded-lg py-3 hover:bg-line/[0.03] ${AREA_COLUMNS}`}>
      <span className="col-span-2 min-w-0 sm:col-span-1">
        <span className="block font-medium text-ink-100"><bdi>{row.name}</bdi>{row.fullName && <span className="font-normal text-ink-400"> · <bdi>{row.fullName}</bdi></span>}</span>
        <span className="block text-xs text-ink-500"><bdi>{[row.subtitle, row.buildings === 1 ? t("One project only") : null].filter(Boolean).join(" · ")}</bdi><span className="sm:hidden">{row.subtitle || row.buildings === 1 ? " · " : ""}{salesCount(row.sales)}</span></span>
      </span>
      <span className="text-sm text-ink-300 tabular-nums max-sm:hidden">{num(row.sales)}</span>
      {price(t("Ready, per sq ft"), row.ready)}{price(t("Off-plan, per sq ft"), row.offPlan)}
      <ChevronRight className="hidden size-4 text-ink-500 sm:block rtl:-scale-x-100" aria-hidden />
    </a>
  );
}

type AreaOrder = "sales" | "ready-low" | "ready-high" | "off-plan-low" | "off-plan-high";

/** The rows as they are, most sales first, or by one of the two prices. An area without that price comes last. */
export function sortAreas(rows: CommercialAreaRow[], order: AreaOrder): CommercialAreaRow[] {
  if (order === "sales") return rows;
  const price = (row: CommercialAreaRow) => (order.startsWith("ready") ? row.ready : row.offPlan), sign = order.endsWith("low") ? 1 : -1;
  return [...rows].sort((a, b) => { const [x, y] = [price(a), price(b)]; return x === null || y === null ? Number(x === null) - Number(y === null) : sign * (x - y); });
}

function Areas({ overview: { kind, areas, otherAreas, otherSales } }: { overview: CommercialOverview }) {
  const [find, setFind] = useState("");
  const [order, setOrder] = useState<AreaOrder>("sales");
  const key = matchKey(find);
  const shown = sortAreas(areas, order).filter((row) => matchKey([row.name, row.fullName, row.subtitle, row.salesSlug.replace(/-/g, " ")].filter(Boolean).join(" ")).includes(key));
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="areas-heading">
      <h2 id="areas-heading" className="flex items-center gap-2 section-title"><MapPin className="size-4 text-ink-500" aria-hidden />{t("Median price per sq ft by area")}</h2>
      <div className="mt-4 grid grid-cols-2 gap-4">
        <label className="block min-w-0 max-sm:col-span-2">
          <span className="text-xs font-medium text-ink-400">{t("Find an area")}</span>
          <input type="search" value={find} onChange={(event) => setFind(event.target.value)} autoComplete="off" className={`${FIELD} mt-1 border-line/10`} />
        </label>
        <Select wide label={t("Sort by")} value={order} onChange={setOrder} options={[{ key: "sales", label: t("Most sales") }, { key: "ready-low", label: t("Ready: lowest price") }, { key: "ready-high", label: t("Ready: highest price") }, { key: "off-plan-low", label: t("Off-plan: lowest price") }, { key: "off-plan-high", label: t("Off-plan: highest price") }]} />
      </div>
      <div className={`mt-4 hidden gap-x-4 pb-2 text-xs text-ink-500 sm:grid ${AREA_COLUMNS}`} aria-hidden><span>{t("Area")}</span><span>{t("Sales")}</span><span>{t("Ready")}</span><span>{t("Off-plan")}</span></div>
      <ul className="mt-3 divide-y divide-line/[0.06] border-t border-line/[0.06] sm:mt-0">{shown.map((row) => <li key={row.salesSlug}><AreaRow row={row} kind={kind} /></li>)}</ul>
      {shown.length === 0 && <p role="status" className="py-6 text-sm text-ink-400">{t("Nothing by that name")}</p>}
      <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
        {t("A dash means fewer than {count} sales. An area has a page of its own with at least {sales} sales in {buildings} or more projects. The others open their list of sales.", { count: LOW_SAMPLE_THRESHOLD, sales: COMMERCIAL_PAGE.sales, buildings: COMMERCIAL_PAGE.buildings })}
        {otherAreas > 0 && ` ${t("Not listed: {sales} in areas with fewer than {count}.", { sales: salesCount(otherSales), count: LOW_SAMPLE_THRESHOLD })}`}
        {" "}{t("A community inside a larger area is listed too, so a sale can count in both.")}
      </p>
    </section>
  );
}

/** All of Dubai's offices or shops, by area. */
export function CommercialKindView({ overview, meta }: { overview: CommercialOverview; meta: PageMeta | null }) {
  const language = getLanguage();
  const { kind, months } = overview;
  const other: CommercialKind = kind === "office" ? "shop" : "office";
  const chartTitle = kind === "office" ? t("Office sales by month") : t("Shop sales by month");
  return (
    <AreaShell path={(to) => commercialPath(KIND_SLUGS[kind], to)} meta={meta}>
      <Trail steps={[first()]} here={kindName(kind)} />
      <div className={TITLE_ROW}>
        <div className="min-w-0"><h1 className={H1}>{kind === "office" ? t("Dubai office prices by area") : t("Dubai shop prices by area")}</h1><p className={INTRO}>{summaryOf(overview)}</p></div>
        <CopyLink />
      </div>
      <SectionNav items={[["areas-heading", t("Areas")], ["sizes-heading", t("By size")], overview.trend !== null && ["trends", t("By year")], ["months-heading", t("By month")], overview.completions !== null && ["completions-heading", t("Unfinished projects")], ["how-heading", t("How these are counted")]]} />
      <Tiles page={overview} />
      <Areas overview={overview} />
      <ToolLink icon={ReceiptText} href={commercialSalesPath(language, kind)}>{kind === "office" ? t("See every office sale, with filters") : t("See every shop sale, with filters")}</ToolLink>
      <Sizes rows={overview.sizes} />
      <Trend page={overview} />
      <section className="card px-3 pt-5 pb-4 sm:px-6" aria-labelledby="months-heading">
        <div className="px-2"><h2 id="months-heading" className="flex items-center gap-2 section-title"><BarChart3 className="size-4 text-ink-500" aria-hidden />{chartTitle}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{t("Sales counts for recent months may rise as late registrations are added.")}</p></div>
        <div className="mt-4 min-h-72"><Suspense fallback={<div className="h-72" />}><MarketChart kind="sales" periods={months.map(({ month, ready, offPlan }) => ({ key: month, sales: ready + offPlan, offPlan, value: 0, mortgaged: 0 }))} name={monthShort} label={`${chartTitle}. ${months.map(({ month, ready, offPlan }) => `${monthShort(month)}: ${num(ready + offPlan)}`).join(", ")}`} /></Suspense></div>
      </section>
      {overview.completions && <CompletionsCard figures={overview.completions} title={kind === "office" ? t("Off-plan office sales in unfinished projects") : t("Off-plan shop sales in unfinished projects")} kind={kind} />}
      <Notes page={overview} />
      <ToolLink icon={ICONS[other]} href={commercialPath(KIND_SLUGS[other], language)}>{other === "office" ? t("See office prices by area") : t("See shop prices by area")}</ToolLink>
    </AreaShell>
  );
}

const SALE_COLUMNS = "sm:grid-cols-[6.5rem_minmax(0,1fr)_5.5rem_7.5rem_5rem]";

function Latest({ page }: { page: CommercialArea }) {
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="latest-heading">
      <h2 id="latest-heading" className="flex items-center gap-2 section-title"><ReceiptText className="size-4 text-ink-500" aria-hidden />{t("Latest sales")}</h2>
      <div className={`mt-4 hidden gap-x-4 pb-2 text-xs text-ink-500 sm:grid ${SALE_COLUMNS}`} aria-hidden><span>{t("Date")}</span><span>{t("Building or project")}</span><span className="text-end">{t("Size (sq ft)")}</span><span className="text-end">{t("Price")}</span><span className="text-end">{t("Per sq ft")}</span></div>
      <ul className="mt-3 divide-y divide-line/[0.06] border-t border-line/[0.06] text-sm tabular-nums sm:mt-0">
        {page.latest.map((sale) => (
          <li key={sale.id} className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 py-2.5 ${SALE_COLUMNS}`}>
            <span className="order-3 text-xs text-ink-500 sm:order-none sm:text-sm sm:text-ink-400">{dateShort(sale.date)}<span className="sm:hidden"> · {num(sale.size)} {t("sq ft")}</span></span>
            <span className="order-1 min-w-0 font-medium text-ink-100 sm:order-none">{sale.name ? <bdi>{sale.name}</bdi> : t("No project name")}<span className="block text-xs font-normal text-ink-500">{sale.offPlan ? t("Off-plan") : t("Ready")}</span></span>
            <span className="hidden text-end text-ink-300 sm:block">{num(sale.size)}</span>
            <span className="order-2 text-end font-semibold whitespace-nowrap text-gold-200 sm:order-none">{dirhams(sale.price)}</span>
            <span className="order-4 text-end text-xs text-ink-500 sm:order-none sm:text-sm sm:text-ink-300">{num(sale.psf)}<span className="sm:hidden">/{t("sq ft")}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The list of buildings starts with these. */
const FIRST_BUILDINGS = 12;

/** Offices or shops in one area. */
export function CommercialAreaView({ page, meta }: { page: CommercialArea; meta: PageMeta | null }) {
  const language = getLanguage();
  const { kind, buildings } = page;
  const [allBuildings, setAllBuildings] = useState(false);
  const slug = KIND_SLUGS[kind], other: CommercialKind = kind === "office" ? "shop" : "office";
  const [top] = buildings;
  const share = top ? Math.round((top.count / page.sales) * 100) : 0;
  const sales = (building?: string) => commercialSalesPath(language, kind, { area: page.slug, building: building ?? null });
  return (
    <AreaShell path={(to) => commercialPath(`${slug}/${page.slug}`, to)} meta={meta}>
      <Trail steps={[first(), [kindName(kind), commercialPath(slug, language)]]} here={page.name} />
      <div className={TITLE_ROW}>
        <div className="min-w-0">
          <h1 className={H1}>{pricesIn(kind, page.name)}{page.fullName && <span className="mt-1 block text-lg font-semibold tracking-normal text-ink-300 sm:text-2xl">{page.fullName}</span>}</h1>
          <p className={INTRO}>{summaryOf(page)}</p>
          {(page.official.length > 0 || page.subtitle) && <p className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-400"><MapPin className="mt-0.5 size-3.5 shrink-0 text-ink-500" aria-hidden />
            <span>{[page.official.length ? t("Official area: {area}", { area: page.official.join(t(", ")) }) : "", page.subtitle ?? ""].filter(Boolean).join(" · ").replace(/^m/, "M")}</span></p>}
        </div>
        <CopyLink />
      </div>
      <SectionNav items={[["main-heading", t("Overview")], ["buildings-heading", t("Buildings")], ["sizes-heading", t("By size")], page.charges !== null && ["charges-heading", t("Service charges")], page.onTheWay !== null && ["on-the-way-heading", t("Under construction")], page.trend !== null && ["trends", t("By year")], ["latest-heading", t("Latest sales")], ["how-heading", t("How these are counted")]]} />
      <Tiles page={page} />
      {top && share >= 50 && <p className="card flex items-start gap-2.5 border-gold-400/40 px-5 py-4 text-sm leading-relaxed text-ink-200 sm:px-7"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-gold-300" aria-hidden /><span>{t("{percent}% of these sales are in one project, {project}, so the figures mostly describe it.", { percent: Math.min(99, share), project: top.name })}</span></p>}
      <section className="card px-5 py-5 sm:px-7" aria-labelledby="buildings-heading">
        <h2 id="buildings-heading" className="flex items-center gap-2 section-title"><Building2 className="size-4 text-ink-500" aria-hidden />{t("Buildings and projects with the most sales")}</h2>
        <ol className="mt-3 grid sm:grid-cols-2 sm:gap-x-10">
          {(allBuildings ? buildings : buildings.slice(0, FIRST_BUILDINGS)).map((building) => (
            <li key={building.slug} className="border-t border-line/[0.06]">
              <a href={sales(building.slug)} className="focus-ring block rounded-lg hover:bg-line/[0.03]">
                <span className="flex w-full min-w-0 items-start justify-between gap-4 py-3">
                  <span className="min-w-0"><span className="block font-medium text-ink-100"><bdi>{building.name}</bdi></span><span className="block text-xs text-ink-500">{salesCount(building.count)} · {building.offPlan === building.count ? t("Off-plan") : building.offPlan === 0 ? t("Ready") : t("Off-plan and ready")}</span></span>
                  <ProjectPrices project={building} />
                </span>
              </a>
            </li>
          ))}
        </ol>
        {buildings.length > FIRST_BUILDINGS && <button type="button" onClick={() => setAllBuildings(!allBuildings)} aria-expanded={allBuildings} className="focus-ring mt-1 rounded py-2 text-sm font-semibold text-gulf-300 hover:text-gulf-400">{allBuildings ? t("Show fewer") : t("Show all {count}", { count: buildings.length })}</button>}
        <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{t("Sales here are in {count} buildings and projects. Choose one to see each sale.", { count: num(page.buildingCount) })}</p>
      </section>
      <Sizes rows={page.sizes} />
      {page.charges && <CommercialChargesCard charges={page.charges} kind={kind} />}
      {page.onTheWay && <OnTheWayCard figures={page.onTheWay} wait={null} kind={kind} link={sales} />}
      <Trend page={page} />
      <Latest page={page} />
      <ToolLink icon={ReceiptText} href={sales()}>{t("See every sale here, with filters")}</ToolLink>
      <Notes page={page} area={page.slug} />
      {page.other && <ToolLink icon={ICONS[other]} href={commercialPath(`${KIND_SLUGS[other]}/${page.other}`, language)}>{pricesIn(other, page.name)}</ToolLink>}
      {page.homes && <ToolLink icon={Tag} href={areaPath(page.homes, language)}>{t("Home prices in {place}", { place: page.name })}</ToolLink>}
      <section aria-labelledby="near-heading">
        <h2 id="near-heading" className="section-title">{t("Other areas")}</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {page.near.map((area) => <li key={area.slug}><a href={commercialPath(`${slug}/${area.slug}`, language)} className={chip}>{area.name}</a></li>)}
          <li><a href={commercialPath(slug, language)} className={`${chip} font-semibold text-gulf-300`}>{t("All areas")}</a></li>
        </ul>
      </section>
    </AreaShell>
  );
}
