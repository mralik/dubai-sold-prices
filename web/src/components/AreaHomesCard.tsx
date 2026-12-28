import { DoorOpen } from "lucide-react";
import { MIN_AREA_HOMES, type AreaHomesFigures, type BedroomCounts } from "../../../server/homeCounts";
import { BUILDINGS_SOURCE_URL, PROJECT_SOURCE_URL, UNITS_SOURCE_URL } from "../dataSource";
import { dateShort, num, roomsLabel, salesCount } from "../format";
import { t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { useTheme } from "../theme";
import { BEDROOMS } from "./HomesCard";
import { SOURCE_LINK } from "./ServiceChargeCard";

const sum = (counts: BedroomCounts) => counts.reduce((total, count) => total + count, 0);

/** An area's homes now, the ones being built, and how often its apartments sell. */
export function AreaHomesCard({ homes, selling = null }: { homes: AreaHomesFigures; /** Projects in the card about homes on the way, which counts sales. */ selling?: number | null }) {
  const { theme } = useTheme();
  const [now, building] = [sum(homes.now), sum(homes.building)];
  const most = Math.max(...homes.now, ...homes.building);
  // What the unfinished homes would add. A handful of finished homes is no base for it.
  const added = building / now;
  const growth = building === 0 || now < MIN_AREA_HOMES ? null
    : added < 0.01 ? t("If all are finished, they'd add under 1% to the homes here now.")
    : added < 2 ? t("If all are finished, they'd add {percent}% to the homes here now.", { percent: Math.round(added * 100) })
    : t("If all are finished, they'd add {times} times the homes here now.", { times: added.toFixed(1) });
  const kinds = [["now", t("Homes now"), LINE_COLORS[theme][0]], ...(building > 0 ? [["building", t("Being built"), LINE_COLORS[theme][1]] as const] : [])] as const;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="stock-heading">
      <h2 id="stock-heading" className="flex items-center gap-2 section-title"><DoorOpen className="size-4 text-ink-500" aria-hidden />{t("Number of homes")}</h2>
      <div className="mt-3 grid gap-5 sm:grid-cols-3 sm:gap-8">
        <div>
          <p className="text-xs font-medium text-ink-400">{t("Homes now")}</p>
          <p className="mt-1 key-figure">{num(now)}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-300">{t("Finished apartments, villas and townhouses.")}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-ink-400">{t("Being built")}</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink-100">{num(building)}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-300">{homes.projects === 0 ? t("No unfinished project here sold a home off-plan in the last two years.") : homes.projects === 1 ? t("In 1 project that isn't finished yet.") : t("In {projects} projects that aren't finished yet.", { projects: num(homes.projects) })}{growth && ` ${growth}`}</p>
        </div>
        {homes.per100 !== null && (
          <div>
            <p className="text-xs font-medium text-ink-400">{t("Sales per 100 apartments, last 12 months")}</p>
            <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink-100">{homes.per100.toFixed(1)}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-300">{t("From {sales} across {homes} apartments, in projects finished at least two years ago. Across Dubai it's {dubai}.", { sales: salesCount(homes.sold), homes: num(homes.settled), dubai: homes.dubai.toFixed(1) })}</p>
          </div>
        )}
      </div>
      <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="text-xs font-medium text-ink-400">{t("By bedrooms")}</h3>
        {kinds.length > 1 && <ul className="flex gap-4 text-xs text-ink-300" aria-hidden>{kinds.map(([kind, name, color]) => <li key={kind} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: color }} />{name}</li>)}</ul>}
      </div>
      <ul className="mt-3 space-y-3">
        {BEDROOMS.map((beds, i) => homes.now[i]! + homes.building[i]! > 0 && (
          <li key={beds} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3 max-[359px]:grid-cols-1 max-[359px]:gap-1 text-sm tabular-nums">
            <span className="text-ink-300">{beds === "unknown" ? t("Not given") : roomsLabel(beds)}</span>
            <div className="space-y-1">
              {kinds.map(([kind, name, color]) => (
                <div key={kind} className="grid grid-cols-[minmax(0,1fr)_4rem] items-center gap-3">
                  <span className="block h-2.5 overflow-hidden rounded-full bg-line/[0.06]" aria-hidden>{homes[kind][i]! > 0 && <span className="block h-full rounded-full" style={{ width: `${Math.max(1, (homes[kind][i]! / most) * 100)}%`, background: color }} />}</span>
                  <span className="text-end text-ink-100"><span className="sr-only">{name}: </span>{num(homes[kind][i]!)}</span>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
        {t("Counted from the Dubai Land Department's")} <a href={UNITS_SOURCE_URL} target="_blank" rel="noopener" className={SOURCE_LINK}>{t("list of units")}</a> {t("and")} <a href={BUILDINGS_SOURCE_URL} target="_blank" rel="noopener" className={SOURCE_LINK}>{t("list of buildings")}</a> {t("of {date}. Some homes may be missing from the lists.", { date: dateShort(homes.asOf) })} {t("Its")} <a href={PROJECT_SOURCE_URL} target="_blank" rel="noopener" className={SOURCE_LINK}>{t("project register")}</a> {t("says which projects are finished.")} {t("Each home counts once here, while the sales on this page count a home again each time it's sold. Hotel apartments and staff housing aren't counted, nor are projects with no off-plan sale in two years, as they may have stopped.")}
        {selling !== null && selling !== homes.projects && ` ${t("The section on homes on the way counts unfinished projects from the sales records instead, so its total is different: {projects}.", { projects: num(selling) })}`}
        {homes.per100 !== null && ` ${t("Sales per 100 leaves out villas, because their resales are often recorded as sales of land.")}`}
      </p>
    </section>
  );
}
