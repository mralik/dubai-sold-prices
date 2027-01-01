import { Construction } from "lucide-react";
import type { CommercialKind } from "../../../server/commercial";
import type { CityCompletions } from "../../../server/homesOnTheWay";
import { PROJECT_SOURCE_URL } from "../dataSource";
import { dateShort, num, salesCount } from "../format";
import { t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { useTheme } from "../theme";
import { endRows, soldTwice } from "./OnTheWayCard";
import { SOURCE_LINK } from "./ServiceChargeCard";

/** The single year with the most sales planned to be completed, however the rows are grouped. */
export function busiestYear({ planned, projectEnds }: CityCompletions): { year: number; sales: number; projects: number } | null {
  const years = planned.ends.flatMap(({ year, sales }) => (typeof year === "number" ? [{ year, sales, projects: projectEnds.find((item) => item.year === year)?.sales ?? 0 }] : []));
  return years.length < 2 ? null : years.reduce((best, item) => (item.sales > best.sales ? item : best));
}

/** On the market page, and for all offices or shops: off-plan sales in unfinished projects, by planned completion year. */
export function CompletionsCard({ figures, title, kind }: { figures: CityCompletions; title: string; kind?: CommercialKind }) {
  const { theme } = useTheme();
  const { planned, projectEnds, sales, projects } = figures;
  const counts = endRows({ ...planned, ends: projectEnds });
  const rows = endRows(planned).map((row, i) => ({ ...row, projects: counts[i]!.sales }));
  const most = Math.max(...rows.map((row) => row.sales));
  const busiest = busiestYear(figures);
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="completions-heading">
      <h2 id="completions-heading" className="flex items-center gap-2 section-title"><Construction className="size-4 shrink-0 text-ink-500" aria-hidden />{title}</h2>
      <p className="mt-3 key-figure">{num(sales)}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-300">{t("off-plan sales across Dubai, in {projects} projects that aren't finished yet.", { projects: num(projects) })}</p>
      {busiest && <p className="mt-3 text-base text-ink-200">{t("The largest number is planned for {year}: {sales} in {projects} projects.", { year: busiest.year, sales: salesCount(busiest.sales), projects: num(busiest.projects) })}</p>}
      <h3 className="mt-5 text-xs font-medium text-ink-400">{t("Off-plan sales by planned completion year")}</h3>
      <ul className="mt-3 space-y-3.5">
        {rows.map((row) => (
          <li key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 text-sm tabular-nums sm:grid-cols-[9.5rem_minmax(0,1fr)_14rem]">
            <span className="text-ink-300">{row.label}</span>
            <span className="order-3 col-span-2 block h-2.5 overflow-hidden rounded-full bg-line/[0.06] sm:order-none sm:col-span-1" aria-hidden><span className="block h-full rounded-full" style={{ width: `${Math.max(1, (row.sales / most) * 100)}%`, background: LINE_COLORS[theme][0] }} /></span>
            <span className="text-end text-ink-100">{row.projects === 1 ? t("{sales} · 1 project", { sales: salesCount(row.sales) }) : t("{sales} · {projects} projects", { sales: salesCount(row.sales), projects: num(row.projects) })}</span>
          </li>
        ))}
      </ul>
      {planned.middle !== null && <p className="mt-4 text-sm leading-relaxed text-ink-300">{planned.middle < 1 ? t("Median construction progress: less than 1%.") : t("Median construction progress: {percent}%.", { percent: planned.middle })} {planned.registered < projects && t("Based on {count} of {projects} projects with official data.", { count: num(planned.registered), projects: num(projects) })}</p>}
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{kind ? t("Units that haven't been sold yet aren't counted, so more than this may be finished.") : t("Homes that haven't been sold yet aren't counted, so more homes than this may be finished.")} {t("Status, progress and planned end dates are official, from the Dubai Land Department's")} <a href={PROJECT_SOURCE_URL} target="_blank" rel="noopener" className={SOURCE_LINK}>{t("project register")}</a> {t("of {date}. Planned dates often change, so they don't promise a handover date.", { date: dateShort(planned.asOf) })} {soldTwice(kind)}</p>
    </section>
  );
}
