import { ChevronRight, Map as MapIcon, Search } from "lucide-react";
import { useState } from "react";
import type { AreaListRow } from "../../../server/areaPages";
import { matchKey } from "../../../server/arabic/letters";
import type { PageMeta } from "../api";
import { areaPath, mapPath } from "../areaRoute";
import { aed, areasCount, monthLong, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { AreaShell, Crumbs } from "./AreaView";

const COLUMNS = "sm:grid-cols-[minmax(0,1.5fr)_7rem_minmax(0,1fr)_4rem_1rem]";

/** Every area page, most sales first, with a box to find one by name. */
export function AreaListView({ rows, meta }: { rows: AreaListRow[]; meta: PageMeta | null }) {
  const [find, setFind] = useState("");
  const key = matchKey(find);
  const shown = key ? rows.filter((row) => matchKey([row.name, row.fullName, row.subtitle, row.slug.replace(/-/g, " ")].filter(Boolean).join(" ")).includes(key)) : rows;
  const language = getLanguage();
  return (
    <AreaShell slug={null} meta={meta}>
      <Crumbs />
      <div>
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Dubai property prices by area")}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">
          {meta ? t("{areas}, ordered by home sales from {from} to {to}.", { areas: areasCount(rows.length), from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) }) : areasCount(rows.length)}
        </p>
        <a href={mapPath(language)} className="focus-ring mt-4 inline-flex items-center gap-2 rounded-xl border border-gulf-400/40 bg-gulf-400/10 px-4 py-2 text-sm font-semibold text-gulf-300 hover:bg-gulf-400/20"><MapIcon className="size-4" aria-hidden />{t("See them on a map")}</a>
      </div>
      <label className="flex items-center gap-3 rounded-2xl border border-line/10 bg-night-850 px-4 focus-within:border-gulf-400/40">
        <Search className="size-4 shrink-0 text-ink-500" aria-hidden />
        <span className="sr-only">{t("Find an area")}</span>
        <input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder={t("Find an area")} className="h-12 w-full bg-transparent text-base text-ink-100 outline-none placeholder:text-ink-500" />
      </label>
      <section className="card px-5 py-5 sm:px-7" aria-label={t("Areas")}>
        <div className={`hidden gap-x-4 pb-2 text-xs text-ink-500 sm:grid ${COLUMNS}`} aria-hidden><span>{t("Place")}</span><span>{t("Sales")}</span><span>{t("Median price of the home sold most")}</span><span className="text-end">{t("Yield")}</span></div>
        <ul className="divide-y divide-line/[0.06] sm:border-t sm:border-line/[0.06]">
          {shown.map((row) => (
            <li key={row.slug}>
              <a href={areaPath(row.slug, language)} className={`focus-ring grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-lg py-3 hover:bg-line/[0.03] ${COLUMNS}`}>
                <span className="min-w-0"><span className="block font-medium text-ink-100">{row.name}{row.fullName && <span className="font-normal text-ink-400"> · {row.fullName}</span>}</span>{row.subtitle && <span className="block truncate text-xs text-ink-500">{row.subtitle}</span>}</span>
                <span className="text-end text-sm text-ink-300 tabular-nums sm:text-start">{salesCount(row.sales)}</span>
                <span className="min-w-0"><span className="font-semibold whitespace-nowrap text-ink-100 tabular-nums">{aed(row.median)}</span><span className="block truncate text-xs text-ink-500 first-letter:uppercase">{row.home}</span></span>
                <span className="text-end text-sm text-ink-200 tabular-nums">{row.yield === null ? "–" : <><span className="text-xs text-ink-500 sm:hidden">{t("Yield")} </span>{row.yield.toFixed(1)}%</>}</span>
                <ChevronRight className="hidden size-4 text-ink-500 sm:block rtl:-scale-x-100" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="py-6 text-sm text-ink-400" role="status">{t("No area with that name. Try the search on the home page, which also knows buildings.")}</p>}
        <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
          {t("Median of ready and off-plan sales together.")} {t("Yield is the gross rental yield of ready homes, before charges, empty months, fees and tax.")}
        </p>
      </section>
    </AreaShell>
  );
}
