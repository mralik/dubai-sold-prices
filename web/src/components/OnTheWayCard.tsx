import { Construction } from "lucide-react";
import type { OnTheWayFigures } from "../../../server/homesOnTheWay";
import { buildingPath } from "../areaRoute";
import { num, salesCount } from "../format";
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

/** Off-plan sales in projects that aren't handed over yet. `wait` is the usual time from first sale to handover, in years. */
export function OnTheWayCard({ figures, wait }: { figures: OnTheWayFigures; wait: number | null }) {
  const { theme } = useTheme();
  const rows = launchRows(figures.launches);
  const most = Math.max(...rows.map((row) => row.sales));
  const one = figures.projects === 1;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="on-the-way-heading">
      <h2 id="on-the-way-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-100"><Construction className="size-4 text-ink-500" aria-hidden />{t("Homes on the way")}</h2>
      <p className="mt-3 font-display text-2xl font-bold tracking-tight text-gold-200 tabular-nums">{num(figures.sales)}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-300">{one ? t("off-plan sales here, in 1 project that isn't handed over yet.") : t("off-plan sales here, in {projects} projects that aren't handed over yet.", { projects: num(figures.projects) })}</p>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-300">
        {figures.rented !== null && `${t("For scale, {count} yearly rent contracts started here in the last 12 months.", { count: num(figures.rented) })} `}
        {t("As these homes finish, more will be for rent and for sale here. That can make it harder to find a tenant or a buyer.")}
      </p>
      <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-10">
        <div>
          <h3 className="text-xs font-medium text-ink-400">{t("By the year the project was first sold")}</h3>
          <ul className="mt-2 space-y-1.5">
            {rows.map(({ label, sales }) => (
              <li key={label} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-xs tabular-nums">
                <span className="text-ink-300">{label}</span>
                <span className="block h-3" aria-hidden><span className="block h-full rounded-e" style={{ width: `${Math.max(1, (sales / most) * 100)}%`, background: LINE_COLORS[theme][0] }} /></span>
                <span className="text-end font-semibold text-ink-100">{num(sales)}</span>
              </li>
            ))}
          </ul>
          {wait !== null && <p className="mt-3 text-xs leading-relaxed text-ink-400">{t("Finished projects across Dubai took about {years} years from first sale to handover.", { years: wait.toFixed(1) })}</p>}
        </div>
        <div>
          <h3 className="text-xs font-medium text-ink-400">{one ? t("The project") : t("The largest projects")}</h3>
          <ol className="mt-1 divide-y divide-line/[0.06]">
            {figures.top.map(({ name, sales, launch, page }) => (
              <li key={name} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                {page ? <a href={buildingPath(page, getLanguage())} className="focus-ring min-w-0 rounded font-medium text-gulf-300 hover:text-gulf-400"><bdi>{name}</bdi></a> : <span className="min-w-0 font-medium text-ink-100"><bdi>{name}</bdi></span>}
                <span className="shrink-0 text-xs text-ink-400 tabular-nums">{t("{sales}, since {year}", { sales: salesCount(sales), year: launch })}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{t("The records don't give handover dates, so a project counts as finished after 5 ready sales or 5 rent contracts. A home sold twice counts twice. Projects with no off-plan sale in two years are left out, as they may have stopped.")}</p>
    </section>
  );
}
