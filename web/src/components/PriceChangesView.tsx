import { ArrowUpDown, ChevronDown, Info, Map as MapIcon, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeRanking } from "../../../server/changeRanking";
import { CHANGE_PERIODS, MIN_PROJECT_SALES, MIN_YEAR_SALES } from "../../../server/changeRules";
import type { PageMeta } from "../api";
import { areaPath, mapPath, marketPath, priceChangesPath } from "../areaRoute";
import { monthLong, num, salesCount, signedPercent } from "../format";
import { getLanguage, t } from "../language";
import { bandOf, limitsFor } from "../mapLayout";
import { changeHash, countChanges, rankChanges, readChangeChoice, SAME, type ChangeChoice, type RankedPlace } from "../priceChanges";
import { salesPath } from "../sales";
import { AreaShell, CopyLink, Crumbs, TITLE_ROW, ToolLink } from "./AreaView";

/** With more places than this, the middle of the list opens with a button. */
const LONG_LIST = 20;
const ENDS = 8;
const LINK = "focus-ring tap rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400";
/** The map's colours: teal for a rise, gold for a fall, grey for about the same. */
const colour = (change: number) => `var(--map-change-${bandOf(change, limitsFor([], "change"))})`;

/** From the middle: a rise to the right, a fall to the left, in both languages. */
function Bar({ change, most }: { change: number; most: number }) {
  const width = (Math.abs(change) / most) * 50;
  return (
    <span className="relative block h-2.5 rounded-full bg-line/[0.06]" dir="ltr" aria-hidden>
      <span className="absolute inset-y-0 rounded-full" style={{ left: `${change < 0 ? 50 - width : 50}%`, width: `${width}%`, background: colour(change) }} />
      <span className="absolute -inset-y-1 left-1/2 w-px bg-line/30" />
    </span>
  );
}

function Details({ row: { place, change }, choice, ranking }: { row: RankedPlace; choice: ChangeChoice; ranking: ChangeRanking }) {
  const language = getLanguage();
  const [type, rooms] = choice.home.split(":") as ["apartment" | "villa", string];
  const head = "py-2 text-end font-medium";
  const more = change.projects - change.rows.length;
  const { now, before } = ranking.periods[choice.period];
  return (
    <div className="pb-5 text-sm leading-relaxed text-ink-300">
      <dl className="mb-3 flex flex-wrap gap-x-8 gap-y-2 pt-1">
        {CHANGE_PERIODS.map((months) => {
          const other = place.changes[months]?.[choice.home]?.[choice.status];
          return <div key={months}><dt className="text-xs text-ink-500">{months === 6 ? t("Last 6 months") : t("Last 12 months")}</dt><dd className={other ? "font-semibold text-ink-100 tabular-nums" : "text-ink-400"}>{other ? signedPercent(other.change) : t("Too few alike sales")}</dd></div>;
        })}
      </dl>
      <p>{t("Compares {now} from {from} to {to} with {before} from {beforeFrom} to {beforeTo}.", { now: salesCount(change.sales), from: monthLong(now.from), to: monthLong(now.to), before: salesCount(change.before), beforeFrom: monthLong(before.from), beforeTo: monthLong(before.to) })}</p>
      {change.projects === 1 && <p className="mt-2 font-semibold text-ink-100">{t("This is one project only, so it may not stand for the whole area.")}</p>}
      <table className="mt-3 w-full text-sm tabular-nums">
        <caption className="pb-1 text-start text-xs text-ink-500">{t("Median price per sq ft in AED, and sales")}</caption>
        <thead className="text-xs text-ink-500">
          <tr><th scope="col" className="py-2 pe-2 text-start font-medium">{t("Project")}</th><th scope="col" className={head}>{t("Before")}</th><th scope="col" className={`${head} ps-3`}>{t("Latest")}</th><th scope="col" className={`${head} ps-3`}>{t("Change")}</th></tr>
        </thead>
        <tbody>
          {change.rows.map((project) => (
            <tr key={project.name} className="border-t border-line/[0.06] align-top">
              <th scope="row" className="py-2 pe-2 text-start font-normal break-words text-ink-200"><bdi>{project.name}</bdi></th>
              {([[project.psfBefore, project.before], [project.psf, project.sales]] as const).map(([psf, sales], i) => <td key={i} className={`py-2 text-end text-ink-200 ${i ? "ps-3" : ""}`}>{num(psf)}<span className="block text-xs text-ink-500">{salesCount(sales)}</span></td>)}
              <td className="py-2 ps-3 text-end font-semibold whitespace-nowrap text-ink-100">{signedPercent(project.change)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more > 0 && <p className="mt-2 text-xs text-ink-500">{t("More projects counted, with less weight: {count}.", { count: num(more) })}</p>}
      {change.projects > 1 && <p className="mt-2 text-xs text-ink-500">{t("The area's figure is the average of its projects' changes. Projects with more sales in both periods count for more.")}</p>}
      <p className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        <a href={salesPath(language, { area: place.slug, type, beds: rooms, status: choice.status, ...(choice.period === 6 && { from: now.from }) })} className={LINK}>{t("See all sales of this home here")}</a>
        <a href={areaPath(place.slug, language)} className={LINK}>{t("Open the area's page")}</a>
      </p>
      <p className="mt-2 text-xs text-ink-500">{t("The list of sales also has projects that can't be compared, such as new launches.")}</p>
    </div>
  );
}

export function PriceChangesView({ ranking, meta }: { ranking: ChangeRanking; meta: PageMeta }) {
  const language = getLanguage();
  const [choice, setChoice] = useState(() => readChangeChoice(typeof window === "undefined" ? "" : window.location.hash, ranking.homes));
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const query = changeHash(choice);

  useEffect(() => {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${query}`);
    const read = () => setChoice(readChangeChoice(window.location.hash, ranking.homes));
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [query, ranking]);

  // The button that opens the list goes away, so a keyboard carries on from the first area it brought in.
  useEffect(() => {
    if (all) list.current?.children[ENDS]?.querySelector("button")?.focus();
  }, [all]);

  const rows = useMemo(() => rankChanges(ranking.places, choice), [ranking, choice]);
  const choose = (next: Partial<ChangeChoice>) => { setChoice({ ...choice, ...next }); setOpen(null); setAll(false); };
  const counts = countChanges(rows);
  const period = ranking.periods[choice.period];
  const few = period.few[choice.home]?.[choice.status] ?? 0;
  const label = ranking.homes.find((home) => home.key === choice.home)?.label ?? "";
  const most = Math.max(5, ...rows.map(({ change }) => Math.abs(change.change)));
  const hidden = all || rows.length <= LONG_LIST ? 0 : rows.length - 2 * ENDS;
  const button = (on: boolean) => `focus-ring tap rounded-full border px-3.5 py-1.5 text-sm transition first-letter:uppercase ${on ? "border-gulf-400/50 bg-gulf-400/15 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40"}`;

  const item = (row: RankedPlace) => {
    const { place, change } = row;
    const opened = open === place.slug;
    return (
      <li key={place.slug}>
        <button type="button" aria-expanded={opened} onClick={() => setOpen(opened ? null : place.slug)} className="focus-ring grid w-full grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-2 rounded-lg py-3 text-start text-sm hover:bg-line/[0.03] sm:grid-cols-[13rem_minmax(0,1fr)_4rem_1rem]">
          <span className="min-w-0"><span className="block font-medium break-words text-ink-100"><bdi>{place.name}</bdi></span>{change.projects === 1 && <span className="block text-xs text-ink-500">{t("One project only")}</span>}</span>
          <span className="max-sm:order-last max-sm:col-span-3"><Bar change={change.change} most={most} /></span>
          <span className="text-end font-semibold whitespace-nowrap text-ink-100 tabular-nums">{signedPercent(change.change)}</span>
          <ChevronDown className={`size-4 text-ink-500 transition ${opened ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {opened && <Details row={row} choice={choice} ranking={ranking} />}
      </li>
    );
  };

  return (
    <AreaShell path={(to) => priceChangesPath(to) + query} meta={meta}>
      <Crumbs section="market" name={t("Price changes")} />
      <div className={TITLE_ROW}>
        <div>
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Dubai property price changes by area")}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("How sold prices per sq ft changed from {before} to {now}, comparing each project only with itself.", { before: `${monthLong(period.before.from)} – ${monthLong(period.before.to)}`, now: `${monthLong(period.now.from)} – ${monthLong(period.now.to)}` })}</p>
        </div>
        <CopyLink query={query} />
      </div>

      {ranking.places.length === 0 ? <p className="card px-5 py-5 text-sm text-ink-300">{t("There are no price changes to show yet.")}</p> : <>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("Kind of home")}>
          {ranking.homes.map((home) => <button key={home.key} type="button" aria-pressed={home.key === choice.home} onClick={() => choose({ home: home.key })} className={button(home.key === choice.home)}>{home.label}</button>)}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("Ready or off-plan")}>
          {(["ready", "off-plan"] as const).map((status) => <button key={status} type="button" aria-pressed={status === choice.status} onClick={() => choose({ status })} className={button(status === choice.status)}>{status === "ready" ? t("Ready") : t("Off-plan")}</button>)}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("Period")}>
          {CHANGE_PERIODS.map((months) => <button key={months} type="button" aria-pressed={months === choice.period} onClick={() => choose({ period: months })} className={button(months === choice.period)}>{months === 6 ? t("Last 6 months") : t("Last 12 months")}</button>)}
        </div>

        <section className="card px-5 py-5 sm:px-7" aria-labelledby="ranking-heading">
          <h2 id="ranking-heading" className="flex items-center gap-2 section-title"><ArrowUpDown className="size-4 shrink-0 text-ink-500" aria-hidden />{choice.period === 6 ? (choice.status === "ready" ? t("Ready {home}, change in 6 months", { home: label }) : t("Off-plan {home}, change in 6 months", { home: label })) : choice.status === "ready" ? t("Ready {home}, change in a year", { home: label }) : t("Off-plan {home}, change in a year", { home: label })}</h2>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4" aria-live="polite">
            {([[t("Up {percent}% or more", { percent: SAME }), counts.up], [t("About the same"), counts.same], [t("Down {percent}% or more", { percent: SAME }), counts.down], [t("Too few alike sales"), few]] as const).map(([name, count]) => (
              <div key={name} className="flex flex-col-reverse"><dt className="text-xs text-ink-400">{name}</dt><dd className="text-xl font-bold text-ink-100 tabular-nums">{num(count)}</dd></div>
            ))}
          </dl>
          {rows.length === 0 ? <p className="mt-4 text-sm text-ink-300">{t("No area has enough alike sales in both periods for this home.")}</p> : <>
            <p className="mt-4 text-xs text-ink-500">{t("Choose an area to see how its figure is worked out.")}</p>
            <ol ref={list} className="mt-1 divide-y divide-line/[0.06]">
              {hidden ? <>
                {rows.slice(0, ENDS).map(item)}
                <li className="py-3"><button type="button" onClick={() => setAll(true)} className={LINK}>{t("Show the {count} areas in between", { count: num(hidden) })}</button></li>
                {rows.slice(-ENDS).map(item)}
              </> : rows.map(item)}
            </ol>
          </>}
        </section>

        <section className="card px-5 py-5 sm:px-7" aria-labelledby="how-heading">
          <h2 id="how-heading" className="flex items-center gap-2 section-title"><Info className="size-4 text-ink-500" aria-hidden />{t("How these are counted")}</h2>
          <ul className="mt-3 max-w-3xl list-disc space-y-2 ps-5 text-sm leading-relaxed text-ink-300">
            <li>{t("A project needs at least {project} sales in each period, of homes of a similar size, and an area needs {area} in each. New launches have no earlier price, so they don't count.", { project: MIN_PROJECT_SALES, area: MIN_YEAR_SALES })}</li>
            <li>{t("“Too few alike sales” isn't a change of zero. It means there's no reliable figure. Figures that could be off by more than 5 points are left out too.")}</li>
            <li>{t("“Last 6 months” compares two half-years. It isn't a yearly rate, and fewer areas have enough sales for it.")}</li>
            <li>{t("Off-plan prices are mostly set by developers.")}</li>
            <li>{t("The map puts ready and off-plan homes together, and the home page compares the last 3 months, so their figures for the same area can differ.")}</li>
            <li>{t("Some communities lie inside a larger area that is listed too, so a sale can count in both. If both have exactly the same sales, only the smaller place is listed.")}</li>
            <li>{t("These are past sales, not a forecast.")}</li>
          </ul>
        </section>
      </>}
      <ToolLink icon={MapIcon} href={mapPath(language)}>{t("See prices and yearly changes by area on the map")}</ToolLink>
      <ToolLink icon={TrendingUp} href={marketPath(language)}>{t("See the whole market")}</ToolLink>
    </AreaShell>
  );
}
