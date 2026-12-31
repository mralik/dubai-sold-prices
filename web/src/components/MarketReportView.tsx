import { ArrowDownRight, ArrowUpRight, BarChart3, Building2, CalendarRange, ChevronRight, Coins, Download, Info, Landmark, Map as MapIcon, MapPin, Share2, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { CHANGE_ROWS, MIN_CHANGE, MIN_CHANGE_SALES } from "../../../server/thresholds";
import type { Report, ReportArea, ReportRow } from "../../../server/reports";
import type { PageMeta } from "../api";
import { areaPath, buildingPath, mapPath, marketPath, reportsPath } from "../areaRoute";
import { dateShort, monthLong, num, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { against, billions, mortgageShare, offPlanShare, priceLine, quarterName, yearLine, type MarketPeriod } from "../market";
import { headline, reportCard, reportMonth, yearTotals } from "../marketReport";
import { AreaShell, CopyLink, Crumbs, TITLE_ROW, ToolLink } from "./AreaView";
import { BusinessCard } from "./BusinessCard";

const H1 = "text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl";
const LINK = "focus-ring rounded font-semibold text-gulf-300 hover:text-gulf-400";
const NOTE = "mt-3 text-xs leading-relaxed text-ink-500";
const percent = (value: number) => `${Math.round(value)}%`;

function Card({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="flex items-center gap-2 section-title"><Icon className="size-4 shrink-0 text-ink-500" aria-hidden />{title}</h2>
      {children}
    </section>
  );
}

function Name({ name, subtitle, href }: { name: string; subtitle?: string | null; href: string | null }) {
  return (
    <>
      {href ? <a href={href} className={`${LINK} break-words`}><bdi>{name}</bdi></a> : <span className="font-semibold break-words text-ink-100"><bdi>{name}</bdi></span>}
      {subtitle && <span className="block text-xs text-ink-500"><bdi>{subtitle}</bdi></span>}
    </>
  );
}

/** Areas with their sales in two periods. */
function AreaTable({ rows, now, before }: { rows: ReportArea[]; now: string; before: string }) {
  const language = getLanguage();
  const head = "py-2 text-end font-medium";
  return (
    <table className="mt-3 w-full text-sm tabular-nums">
      <thead className="text-xs text-ink-500"><tr><th scope="col" className="py-2 pe-3 text-start font-medium">{t("Area")}</th><th scope="col" className={head}>{now}</th><th scope="col" className={`${head} ps-3`}>{before}</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name} className="border-t border-line/[0.06] align-top">
            <th scope="row" className="py-2.5 pe-3 text-start font-normal"><Name {...row} href={row.page && areaPath(row.page, language)} /></th>
            <td className="py-2.5 text-end font-semibold text-ink-100">{num(row.sales)}</td>
            <td className="py-2.5 ps-3 text-end text-ink-400">{num(row.before)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Changes({ title, icon: Icon, rows }: { title: string; icon: LucideIcon; rows: ReportArea[] }) {
  const language = getLanguage();
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-200"><Icon className="size-4 text-ink-500 rtl:-scale-x-100" aria-hidden />{title}</h3>
      <ul className="mt-2">
        {rows.map((row) => (
          <li key={row.name} className="border-t border-line/[0.06] py-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0"><Name name={row.name} href={row.page && areaPath(row.page, language)} /></span>
              <span className="shrink-0 text-ink-300 tabular-nums">{t("{before} to {now}", { before: num(row.before), now: num(row.sales) })}</span>
            </div>
            {row.cause && <p className="mt-0.5 text-xs leading-relaxed break-words text-ink-500">{t("Mostly {project}, from {before} to {now}", { project: row.cause.name, before: num(row.cause.before), now: num(row.cause.sales) })}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One month: what sold, where, and against the month and the year before. */
export function MarketReportView({ report, meta }: { report: Report; meta: PageMeta | null }) {
  const language = getLanguage();
  const { months, now, before, yearAgo } = reportMonth(report.market);
  const month = monthLong(report.month), monthBefore = before ? monthLong(before.month) : "";
  const count = (field: "sales" | "value") => [yearAgo, before].flatMap((other) => (other ? [against(now[field], other[field], other.month, field === "sales" ? "count" : "value")] : []));
  const share = (of: (period: Omit<MarketPeriod, "key">) => number) => [yearAgo, before].flatMap((other) => (other ? [t("{value} in {month}", { value: percent(of(other)), month: monthLong(other.month) })] : []));
  const tiles = [
    { icon: BarChart3, label: t("Homes sold"), value: num(now.sales), hints: count("sales") },
    { icon: Coins, label: t("Total value"), value: billions(now.value), hints: count("value") },
    { icon: Building2, label: t("Off-plan share"), value: percent(offPlanShare(now)), hints: share(offPlanShare) },
    { icon: Landmark, label: t("Est. mortgage share"), value: percent(mortgageShare(now)), hints: [...share(mortgageShare), t("Ready homes only")] },
  ];
  const lines = ([["apartments", t("Apartments")], ["villas", t("Villas and townhouses")]] as const).flatMap(([kind, name]) => { const line = priceLine(report.prices[kind], name); return line ? [line] : []; });
  const quarter = report.prices.apartments.at(-1)?.quarter;
  // A quarter ends in March, June, September or December.
  const partial = quarter && Number(report.month.slice(5)) % 3 !== 0;
  const years = yearTotals(report.market), soFar = years ? null : yearLine(months);
  const card = reportCard(report);
  const turn = [[report.previous, t("Previous report")], [report.next, t("Next report")]] as const;

  return (
    <AreaShell path={(to) => reportsPath(report.slug, to)} meta={meta}>
      <Crumbs section="reports" name={month} />
      <div className={TITLE_ROW}>
        <div>
          <h1 className={H1}>{t("Dubai property market report, {month}", { month })}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{headline(report.market)}{soFar && ` ${soFar}`}</p>
          <p className="mt-2 text-xs text-ink-500">{t("Figures from the official records of {date}.", { date: dateShort(report.asOf) })}</p>
        </div>
        <CopyLink />
      </div>

      <section aria-labelledby="month-heading">
        <h2 id="month-heading" className="mb-3 section-title">{t("The month in figures")}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map(({ icon: Icon, label, value, hints }) => (
            <div key={label} className="card row-span-3 grid grid-rows-subgrid gap-0 px-4 py-4 sm:px-5">
              <p className="flex items-start gap-2 text-xs font-medium text-ink-400"><Icon className="mt-px size-3.5 shrink-0 text-ink-500" aria-hidden />{label}</p>
              <p className="mt-2 key-figure">{value}</p>
              <div className="mt-1 space-y-1 text-xs leading-relaxed text-ink-400">{hints.map((hint) => <p key={hint}>{hint}</p>)}</div>
            </div>
          ))}
        </div>
      </section>

      {years && (
        <Card id="year" icon={CalendarRange} title={t("The whole of {year}", { year: years.now.key })}>
          <table className="mt-3 w-full text-sm tabular-nums">
            <thead className="text-xs text-ink-500"><tr><td />{[years.now.key, years.before.key].map((year) => <th key={year} scope="col" className="py-2 ps-3 text-end font-medium">{year}</th>)}</tr></thead>
            <tbody>
              {([[t("Homes sold"), (year) => num(year.sales)], [t("Total value"), (year) => billions(year.value)], [t("Off-plan share"), (year) => percent(offPlanShare(year))], [t("Est. mortgage share"), (year) => percent(mortgageShare(year))]] as [string, (year: MarketPeriod) => string][]).map(([label, of]) => (
                <tr key={label} className="border-t border-line/[0.06]"><th scope="row" className="py-2.5 text-start font-medium text-ink-200">{label}</th><td className="py-2.5 ps-3 text-end font-semibold text-ink-100">{of(years.now)}</td><td className="py-2.5 ps-3 text-end text-ink-400">{of(years.before)}</td></tr>
              ))}
            </tbody>
          </table>
          {report.year && <><h3 className="mt-5 text-sm font-semibold text-ink-200">{t("Areas with the most sales in {year}", { year: years.now.key })}</h3><AreaTable rows={report.year} now={years.now.key} before={years.before.key} /></>}
        </Card>
      )}

      {lines.length > 0 && quarter && (
        <Card id="prices" icon={TrendingUp} title={t("Prices of ready homes, {quarter}", { quarter: quarterName(quarter) })}>
          <ul className="mt-2 space-y-1 text-sm leading-relaxed text-ink-300">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
          <p className={NOTE}>{t("Change in price per sq ft. Each project is compared only with itself, so a month with more expensive homes doesn't look like a price rise.")}{partial && ` ${t("{period} is not a full quarter yet at the end of {month}.", { period: quarterName(quarter), month })}`}</p>
        </Card>
      )}

      <Card id="areas" icon={MapPin} title={t("Areas with the most sales")}>
        <AreaTable rows={report.busiest} now={month} before={monthBefore} />
        <p className={NOTE}>{t("Homes were sold in {count} official areas in {month}.", { count: num(report.areas), month })}</p>
      </Card>

      {report.more.length + report.fewer.length > 0 && (
        <Card id="changes" icon={BarChart3} title={t("Biggest changes in sales since {month}", { month: monthBefore })}>
          <div className="mt-4 grid gap-6 md:grid-cols-2"><Changes title={t("More sales")} icon={ArrowUpRight} rows={report.more} /><Changes title={t("Fewer sales")} icon={ArrowDownRight} rows={report.fewer} /></div>
          <p className={NOTE}>{t("Up to {rows} areas each way, with at least {sales} sales in one of the two months and a change of {percent}% or more. A project is named when it makes up at least half of the change. One new project can add many sales in a month.", { rows: CHANGE_ROWS, sales: MIN_CHANGE_SALES, percent: MIN_CHANGE * 100 })}</p>
        </Card>
      )}

      <Card id="projects" icon={Building2} title={t("Projects with the most sales")}>
        <ol className="mt-3">
          {report.projects.map((project) => (
            <li key={`${project.name}-${project.subtitle}`} className="flex items-baseline justify-between gap-3 border-t border-line/[0.06] py-2.5 text-sm">
              <span className="min-w-0"><Name {...project} href={project.page && buildingPath(project.page, language)} /></span>
              <span className="shrink-0 text-end tabular-nums"><span className="font-semibold text-ink-100">{salesCount(project.sales)}</span><span className="block text-xs text-ink-500">{project.offPlan === project.sales ? t("All off-plan") : project.offPlan === 0 ? t("All ready") : t("{percent}% off-plan", { percent: Math.min(99, Math.max(1, Math.round((project.offPlan / project.sales) * 100))) })}</span></span>
            </li>
          ))}
        </ol>
        <p className={NOTE}>{t("These are registered sales, not homes left or the share of a project sold. Sales without a project name aren't listed.")}</p>
      </Card>

      {report.picture && (
        <Card id="share" icon={Share2} title={t("Share this report")}>
          <img src={report.picture} alt={card.alt} width={1200} height={630} loading="lazy" className="mt-4 h-auto w-full max-w-xl rounded-xl border border-line/10" />
          <a href={report.picture} download={`sold-in-dubai-${report.slug}.jpg`} className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-gulf-400/40 bg-gulf-400/10 px-4 py-2 text-sm font-semibold text-gulf-300 hover:bg-gulf-400/20"><Download className="size-4" aria-hidden />{t("Save the picture")}</a>
        </Card>
      )}

      <Card id="how" icon={Info} title={t("How these are counted")}>
        <ul className="mt-3 max-w-3xl list-disc space-y-2 ps-5 text-sm leading-relaxed text-ink-300">
          <li>{t("Homes are apartments, villas and townhouses. Land, offices and shops aren't counted, and unusually low prices are left out.")}</li>
          <li>{t("A ready home counts as mortgaged when a mortgage was registered the same day for a home of the same size in the same building or project. The records don't link the two, so it's an estimate.")}</li>
          <li>{t("The other buyers didn't all pay cash. Some loans are registered later or in another way.")}</li>
          <li>{t("This report is worked out again when new records arrive, so a figure can change a little when a sale is added or corrected.")}</li>
          <li>{t("It has no prices for single areas, because one month has too few sales in most of them.")}</li>
          <li>{t("These are past sales, not a forecast.")}</li>
        </ul>
      </Card>
      <ToolLink icon={TrendingUp} href={marketPath(language)}>{t("See every month, and upcoming completions")}</ToolLink>
      <ToolLink icon={MapIcon} href={mapPath(language)}>{t("See prices, rents and yields by area on the map")}</ToolLink>
      <nav aria-label={t("Reports")} className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {turn.map(([link, label]) => link && <a key={link.slug} href={reportsPath(link.slug, language)} className={`${LINK} tap`}>{label}: {monthLong(link.month)}</a>)}
        <a href={reportsPath(null, language)} className={`${LINK} tap`}>{t("All reports")}</a>
      </nav>
      <BusinessCard />
    </AreaShell>
  );
}

/** Every report, the newest first. */
export function MarketReportListView({ reports, meta }: { reports: ReportRow[]; meta: PageMeta | null }) {
  const language = getLanguage();
  return (
    <AreaShell path={(to) => reportsPath(null, to)} meta={meta}>
      <Crumbs section="reports" />
      <div>
        <h1 className={H1}>{t("Dubai property market reports")}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("One short report a month: how many homes sold, where, and how that compares with the month and the year before.")}</p>
      </div>
      {reports.length === 0 ? <p className="card px-5 py-5 text-sm text-ink-300 sm:px-7">{t("There are no reports yet.")}</p> : (
        <ul className="space-y-3">
          {reports.map(({ month, slug, market }) => (
            <li key={slug}>
              <a href={reportsPath(slug, language)} className="card focus-ring flex items-center justify-between gap-4 px-5 py-4 hover:border-gulf-400/40 sm:px-7">
                <span><span className="block text-base font-semibold text-gulf-300">{monthLong(month)}</span><span className="mt-1 block text-sm leading-relaxed text-ink-400">{headline(market)}</span></span>
                <ChevronRight className="size-4 shrink-0 text-ink-500 rtl:-scale-x-100" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
      <ToolLink icon={TrendingUp} href={marketPath(language)}>{t("See the whole market")}</ToolLink>
    </AreaShell>
  );
}
