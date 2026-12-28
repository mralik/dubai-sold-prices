import { DoorOpen } from "lucide-react";
import type { BuildingPage } from "../../../server/buildingPages";
import { MIN_HOMES, totalHomes, type BedroomCounts } from "../../../server/homeCounts";
import { BUILDINGS_SOURCE_URL, UNITS_SOURCE_URL } from "../dataSource";
import { dateShort, num, roomsLabel, salesCount } from "../format";
import { t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { useTheme } from "../theme";
import { SOURCE_LINK } from "./ServiceChargeCard";

export const BEDROOMS = ["studio", "1", "2", "3", "4", "5+", "unknown"];

/** "36%", or "Under 1%". */
const shareOf = (count: number, all: number): string => (count / all < 0.01 ? t("Under 1%") : `${Math.round((count / all) * 100)}%`);

function Bedrooms({ counts, all, most }: { counts: BedroomCounts; all: number; most: number }) {
  const { theme } = useTheme();
  return (
    <ul className="mt-3 space-y-2.5">
      {counts.map((count, i) => count > 0 && (
        <li key={BEDROOMS[i]} className="grid grid-cols-[6.5rem_minmax(0,1fr)_6.5rem] items-center gap-3 max-[399px]:grid-cols-[minmax(0,1fr)_auto] max-[399px]:gap-y-1.5 text-sm tabular-nums">
          <span className="text-ink-300">{BEDROOMS[i] === "unknown" ? t("Not given") : roomsLabel(BEDROOMS[i]!)}</span>
          <span className="block h-2.5 overflow-hidden rounded-full bg-line/[0.06] max-[399px]:order-3 max-[399px]:col-span-2" aria-hidden><span className="block h-full rounded-full" style={{ width: `${Math.max(1, (count / most) * 100)}%`, background: LINE_COLORS[theme][0] }} /></span>
          <span className="text-end text-ink-100">{num(count)} <span className="text-xs text-ink-400">· {shareOf(count, all)}</span></span>
        </li>
      ))}
    </ul>
  );
}

/** How many homes there are, by bedrooms, and how many of them sell in a year. */
export function HomesCard({ homes, ready, building }: { homes: NonNullable<BuildingPage["stock"]>; /** Ready sales in the last 12 months. */ ready: number; /** Still being built. */ building: boolean }) {
  const all = totalHomes(homes);
  const kinds = ([["apartments", t("Apartments")], ["villas", t("Villas and townhouses")]] as const).filter(([kind]) => homes[kind].some((count) => count > 0));
  const most = Math.max(...homes.apartments, ...homes.villas);
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="stock-heading">
      <h2 id="stock-heading" className="flex items-center gap-2 section-title"><DoorOpen className="size-4 text-ink-500" aria-hidden />{t("Number of homes")}</h2>
      <div className="mt-3 grid gap-5 sm:grid-cols-2 sm:gap-10">
        <div>
          <p className="text-xs font-medium text-ink-400">{kinds.length === 1 ? kinds[0]![1] : t("Homes of all kinds")}</p>
          <p className="mt-1 key-figure">{num(all)}</p>
          {building && <p className="mt-1 text-sm leading-relaxed text-ink-300">{t("It isn't finished yet, so this number can change.")}</p>}
        </div>
        {homes.per100 !== null && (
          <div>
            <p className="text-xs font-medium text-ink-400">{t("Sales per 100 homes, last 12 months")}</p>
            <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink-100">{homes.per100.toFixed(1)}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-300">{t("From {sales} of ready homes.", { sales: salesCount(ready) })}{homes.usual && ` ${t("The middle of {count} similar buildings and projects is {per100}.", { count: num(homes.usual.buildings), per100: homes.usual.per100.toFixed(1) })}`}</p>
          </div>
        )}
      </div>
      {kinds.map(([kind, name]) => (
        <div key={kind} className="mt-5">
          <h3 className="text-xs font-medium text-ink-400">{kinds.length === 1 ? t("By bedrooms") : t("{homes}, by bedrooms", { homes: name })}</h3>
          <Bedrooms counts={homes[kind]} all={all} most={most} />
        </div>
      ))}
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
        {t("Counted from the Dubai Land Department's")} {kinds.map(([kind], i) => <span key={kind}>{i > 0 && ` ${t("and")} `}<a href={kind === "villas" ? BUILDINGS_SOURCE_URL : UNITS_SOURCE_URL} target="_blank" rel="noopener" className={SOURCE_LINK}>{kind === "villas" ? t("list of buildings") : t("list of units")}</a></span>)} {t("of {date}. Shops, offices and hotel apartments aren't counted.", { date: dateShort(homes.asOf) })}
        {homes.per100 !== null && ` ${t("A home sold twice counts twice. Similar means {homes} or more homes, finished at least two years ago. Newer ones are left out, because many first sales are registered around handover.", { homes: MIN_HOMES })}`}
      </p>
    </section>
  );
}
