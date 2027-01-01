import { Construction } from "lucide-react";
import type { CommercialKind } from "../../../server/commercial";
import type { OnTheWayFigures } from "../../../server/homesOnTheWay";
import { buildingPath } from "../areaRoute";
import { PROJECT_SOURCE_URL } from "../dataSource";
import { dateShort, monthMedium, num, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { useTheme } from "../theme";

/** Years shown one by one. Older launches share a row. */
const YEARS = 5;

export function launchRows(launches: OnTheWayFigures["launches"]): { label: string; sales: number }[] {
  const first = launches.at(-1)!.year - YEARS + 1;
  const older = launches.filter(({ year }) => year < first).reduce((sum, { sales }) => sum + sales, 0);
  return [...(older ? [{ label: t("Before {year}", { year: first }), sales: older }] : []), ...launches.filter(({ year }) => year >= first).map(({ year, sales }) => ({ label: String(year), sales }))];
}

/** The year of the register and the three after it are shown one by one. Later ones share a row. */
export function endRows({ asOf, ends }: NonNullable<OnTheWayFigures["planned"]>): { label: string; sales: number }[] {
  const current = Number(asOf.slice(0, 4));
  const last = current + 4;
  // The rest of the register's own year, which may be over by now: "Dec 2026" or "Jul 2026 – Dec 2026".
  const [from, to] = [monthMedium(asOf.slice(0, 7)), monthMedium(`${current}-12`)];
  const rest = from === to ? to : `${from} – ${to}`;
  const later = ends.reduce((sum, { year, sales }) => sum + (typeof year === "number" && year >= last ? sales : 0), 0);
  const labels = { past: t("Date has passed"), none: t("No date given") };
  const rows = ends.filter(({ year }) => typeof year !== "number" || year < last).map(({ year, sales }) => ({ label: typeof year !== "number" ? labels[year] : year === current ? rest : String(year), sales }));
  if (later) rows.splice(ends.at(-1)!.year === "none" ? -1 : rows.length, 0, { label: t("{year} or later", { year: last }), sales: later });
  return rows;
}

/** A sale is one registration, whatever was sold. */
export const soldTwice = (kind?: CommercialKind) => (kind ? t("A unit sold twice counts twice. Projects with no off-plan sale in two years are left out, as they may have stopped.") : t("A home sold twice counts twice. Projects with no off-plan sale in two years are left out, as they may have stopped."));

/** Off-plan sales in projects that aren't finished yet. `wait` is the usual time from first sale to handover, in years. Offices and shops have a `kind`, and a `link` to their own pages. */
export function OnTheWayCard({ figures, wait, kind, link = (page) => buildingPath(page, getLanguage()) }: { figures: OnTheWayFigures; wait: number | null; kind?: CommercialKind; link?: (page: string) => string }) {
  const { theme } = useTheme();
  const { planned } = figures;
  const rows = planned ? endRows(planned) : launchRows(figures.launches);
  const most = Math.max(...rows.map((row) => row.sales));
  const one = figures.projects === 1;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="on-the-way-heading">
      <h2 id="on-the-way-heading" className="flex items-center gap-2 section-title"><Construction className="size-4 text-ink-500" aria-hidden />{kind === "office" ? t("Offices on the way") : kind === "shop" ? t("Shops on the way") : t("Homes on the way")}</h2>
      <p className="mt-3 key-figure">{num(figures.sales)}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-300">{one ? t("off-plan sales here, in 1 project that isn't finished yet.") : t("off-plan sales here, in {projects} projects that aren't finished yet.", { projects: num(figures.projects) })}</p>
      {planned !== null && planned.middle !== null && (
        <p className="mt-1 text-sm leading-relaxed text-ink-300">{planned.middle < 1 ? t("Median construction progress: less than 1%.") : t("Median construction progress: {percent}%.", { percent: planned.middle })} {planned.registered < figures.projects && t("Based on {count} of {projects} projects with official data.", { count: num(planned.registered), projects: num(figures.projects) })}</p>
      )}
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-300">
        {figures.rented !== null && `${t("For scale, {count} yearly rent contracts started here in the last 12 months.", { count: num(figures.rented) })} `}
        {kind ? `${t("Sales are counted since each project was first sold.")} ${t("Progress is for the whole project, which can have homes in it too.")}` : t("As these homes finish, more may come up for rent and for sale here. Completion dates and the market can change.")}
      </p>
      <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-10">
        <div>
          <h3 className="text-xs font-medium text-ink-400">{planned ? t("Off-plan sales by planned completion year") : t("By the year the project was first sold")}</h3>
          <ul className="mt-2 space-y-1.5">
            {rows.map(({ label, sales }) => (
              <li key={label} className="grid grid-cols-[6.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 max-[359px]:grid-cols-[minmax(0,1fr)_auto] max-[359px]:gap-y-1 text-xs tabular-nums">
                <span className="text-ink-300">{label}</span>
                <span className="block h-3 max-[359px]:order-3 max-[359px]:col-span-2" aria-hidden><span className="block h-full rounded-e" style={{ width: `${Math.max(1, (sales / most) * 100)}%`, background: LINE_COLORS[theme][0] }} /></span>
                <span className="text-end font-semibold text-ink-100">{num(sales)}</span>
              </li>
            ))}
          </ul>
          {wait !== null && <p className="mt-3 text-xs leading-relaxed text-ink-400">{t("Finished projects across Dubai took about {years} years from first sale to handover.", { years: wait.toFixed(1) })}</p>}
        </div>
        <div>
          <h3 className="text-xs font-medium text-ink-400">{one ? t("The project") : t("The largest projects")}</h3>
          <ol className="mt-1 divide-y divide-line/[0.06]">
            {figures.top.map(({ name, sales, launch, progress, planned: end, page }) => (
              <li key={name} className="py-2 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                {page ? <a href={link(page)} className="focus-ring min-w-0 rounded font-medium text-gulf-300 hover:text-gulf-400"><bdi>{name}</bdi></a> : <span className="min-w-0 font-medium text-ink-100"><bdi>{name}</bdi></span>}
                <span className="shrink-0 text-xs text-ink-400 tabular-nums">{t("{sales}, since {year}", { sales: salesCount(sales), year: launch })}</span>
                </div>
                {(progress !== null || end !== null) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-300 tabular-nums">
                    {progress !== null && <span className="flex items-center gap-2"><span className="block h-1.5 w-16 overflow-hidden rounded-full bg-line/10" aria-hidden><span className="block h-full rounded-full" style={{ width: `${progress}%`, background: LINE_COLORS[theme][0] }} /></span>{progress < 1 ? t("Less than 1% complete") : t("{percent}% complete", { percent: progress })}</span>}
                    {end !== null && <span className="text-ink-400">{planned !== null && end < planned.asOf.slice(0, 7) ? t("Planned end: {month} (date has passed)", { month: monthMedium(end) }) : t("Planned end: {month}", { month: monthMedium(end) })}</span>}
                  </div>
                )}
              </li>
            ))}
          </ol>
          {kind && figures.top.some(({ page }) => page) && <p className="mt-2 text-xs leading-relaxed text-ink-400">{t("Totals can include earlier sales. A project's link shows only its sales from the last 12 months.")}</p>}
        </div>
      </div>
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{planned ? (
        <>{t("Status, progress and planned end dates are official, from the Dubai Land Department's")} <a href={PROJECT_SOURCE_URL} target="_blank" rel="noopener" className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 hover:text-gold-400">{t("project register")}</a> {t("of {date}. Planned dates often change, so they don't promise a handover date.", { date: dateShort(planned.asOf) })} {planned.registered < figures.projects && `${t("Projects that aren't in the register are judged from their ready sales and rents.")} `}{soldTwice(kind)}</>
      ) : t("The records don't give handover dates, so a project counts as finished after 5 ready sales or 5 rent contracts. A home sold twice counts twice. Projects with no off-plan sale in two years are left out, as they may have stopped.")}</p>
    </section>
  );
}
