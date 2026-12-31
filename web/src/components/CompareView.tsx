import { ArrowLeftRight, Building2, CalendarCheck, ChevronDown, ChevronRight, Coins, ConciergeBell, Construction, DoorOpen, KeyRound, Percent, Repeat, Ruler, Table2, X, type LucideIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import type { AreaComparison, CompareHome, CompareKind, ComparePlace, CompareStock } from "../../../server/compareAreas";
import { ANY_VILLA } from "../../../server/buildingFitRows";
import { MIN_AREA_HOMES } from "../../../server/homeCounts";
import type { History } from "../../../server/history";
import { LOW_SAMPLE_THRESHOLD } from "../../../server/thresholds";
import type { PageMeta } from "../api";
import { areaPath, buildingPath, compareBuildingsPath, comparePath, findPath } from "../areaRoute";
import { aed, contractsCount, dateShort, dirhams, dirhamsExact, moneyRange, monthLong, num, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { useTheme } from "../theme";
import { AreaShell, chip, CopyLink, TITLE_ROW, Crumbs } from "./AreaView";
import { LINE_COLORS } from "../lineColors";
import { FIELD, PlacePicker } from "./PlacePicker";

const HistoryChart = lazy(() => import("./HistoryChart").then((module) => ({ default: module.HistoryChart })));

export const MAX_PLACES = 4;
/** Shown until the visitor chooses. */
const FIRST: Record<CompareKind, string[]> = { areas: ["jvc", "business-bay", "dubai-marina"], buildings: ["princess-tower", "torch-tower", "elite-residence"] };
const HOME_ORDER = ["apartment", "townhouse", "villa"].flatMap((type) => ["studio", "1", "2", "3", "4", "5+"].map((rooms) => `${type}-${rooms}`)).concat(ANY_VILLA);

type Status = "ready" | "offPlan";
/** A place keeps its spot in the list, and so its colour, when another is removed. */
type Slots = (ComparePlace | null)[];

const homeIn = (place: ComparePlace, id: string): CompareHome | undefined => place.homes.find((home) => home.id === id);

/** The home that the most of these places have, one with a bedroom count if possible, then the one with the most sales where it sells least. */
export function commonHome(places: ComparePlace[]): string {
  const ids = HOME_ORDER.filter((id) => places.some((place) => homeIn(place, id)));
  const score = (id: string) => {
    const sales = places.flatMap((place) => homeIn(place, id)?.sales ?? []);
    return [sales.length, Math.min(...sales)] as const;
  };
  return ids.sort((a, b) => score(b)[0] - score(a)[0] || Number(a === ANY_VILLA) - Number(b === ANY_VILLA) || score(b)[1] - score(a)[1])[0] ?? "apartment-1";
}

/** What the address asks for: #areas=jvc,dubai-marina&home=apartment-1&prices=off-plan, or #buildings=… */
export function readCompareAddress(hash: string, all: ComparePlace[], kind: CompareKind = "areas"): { places: ComparePlace[]; home: string; status: Status } {
  const params = new URLSearchParams(hash.replace(/^#/, "").replace(/\+/g, "%2B"));
  const find = (slugs: string[]) => [...new Set(slugs)].flatMap((slug) => all.find((place) => place.slug === slug) ?? []).slice(0, MAX_PLACES);
  const asked = find((params.get(kind) ?? "").split(","));
  const first = find(FIRST[kind]);
  const places = asked.length ? asked : first.length > 1 ? first : all.slice(0, 3);
  const home = params.get("home");
  return { places, home: home && places.some((place) => homeIn(place, home)) ? home : commonHome(places), status: params.get("prices") === "off-plan" ? "offPlan" : "ready" };
}

const wordsFor = (kind: CompareKind) => (kind === "areas" ? {
  title: t("Compare areas"), intro: t("See the same kind of home in up to four areas, side by side."), places: t("Areas"),
  add: t("Add an area"), find: t("Find an area"), nothing: t("No area with that name."), another: t("Add another area to compare."),
  having: (count: number, total: number) => t("{count} of {total} areas", { count, total }),
  note: t("Building age, size, view and finish differ between areas, so a lower price doesn't mean a better deal."), more: t("More about each area"), all: t("All areas"),
} : {
  title: t("Compare buildings"), intro: t("See the same kind of home in up to four buildings or projects, side by side."), places: t("Buildings"),
  add: t("Add a building"), find: t("Find a building"), nothing: t("No building page with that name. A building needs at least 30 sales in the last 12 months."), another: t("Add another building to compare."),
  having: (count: number, total: number) => t("{count} of {total} buildings", { count, total }),
  note: t("Age, size, view and finish differ between buildings, so a lower price doesn't mean a better deal."), more: t("More about each building"), all: t("All buildings"),
});

interface Row { place: ComparePlace; slot: number; value: number | null; text: string; hint: string; /** Under the hint, each on its own line. */ more?: string[] }

function Measure({ icon: Icon, title, rows, colors, span = "", bars = true }: { icon: LucideIcon; title: string; rows: Row[]; colors: readonly string[]; /** Classes that make the last card fill its line of the grid. */ span?: string; /** Off for a date, which has no length. */ bars?: boolean }) {
  const most = Math.max(...rows.map((row) => row.value ?? 0), 0);
  return (
    <section className={`card px-5 py-5 ${span}`} aria-label={title}>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-100"><Icon className="size-4 text-ink-500" aria-hidden />{title}</h3>
      <ul className="mt-4 space-y-4">
        {rows.map(({ place, slot, value, text, hint, more = [] }) => (
          <li key={place.slug} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-ink-300"><bdi>{place.name}</bdi></span>
              <span className="font-semibold whitespace-nowrap text-ink-100 tabular-nums"><bdi>{value === null ? "–" : text}</bdi></span>
            </div>
            {bars && <div className="mt-1.5 h-2 rounded-full bg-line/[0.06]" aria-hidden>
              {value !== null && most > 0 && <div className="h-2 rounded-full" style={{ width: `${(value / most) * 100}%`, background: colors[slot] }} />}
            </div>}
            <p className="mt-1 text-xs text-ink-500">{hint}</p>
            {more.map((line) => <p key={line} className="mt-0.5 text-xs text-ink-300 tabular-nums">{line}</p>)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The kind of price to put first: the one asked for, unless only the other has any. */
export function leadingStatus(places: ComparePlace[], id: string, asked: Status): Status {
  const other = asked === "ready" ? "offPlan" : "ready";
  const has = (status: Status) => places.some((place) => (homeIn(place, id)?.[status].median ?? null) !== null);
  return !has(asked) && has(other) ? other : asked;
}

/** Where the home costs least and most, and where the yield is highest. */
export function findings(places: ComparePlace[], id: string, first: Status = "ready"): string[] {
  const priced = (status: Status) => places.flatMap((place) => {
    const median = homeIn(place, id)?.[status].median ?? null;
    return median === null ? [] : [{ name: place.name, median }];
  }).sort((a, b) => a.median - b.median);
  const status: Status = priced(first).length > 1 ? first : first === "ready" ? "offPlan" : "ready";
  const list = priced(status);
  const low = list[0];
  const high = list.at(-1);
  const values = low && high ? { low: low.name, lowPrice: aed(low.median), high: high.name, highPrice: aed(high.median) } : null;
  // Two prices that round to the same amount aren't a difference to point out.
  const prices = !values || list.length < 2 || values.lowPrice === values.highPrice ? []
    : [status === "ready" ? t("Ready homes cost least in {low} ({lowPrice}) and most in {high} ({highPrice}).", values) : t("Off-plan homes cost least in {low} ({lowPrice}) and most in {high} ({highPrice}).", values)];
  const yields = places.flatMap((place) => {
    const value = homeIn(place, id)?.yield ?? null;
    return value === null ? [] : [{ name: place.name, percent: value.toFixed(1) }];
  }).sort((a, b) => Number(b.percent) - Number(a.percent));
  const clear = yields.length > 1 && yields[0]!.percent !== yields[1]!.percent;
  return [...prices, ...(clear ? [t("The highest gross yield is in {place}, at {percent}%.", { place: yields[0]!.name, percent: yields[0]!.percent })] : [])];
}

/** When a building was finished, or is planned to be. */
export function completion(project: ComparePlace["project"]): Pick<Row, "value" | "text" | "hint" | "more"> {
  if (!project) return { value: null, text: "", hint: t("No clear official record") };
  if (project.state === "finished") return { value: 1, text: project.finished ? monthLong(project.finished) : t("Finished"), hint: project.finished ? t("Finished") : t("No date given") };
  const { planned, past, progress } = project;
  return {
    value: 1, text: planned ? monthLong(planned) : t("Not finished"), hint: !planned ? t("No date given") : past ? t("Planned date, which has passed") : t("Planned date"),
    ...(progress !== null ? { more: [progress < 1 ? t("Less than 1% complete") : t("{percent}% complete", { percent: progress })] } : {}),
  };
}

/** What the unfinished homes would add to the ones there now. */
export function addedHint({ now, building }: Pick<CompareStock, "now" | "building">): string {
  const added = building / now;
  if (building === 0) return t("No recent unfinished projects");
  if (now < MIN_AREA_HOMES) return t("Few homes here yet");
  if (added >= 2) return t("{times} times the homes now, if all are finished", { times: added.toFixed(1) });
  return added < 0.01 ? t("Adds under 1%, if all are finished") : t("Adds {percent}%, if all are finished", { percent: Math.round(added * 100) });
}

function yearly(compare: AreaComparison, places: ComparePlace[], id: string, status: Status): History {
  return {
    measure: "sales", metric: "median_price", partial: compare.partial, readyOnly: status === "ready",
    lines: places.map((place) => {
      const figures = homeIn(place, id)?.years[status];
      return { label: place.name, points: compare.years.map((year, i) => ({ year, count: figures?.[i]?.[0] ?? 0, value: figures?.[i]?.[1] ?? null })) };
    }),
  };
}
const hasLine = (history: History) => history.lines.some((line) => line.points.some((point) => point.value !== null));

export function CompareView({ compare, meta }: { compare: AreaComparison; meta: PageMeta | null }) {
  const language = getLanguage();
  const words = wordsFor(compare.kind);
  const areas = compare.kind === "areas";
  const pathOf = areas ? areaPath : buildingPath;
  const choicePath = areas ? comparePath : compareBuildingsPath;
  const { theme } = useTheme();
  const colors = LINE_COLORS[theme];
  const [start] = useState(() => readCompareAddress(typeof window === "undefined" ? "" : window.location.hash, compare.places, compare.kind));
  const [slots, setSlots] = useState<Slots>(() => Array.from({ length: MAX_PLACES }, (_, i) => start.places[i] ?? null));
  const [chosenHome, setHome] = useState(start.home);
  const [chosenStatus, setStatus] = useState(start.status);

  const chosen = slots.flatMap((place, slot) => (place ? [{ place, slot }] : []));
  const places = chosen.map((item) => item.place);
  const homes = HOME_ORDER.flatMap((id) => {
    const having = places.flatMap((place) => homeIn(place, id) ?? []);
    return having.length ? [{ id, label: having[0]!.home, count: having.length }] : [];
  });
  // The home chosen before may not be sold in the places left.
  const id = homes.some((home) => home.id === chosenHome) ? chosenHome : commonHome(places);
  const homeName = homes.find((home) => home.id === id)?.label ?? "";

  const query = `${choicePath(language, places.map((place) => place.slug), id).replace(/^[^#]*/, "")}${chosenStatus === "offPlan" ? "&prices=off-plan" : ""}`;
  // Keeps the choice when the visitor opens a place and comes back.
  useEffect(() => { window.history.replaceState(null, "", query); }, [query]);
  // A link to another comparison opened on this page changes only the part after #.
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener("hashchange", reload);
    return () => window.removeEventListener("hashchange", reload);
  }, []);

  const rows = (read: (home: CompareHome | undefined, place: ComparePlace) => Pick<Row, "value" | "text" | "hint" | "more">): Row[] => chosen.map(({ place, slot }) => ({ place, slot, ...read(homeIn(place, id), place) }));
  const price = (status: Status) => rows((home) => {
    const side = home?.[status];
    return { value: side?.median ?? null, text: aed(side?.median), hint: !side?.count ? t("Too few sales") : side.median === null ? `${t("Too few sales")} · ${salesCount(side.count)}` : t("Median, {sales}", { sales: salesCount(side.count) }),
      more: [...(side?.range ? [t("Usual range: {range}", { range: moneyRange(side.range) })] : []), ...(side?.size ? [t("Usual size: {size} sq ft", { size: num(side.size) })] : [])] };
  });
  const perFoot = (status: Status) => rows((home) => {
    const side = home?.[status];
    return { value: side?.psf ?? null, text: dirhams(side?.psf), hint: side?.psf ? t("Median, {sales}", { sales: salesCount(side.count) }) : t("Too few sales") };
  });
  const offPlanShare = (place: ComparePlace) => (place.offPlan === 0 ? t("All ready") : place.offPlan === place.sales ? t("All off-plan")
    : t("{percent}% off-plan", { percent: Math.min(99, Math.max(1, Math.round((place.offPlan / place.sales) * 100))) }));

  // The whole area, whichever kind of home is chosen above.
  const stock = (read: (stock: CompareStock) => Pick<Row, "value" | "text" | "hint">) => rows((_home, place) => (place.stock ? read(place.stock) : { value: null, text: "", hint: t("Not enough official data") }));
  const dubai = places.find((place) => place.stock)?.stock?.dubai;

  const lines = { ready: yearly(compare, places, id, "ready"), offPlan: yearly(compare, places, id, "offPlan") };
  const available = (["ready", "offPlan"] as const).filter((status) => hasLine(lines[status]));
  const status = available.includes(chosenStatus) ? chosenStatus : available[0];
  const lead = leadingStatus(places, id, chosenStatus);
  const notes = findings(places, id, lead);
  const chargeOf = (place: ComparePlace) => (place.service && id.startsWith(`${place.service.type}-`) ? place.service : null);
  const charged = places.some(chargeOf), dated = places.some((place) => place.project), after = places.some((place) => homeIn(place, id)?.afterCharges !== undefined);
  const sides = lead === "ready" ? (["ready", "offPlan"] as const) : (["offPlan", "ready"] as const);
  const others = compare.places.filter((place) => !places.includes(place)).map((place) => ({ id: place.slug, name: place.name, within: place.detail, place }));

  return (
    <AreaShell path={(to) => choicePath(to) + query} meta={meta}>
      <Crumbs section={areas ? "compare" : "compare-buildings"} />
      <div className={TITLE_ROW}>
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{words.title}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{words.intro}{meta && ` ${t("Sales from {from} to {to}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) })}`}</p>
        </div>
        <CopyLink query={query} />
      </div>

      <nav aria-label={t("What to compare")} className="flex flex-wrap gap-2">
        {([["areas", t("Areas"), comparePath(language)], ["buildings", t("Buildings"), compareBuildingsPath(language)]] as const).map(([kind, label, href]) => (
          <a key={kind} href={href} aria-current={kind === compare.kind ? "page" : undefined}
            className={`focus-ring tap rounded-full border px-3.5 py-1.5 text-sm ${kind === compare.kind ? "border-gulf-400/40 bg-gulf-400/10 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40"}`}>{label}</a>
        ))}
      </nav>

      {/* Above the cards below, which would otherwise cover the open list. */}
      <section className="card relative z-10 px-5 py-5 sm:px-7" aria-label={words.places}>
        <ul className="flex flex-wrap gap-2">
          {chosen.map(({ place, slot }) => (
            <li key={place.slug} className="inline-flex items-center gap-2 rounded-full border border-line/10 bg-line/[0.03] py-1 ps-3.5 pe-1 text-sm font-semibold text-ink-100">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: colors[slot] }} aria-hidden />
              <a href={pathOf(place.slug, language)} className="focus-ring rounded hover:text-gulf-300"><bdi>{place.name}</bdi></a>{!areas && place.detail && <span className="text-xs font-normal text-ink-500">{place.detail}</span>}
              {chosen.length > 1
                ? <button type="button" onClick={() => setSlots((all) => all.map((item) => (item === place ? null : item)))} aria-label={t("Remove {place}", { place: place.name })} className="focus-ring tap grid size-8 place-items-center rounded-full text-ink-400 hover:bg-line/[0.06] hover:text-ink-100"><X className="size-4" aria-hidden /></button>
                : <span className="h-8 w-2" />}
            </li>
          ))}
        </ul>
        {areas && <p className="mt-3 text-sm text-ink-400">{t("Not sure which areas?")} <a href={findPath(language)} className="focus-ring rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("Find some that fit your budget")}</a></p>}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {chosen.length < MAX_PLACES
            ? <PlacePicker places={others} value="" label={words.add} placeholder={words.find} nothing={words.nothing} onPick={({ place }) => setSlots((all) => all.map((item, slot) => (slot === all.indexOf(null) ? place : item)))} />
            : <p className="self-end pb-3 text-sm text-ink-400">{t("Four is the most. Remove one to add another.")}</p>}
          <div>
            <label htmlFor="compare-home" className="text-xs font-medium text-ink-400">{t("Home")}</label>
            <div className="relative mt-1">
              <select id="compare-home" value={id} onChange={(event) => setHome(event.target.value)} className={`${FIELD} appearance-none border-line/10 pe-9`}>
                {homes.map((home) => <option key={home.id} value={home.id}>{home.label.replace(/^./, (letter) => letter.toUpperCase())}{home.count < places.length ? ` (${words.having(home.count, places.length)})` : ""}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute end-3 top-3.5 size-4 text-ink-500" aria-hidden />
            </div>
          </div>
        </div>
        {id === ANY_VILLA && <p className="mt-3 max-w-2xl text-xs leading-relaxed text-ink-400">{t("This puts every villa together, small and large. Areas with larger villas can look more expensive only because of that.")}</p>}
        <div role="status">
          {chosen.length < 2 ? <p className="mt-4 border-t border-line/[0.06] pt-4 text-sm text-ink-300">{words.another}</p>
            : notes.length > 0 && <p className="mt-4 border-t border-line/[0.06] pt-4 text-sm leading-relaxed text-ink-300"><strong className="inline-block font-semibold text-ink-100 first-letter:uppercase">{homeName}:</strong> {notes.join(" ")}</p>}
        </div>
      </section>

      <section aria-labelledby="figures-heading">
        <h2 id="figures-heading" className="section-title"><span className="inline-block first-letter:uppercase">{homeName}</span></h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
          {sides.map((side) => <Measure key={side} icon={side === "ready" ? Building2 : Coins} title={side === "ready" ? t("Ready price") : t("Off-plan price")} rows={price(side)} colors={colors} />)}
          {sides.map((side) => <Measure key={`${side}-psf`} icon={Ruler} title={side === "ready" ? t("Ready price per sq ft") : t("Off-plan price per sq ft")} rows={perFoot(side)} colors={colors} />)}
          <Measure icon={KeyRound} title={t("New rent a year")} colors={colors} rows={rows((home) => ({ value: home?.rent?.median ?? null, text: dirhams(home?.rent?.median), hint: home?.rent ? t("Median, {contracts}", { contracts: contractsCount(home.rent.count) }) : id === ANY_VILLA ? t("Not for all villas together") : t("Too few contracts") }))} />
          <Measure icon={Percent} title={t("Gross yield")} colors={colors} rows={rows((home) => ({ value: home?.yield ?? null, text: `${home?.yield?.toFixed(1)}%`, hint: home?.yield ? t("Before charges and tax") : id === ANY_VILLA ? t("Not for all villas together") : t("Not enough similar homes"),
            ...(home?.afterCharges !== undefined ? { more: [t("{percent}% after service charges", { percent: home.afterCharges.toFixed(1) })] } : {}) }))} />
          {charged && <Measure icon={ConciergeBell} title={t("Service charge")} colors={colors} rows={rows((_home, place) => {
            const service = chargeOf(place);
            return { value: service?.rate ?? null, text: service ? dirhamsExact(service.rate) : "", hint: service ? t("Per sq ft a year, {year}", { year: service.year }) : t("No clear official figure") };
          })} />}
          {dated && <Measure icon={CalendarCheck} title={t("Completion")} bars={false} colors={colors} rows={rows((_home, place) => completion(place.project))} />}
          <Measure span={charged && dated ? "sm:col-span-2 lg:col-span-1" : charged || dated ? "lg:col-span-2" : "sm:col-span-2 lg:col-span-3"} icon={Table2} title={t("All home sales")} colors={colors} rows={rows((_home, place) => ({ value: place.sales, text: salesCount(place.sales), hint: offPlanShare(place) }))} />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("Half sold for more and half for less. A price needs at least {count} sales.", { count: LOW_SAMPLE_THRESHOLD })} {t("The usual range is the middle half of sales.")} {words.note}</p>
        {(charged || dated) && <p className="mt-2 text-xs leading-relaxed text-ink-500">{[
          charged && compare.listed?.charges && t("Service charges are the approved yearly budgets in the Dubai Land Department's list of {date}.", { date: dateShort(compare.listed.charges) }),
          after && t("The yield after service charges takes each building's approved charge off the rent. Repairs, empty months, other fees and tax still aren't counted."),
          dated && compare.listed?.projects && t("Completion dates are from the Dubai Land Department's project register of {date}. Planned dates often change.", { date: dateShort(compare.listed.projects) }),
        ].filter(Boolean).join(" ")}</p>}
      </section>

      {dubai !== undefined && (
        <section aria-labelledby="supply-heading">
          <h2 id="supply-heading" className="section-title">{t("Homes and sales activity")}</h2>
          <p className="mt-1 text-sm text-ink-400">{t("All homes in each area, not only the kind chosen above.")}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
            <Measure icon={DoorOpen} title={t("Homes now")} colors={colors} rows={stock(({ now }) => ({ value: now, text: num(now), hint: t("Finished homes") }))} />
            <Measure icon={Construction} title={t("Being built")} colors={colors} rows={stock((own) => ({ value: own.building, text: num(own.building), hint: addedHint(own) }))} />
            <Measure icon={Repeat} title={t("Sales per 100 apartments, last 12 months")} colors={colors} rows={stock(({ per100, sold }) => ({ value: per100, text: per100?.toFixed(1) ?? "", hint: per100 === null ? t("Too few older apartments") : t("From {sales} of ready homes.", { sales: salesCount(sold) }).replace(/\.$/, "") }))} />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("Counted from the Dubai Land Department's lists of units, buildings and projects. Some homes may be missing. Sales per 100 covers apartments in projects finished at least two years ago, and across Dubai it's {dubai}. A higher figure isn't better by itself.", { dubai: dubai.toFixed(1) })}</p>
        </section>
      )}

      {status && (
        <section aria-label={t("Prices by year")}>
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={t("Ready or off-plan")}>
            {available.map((option) => (
              <button key={option} type="button" aria-pressed={option === status} onClick={() => setStatus(option)}
                className={`focus-ring tap rounded-full border px-3.5 py-1.5 text-sm ${option === status ? "border-gulf-400/40 bg-gulf-400/10 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40"}`}>
                {option === "ready" ? t("Ready") : t("Off-plan")}
              </button>
            ))}
          </div>
          <Suspense fallback={<div className="card h-96 animate-pulse bg-line/[0.03]" aria-label={t("Loading chart")} />}>
            <HistoryChart result={{ history: lines[status] }} slots={chosen.map((item) => item.slot)} note={status === "offPlan" ? t("Off-plan homes only.") : undefined} />
          </Suspense>
        </section>
      )}

      <section aria-labelledby="pages-heading">
        <h2 id="pages-heading" className="flex items-center gap-2 section-title"><ArrowLeftRight className="size-4 text-ink-500" aria-hidden />{words.more}</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {places.map((place) => <li key={place.slug}><a href={pathOf(place.slug, language)} className={chip}><bdi>{place.name}</bdi><ChevronRight className="size-3.5 text-ink-500 rtl:-scale-x-100" aria-hidden /></a></li>)}
          <li><a href={pathOf(null, language)} className={`${chip} font-semibold text-gulf-300`}>{words.all}</a></li>
        </ul>
      </section>
    </AreaShell>
  );
}
