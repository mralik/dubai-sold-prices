import { ArrowLeftRight, Building2, ChevronRight, Map as MapIcon, Search, SearchCheck } from "lucide-react";
import { useState } from "react";
import type { AreaListRow } from "../../../server/areaPages";
import { matchKey } from "../../../server/arabic/letters";
import type { PageMeta } from "../api";
import { areaPath, buildingPath, compareBuildingsPath, comparePath, findPath, mapPath } from "../areaRoute";
import { aed, areasCount, buildingsCount, monthLong, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { AreaShell, Crumbs } from "./AreaView";

const COLUMNS = "sm:grid-cols-[minmax(0,1.5fr)_7rem_minmax(0,1fr)_4rem_1rem]";
/** Most buildings have no yield, as it needs ready sales and new rents, so theirs is beside the home, not in a column of its own. */
const BUILDING_COLUMNS = "sm:grid-cols-[minmax(0,1.5fr)_7rem_minmax(0,1fr)_1rem]";

export type PlaceRow = Omit<AreaListRow, "arabicName">;
/** The list starts short, so it isn't a dozen screens long on a phone. */
const FIRST_ROWS = 25;
/** More rows are in the page but hidden, so search engines still find their links. */
const FIRST_LINKS = 100;

/** Every area or building page, most sales first, with a box to find one by name. */
export function AreaListView({ kind = "areas", rows, meta }: { kind?: "areas" | "buildings"; rows: PlaceRow[]; meta: PageMeta | null }) {
  const [find, setFind] = useState("");
  const key = matchKey(find);
  const shown = key ? rows.filter((row) => matchKey([row.name, row.fullName, row.subtitle, row.slug.replace(/-/g, " ")].filter(Boolean).join(" ")).includes(key)) : rows;
  const language = getLanguage();
  const [all, setAll] = useState(false);
  const buildings = kind === "buildings";
  const columns = buildings ? BUILDING_COLUMNS : COLUMNS;
  const path = buildings ? buildingPath : areaPath;
  const count = buildings ? buildingsCount(rows.length) : areasCount(rows.length);
  const listed = all ? shown : shown.slice(0, FIRST_LINKS);
  const button = "focus-ring inline-flex items-center gap-2 rounded-xl border border-gulf-400/40 bg-gulf-400/10 px-4 py-2 text-sm font-semibold text-gulf-300 hover:bg-gulf-400/20";
  return (
    <AreaShell path={(to) => path(null, to)} meta={meta}>
      <Crumbs section={kind} />
      <div>
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{buildings ? t("Dubai sold prices by building") : t("Dubai property prices by area")}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">
          {meta ? t("{areas}, ordered by home sales from {from} to {to}.", { areas: count, from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) }) : count}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {buildings ? <><a href={compareBuildingsPath(language)} className={button}><ArrowLeftRight className="size-4" aria-hidden />{t("Compare buildings")}</a><a href={areaPath(null, language)} className={button}>{t("Prices by area")}</a></> : <><a href={mapPath(language)} className={button}><MapIcon className="size-4" aria-hidden />{t("See them on a map")}</a><a href={findPath(language)} className={button}><SearchCheck className="size-4" aria-hidden />{t("Find areas")}</a><a href={comparePath(language)} className={button}><ArrowLeftRight className="size-4" aria-hidden />{t("Compare areas")}</a><a href={buildingPath(null, language)} className={button}><Building2 className="size-4" aria-hidden />{t("Prices by building")}</a></>}
        </div>
      </div>
      <label className="flex items-center gap-3 rounded-2xl border border-line/10 bg-night-850 px-4 focus-within:border-gulf-400/40">
        <Search className="size-4 shrink-0 text-ink-500" aria-hidden />
        <span className="sr-only">{buildings ? t("Find a building or area") : t("Find an area")}</span>
        <input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder={buildings ? t("Find a building or area") : t("Find an area")} className="h-12 w-full bg-transparent text-base text-ink-100 outline-none placeholder:text-ink-500" />
      </label>
      <section className="card px-5 py-5 sm:px-7" aria-label={buildings ? t("Buildings") : t("Areas")}>
        <div className={`hidden gap-x-4 pb-2 text-xs text-ink-500 sm:grid ${columns}`} aria-hidden><span>{t("Place")}</span><span>{t("Sales")}</span><span>{t("Median price of the home sold most")}</span>{!buildings && <span className="text-end">{t("Yield")}</span>}</div>
        <ul className="divide-y divide-line/[0.06] sm:border-t sm:border-line/[0.06]">
          {listed.map((row, i) => (
            <li key={row.slug} hidden={!all && i >= FIRST_ROWS}>
              <a href={path(row.slug, language)} className={`focus-ring grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-lg py-3 hover:bg-line/[0.03] ${columns}`}>
                <span className="min-w-0"><span className="block font-medium text-ink-100"><bdi>{row.name}</bdi>{row.fullName && <span className="font-normal text-ink-400"> · {row.fullName}</span>}</span>{row.subtitle && <span className="block truncate text-xs text-ink-500">{row.subtitle}</span>}</span>
                <span className="text-end text-sm text-ink-300 tabular-nums sm:text-start">{salesCount(row.sales)}</span>
                <span className="min-w-0"><span className="font-semibold whitespace-nowrap text-ink-100 tabular-nums">{aed(row.median)}</span><span className="block truncate text-xs text-ink-500 first-letter:uppercase">{row.home}{buildings && row.yield !== null && <span data-yield="" className="text-ink-300"> · {t("Yield")} {row.yield.toFixed(1)}%</span>}</span></span>
                {!buildings && <span className="text-end text-sm text-ink-200 tabular-nums">{row.yield === null ? "–" : <><span className="text-xs text-ink-500 sm:hidden">{t("Yield")} </span>{row.yield.toFixed(1)}%</>}</span>}
                <ChevronRight className="hidden size-4 text-ink-500 sm:block rtl:-scale-x-100" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="py-6 text-sm text-ink-400" role="status">{buildings ? t("No building page with that name. Try the search on the home page, which also knows buildings with fewer sales.") : t("No area with that name. Try the search on the home page, which also knows buildings.")}</p>}
        {shown.length > FIRST_ROWS && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-1 rounded py-2 text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: shown.length })}</button>}
        <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
          {buildings && `${t("Buildings and projects with at least 30 sales in this period.")} `}
          {t("Median of ready and off-plan sales together.")} {buildings && `${t("Yield is shown where there are enough ready sales and new rents.")} `}{t("Yield is the gross rental yield of ready homes, before charges, empty months, fees and tax.")}
        </p>
      </section>
    </AreaShell>
  );
}
