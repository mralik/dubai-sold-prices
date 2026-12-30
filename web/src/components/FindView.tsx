import { ArrowLeftRight, Check, ChevronDown, ChevronRight, History, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import type { FitBuilding } from "../../../server/buildingFitRows";
import type { FindPlace } from "../../../server/findArea";
import type { OffPlanHistory } from "../../../server/offPlanHistory";
import type { PageMeta } from "../api";
import { areaPath, comparePath, findPath } from "../areaRoute";
import { findMatches, lowestBudget, ordersFor, parseBudget, sideFor, usualBudget, usualYield, yieldFor, type Goal, type Match, type Order, type Status, type Wish } from "../findArea";
import { areasWithBuildings, loadBuildingFits } from "../findBuildings";
import { aed, contractsCount, dirhams, keepAmounts, monthLong, num, salesCount, signedPercent } from "../format";
import { getLanguage, t } from "../language";
import { AreaShell, CopyLink, TITLE_ROW, Crumbs } from "./AreaView";
import { BuildingMatches } from "./BuildingMatches";
import { OffPlanCard } from "./OffPlanCard";
import { FIELD } from "./PlacePicker";
import { SavedLink, SaveIcon } from "./SaveButton";

const FIRST_ROWS = 6;
/** Below this many deals, the card says the figures could shift. */
const FEW_DEALS = 50;
const HOME_ORDER = ["apartment", "townhouse", "villa"].flatMap((type) => ["studio", "1", "2", "3", "4", "5+"].map((rooms) => `${type}-${rooms}`));
/** A home is offered when this many areas have figures for it. */
const MIN_PLACES = 3;
const GOALS: Goal[] = ["live", "let", "rent"];

const goalName = (goal: Goal) => (goal === "live" ? t("Buy to live in") : goal === "let" ? t("Buy to rent out") : t("Rent a home"));
const orderName = (order: Order, goal: Goal) => (order === "choice" ? t("Most choice") : order === "yield" ? t("Highest yield") : order === "space" ? t("Most space") : goal === "rent" ? t("Lowest rent") : t("Lowest price"));
const buildingHint = (order: Order) => (order === "choice" ? t("Buildings with the most sales within your budget come first.") : order === "yield" ? t("Buildings where a year's rent is the largest share of the price come first.")
  : order === "space" ? t("Buildings where the usual home is largest come first.") : t("Buildings with the lowest usual price come first."));
const orderHint = (order: Order, goal: Goal) => (order === "choice" ? (goal === "rent" ? t("Areas with the most rentals within your budget come first.") : t("Areas with the most sales within your budget come first."))
  : order === "yield" ? t("Areas where a year's rent is the largest share of the price come first.")
    : order === "space" ? t("Areas where the usual home is largest come first.")
      : goal === "rent" ? t("Areas with the lowest usual rent come first.") : t("Areas with the lowest usual price come first."));

export function homesFor(places: FindPlace[], wish: Pick<Wish, "goal" | "status">): { id: string; label: string }[] {
  return HOME_ORDER.flatMap((id) => {
    const having = places.flatMap((place) => { const home = place.homes.find((item) => item.id === id); return home && sideFor(home, wish) && (wish.goal !== "let" || yieldFor(home, wish.status) !== null) ? [home] : []; });
    return having.length >= MIN_PLACES ? [{ id, label: having[0]!.home }] : [];
  });
}

/** The same for buildings. The names come from the areas, which have every kind of home. */
export function buildingHomes(buildings: FitBuilding[], places: FindPlace[], { goal, status }: Pick<Wish, "goal" | "status">): { id: string; label: string }[] {
  return HOME_ORDER.flatMap((id) => {
    const label = places.flatMap((place) => place.homes).find((home) => home.id === id)?.home;
    const count = buildings.filter((building) => building.homes.some((home) => home.id === id && home[status] && (goal !== "let" || home.yield !== null))).length;
    return label && count >= MIN_PLACES ? [{ id, label }] : [];
  });
}

/** What the address asks for: #goal=let&home=apartment-1&budget=1200000&sort=price, with &show=buildings&area=jvc for buildings. */
export function readFindAddress(hash: string, places: FindPlace[]): Wish & { ownBudget: boolean; show: "areas" | "buildings"; area: string } {
  const params = new URLSearchParams(hash.replace(/^#/, "").replace(/\+/g, "%2B"));
  const goal = GOALS.find((item) => item === params.get("goal")) ?? "live";
  const status: Status = goal !== "rent" && params.get("prices") === "off-plan" ? "offPlan" : "ready";
  const homes = homesFor(places, { goal, status });
  const home = homes.find((item) => item.id === params.get("home"))?.id ?? homes.find((item) => item.id === "apartment-1")?.id ?? homes[0]?.id ?? "apartment-1";
  const budget = parseBudget(params.get("budget") ?? "");
  const order = ordersFor(goal, home).find((item) => item === params.get("sort")) ?? ordersFor(goal, home)[0]!;
  const show = goal !== "rent" && params.get("show") === "buildings" ? "buildings" : "areas";
  return { show, area: show === "buildings" ? params.get("area") ?? "" : "", goal, status, home, order, budget: budget ?? usualBudget(places, { goal, home, status }), ownBudget: budget !== null };
}

/** Why an area is on the list, and what to keep in mind. Each line is a figure from the records. */
export function explain({ place, home, side, share }: Match, goal: Goal, usual: number | null, status: Status = "ready"): { reasons: string[]; history: string[]; cautions: string[] } {
  const deals = goal === "rent" ? contractsCount(side.count) : salesCount(side.count);
  const percent = Math.min(95, Math.round(share * 20) * 5);
  const own = yieldFor(home, status);
  const reasons = [share === 1 ? t("Within your budget: all of {deals}.", { deals }) : t("Within your budget: about {percent}% of {deals}.", { percent, deals })];
  if (goal === "let" && own !== null && usual !== null) {
    const values = { usual: usual.toFixed(1) };
    if (own - usual >= 0.25) reasons.push(t("The yield is higher than usual for this home ({usual}%).", values));
    else if (usual - own < 0.25) reasons.push(t("The yield is about usual for this home ({usual}%).", values));
  }
  // History, not a reason for or against: past growth says little about the next year.
  const history = goal === "rent" || home.change === null ? [] : [Math.abs(home.change) >= 2 ? t("Price per sq ft in the same projects: {change} on a year earlier.", { change: signedPercent(home.change) }) : t("Prices in the same projects are about the same as a year earlier.")];
  // What the same money question looks like for a home that can be let now.
  if (goal === "let" && status === "offPlan" && home.ready && home.yield !== null) history.unshift(t("Ready homes here: {price}, with a {yield}% yield.", { price: aed(home.ready.median), yield: home.yield.toFixed(1) }));
  const cautions: string[] = [];
  if (goal === "let" && own !== null && usual !== null && usual - own >= 0.25) cautions.push(t("The yield is lower than usual for this home ({usual}%).", { usual: usual.toFixed(1) }));
  if (share < 0.6) cautions.push(goal === "rent" ? t("Your budget is close to the usual rent here, so many homes will cost more.") : t("Your budget is close to the usual price here, so many homes will cost more."));
  if (side.count < FEW_DEALS) cautions.push(t("Based on only {deals}, so the figures could shift.", { deals }));
  const offPlan = Math.round((place.offPlan / place.sales) * 100);
  const { onTheWay } = place;
  if (goal !== "rent" && onTheWay && onTheWay.sales > (onTheWay.rented ?? 0)) {
    cautions.push(onTheWay.rented ? t("{count} off-plan sales here aren't handed over yet, against {contracts} yearly rent contracts in 12 months. Many new homes are on the way.", { count: num(onTheWay.sales), contracts: num(onTheWay.rented) })
      : t("{count} off-plan sales here aren't handed over yet, so many new homes are on the way.", { count: num(onTheWay.sales) }));
  } else if (goal !== "rent" && !onTheWay && offPlan >= 60) cautions.push(t("{percent}% of all home sales here were off-plan, so more new homes are on the way.", { percent: offPlan }));
  return { reasons, history, cautions };
}

function Buttons<T extends string>({ label, options, value, onChange }: { label: string; options: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-400" aria-hidden>{label}</p>
      <div role="group" aria-label={label} className="mt-1.5 flex flex-wrap gap-2">
        {options.map((option) => (
          <button key={option.key} type="button" aria-pressed={option.key === value} onClick={() => onChange(option.key)}
            className={`focus-ring tap rounded-full border px-3.5 py-1.5 text-sm transition ${option.key === value ? "border-gulf-400/50 bg-gulf-400/15 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40 hover:text-gulf-300"}`}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function AreaCard({ match, rank, wish, usual }: { match: Match; rank: number; wish: Wish; usual: number | null }) {
  const { place, home, side } = match;
  const { reasons, history, cautions } = explain(match, wish.goal, usual, wish.status);
  const size = home.id.startsWith("apartment") ? [[t("Usual size"), `${num(side.size)} ${t("sq ft")}`] as const] : [];
  const figures = wish.goal === "rent" ? [[t("Usual rent a year"), dirhams(side.median)] as const, ...size]
    : wish.goal === "let" ? [[t("Usual price"), aed(side.median)] as const, ...(home.rent ? [[t("New rent a year"), dirhams(home.rent.median)] as const] : []), [wish.status === "offPlan" ? t("Yield at today's rents") : t("Gross yield"), `${yieldFor(home, wish.status)!.toFixed(1)}%`] as const]
      : [[t("Usual price"), aed(side.median)] as const, ...size];
  return (
    <li className="card px-5 py-5 sm:px-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-line/10 bg-line/[0.04] text-xs font-semibold text-ink-300 tabular-nums" aria-hidden>{rank}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-snug font-bold text-ink-100"><a href={areaPath(place.slug, getLanguage())} className="focus-ring inline-flex items-center gap-1 rounded hover:text-gulf-300"><bdi>{place.name}</bdi><ChevronRight className="size-4 shrink-0 text-ink-500 rtl:-scale-x-100" aria-hidden /></a></h3>
          {place.detail && <p className="text-xs text-ink-500"><span className="inline-block first-letter:uppercase">{place.detail}</span></p>}
        </div>
        <SaveIcon kind="areas" slug={place.slug} name={place.name} home={home.id} offPlan={wish.status === "offPlan"} />
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        {figures.map(([label, value]) => <div key={label}><dt className="text-xs text-ink-400">{label}</dt><dd className="mt-0.5 text-lg font-bold whitespace-nowrap text-ink-100 tabular-nums"><bdi>{value}</bdi></dd></div>)}
      </dl>
      <ul className="mt-4 space-y-1.5 border-t border-line/[0.06] pt-4 text-sm leading-relaxed text-ink-300">
        {reasons.map((text) => <li key={text} className="flex gap-2"><Check className="mt-1 size-4 shrink-0 text-gulf-300" aria-hidden />{keepAmounts(text)}</li>)}
        {history.map((text) => <li key={text} className="flex gap-2"><History className="mt-1 size-4 shrink-0 text-ink-500" aria-hidden />{keepAmounts(text)}</li>)}
        {cautions.map((text) => <li key={text} className="flex gap-2"><TriangleAlert className="mt-1 size-4 shrink-0 text-gold-300" aria-hidden /><span><span className="sr-only">{t("Keep in mind:")} </span>{text}</span></li>)}
      </ul>
    </li>
  );
}

export function FindView({ places, history, meta }: { places: FindPlace[]; history: OffPlanHistory | null; meta: PageMeta | null }) {
  const language = getLanguage();
  const [start] = useState(() => readFindAddress(typeof window === "undefined" ? "" : window.location.hash, places));
  const [goal, setGoal] = useState(start.goal);
  const [chosenStatus, setStatus] = useState(start.status);
  const [chosenHome, setHome] = useState(start.home);
  const [chosenOrder, setOrder] = useState<Order | null>(start.order);
  /** What the visitor typed. Null until then, so the starting budget follows the goal and the home. */
  const [typed, setTyped] = useState<string | null>(start.ownBudget ? num(start.budget) : null);
  const [all, setAll] = useState(false);
  const [chosenShow, setShow] = useState(start.show);
  const [area, setArea] = useState(start.area);
  const [buildings, setBuildings] = useState<FitBuilding[] | null>(null);
  const [failed, setFailed] = useState(false);

  // Rents are recorded for too few buildings to list them.
  const ofBuildings = goal !== "rent" && chosenShow === "buildings";
  // A building's yield compares its own rents and ready prices.
  const status: Status = goal === "rent" || (ofBuildings && goal === "let") ? "ready" : chosenStatus;
  const homes = ofBuildings && buildings ? buildingHomes(buildings, places, { goal, status }) : homesFor(places, { goal, status });
  const home = homes.some((item) => item.id === chosenHome) ? chosenHome : homes[0]?.id ?? chosenHome;
  const homeName = homes.find((item) => item.id === home)?.label ?? "";
  const orders = ordersFor(goal, home);
  const order = chosenOrder && orders.includes(chosenOrder) ? chosenOrder : orders[0]!;
  const read = typed === null ? null : parseBudget(typed);
  const invalid = typed !== null && read === null;
  const budget = read ?? usualBudget(places, { goal, home, status });
  const wish: Wish = { goal, home, status, order, budget };

  const matches = invalid ? [] : findMatches(places, wish);
  const usual = goal === "let" ? usualYield(places, home, status) : null;
  const lowest = matches.length || invalid ? null : lowestBudget(places, wish);
  const shown = all ? matches : matches.slice(0, FIRST_ROWS);
  const query = `#${new URLSearchParams({ goal, home, ...(invalid ? {} : { budget: String(budget) }), sort: order, ...(status === "offPlan" ? { prices: "off-plan" } : {}), ...(ofBuildings ? { show: "buildings", ...(area ? { area } : {}) } : {}) })}`;
  // Keeps the choice when the visitor opens an area and comes back. It never reaches the server.
  useEffect(() => { window.history.replaceState(null, "", query); }, [query]);
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener("hashchange", reload);
    return () => window.removeEventListener("hashchange", reload);
  }, []);

  const load = () => { setFailed(false); loadBuildingFits().then(setBuildings, () => setFailed(true)); };
  useEffect(() => { if (ofBuildings && !buildings) load(); }, [ofBuildings, buildings]);
  const areas = buildings ? areasWithBuildings(buildings) : [];
  // An address can name an area with no buildings to list.
  const chosenArea = !buildings || areas.some(({ slug }) => slug === area) ? area : "";

  const chooseGoal = (next: Goal) => {
    // A budget for buying makes no sense as a yearly rent.
    if ((next === "rent") !== (goal === "rent")) setTyped(null);
    setGoal(next);
    setOrder(null);
    setAll(false);
  };

  return (
    <AreaShell path={(to) => findPath(to) + query} meta={meta}>
      <Crumbs section="find" />
      <div className={TITLE_ROW}>
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Find areas and buildings that fit you")}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("Say what you want and what you can spend. See where past deals match, and why.")}{meta && ` ${t("Sales from {from} to {to}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) })}`}</p>
        </div>
        <CopyLink query={query} />
      </div>

      <section className="card space-y-5 px-5 py-5 sm:px-7" aria-label={t("Your choices")}>
        <Buttons label={t("I want to")} options={GOALS.map((key) => ({ key, label: goalName(key) }))} value={goal} onChange={chooseGoal} />
        {goal !== "rent" && <div className="grid gap-4 sm:grid-cols-2">
          <Buttons label={t("Show me")} options={[{ key: "areas", label: t("Areas") }, { key: "buildings", label: t("Buildings") }]} value={chosenShow} onChange={(next) => { setShow(next); setAll(false); }} />
          {ofBuildings && <div>
            <label htmlFor="find-area" className="block text-xs font-medium text-ink-400">{t("Area")}</label>
            <div className="relative mt-1">
              <select id="find-area" value={chosenArea} disabled={!buildings} onChange={(event) => setArea(event.target.value)} className={`${FIELD} appearance-none border-line/10 pe-9`}>
                {!buildings && area && <option value={area}>…</option>}
                <option value="">{t("All of Dubai")}</option>
                {areas.map((item) => <option key={item.slug} value={item.slug}>{language === "ar" ? item.arabicName : item.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute end-3 top-3.5 size-4 text-ink-500" aria-hidden />
            </div>
          </div>}
        </div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="find-home" className="text-xs font-medium text-ink-400">{t("Home")}</label>
            <div className="relative mt-1">
              <select id="find-home" value={home} onChange={(event) => { setHome(event.target.value); setAll(false); }} className={`${FIELD} appearance-none border-line/10 pe-9`}>
                {homes.map((item) => <option key={item.id} value={item.id}>{item.label.replace(/^./, (letter) => letter.toUpperCase())}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute end-3 top-3.5 size-4 text-ink-500" aria-hidden />
            </div>
          </div>
          <div>
            <label htmlFor="find-budget" className="text-xs font-medium text-ink-400">{goal === "rent" ? t("Most you'd pay a year") : t("Most you'd pay")}</label>
            <div className="relative mt-1" dir="ltr">
              <input id="find-budget" type="text" inputMode="decimal" autoComplete="off" value={typed ?? num(budget)} onChange={(event) => { setTyped(event.target.value); setAll(false); }} onBlur={() => { if (read !== null) setTyped(num(read)); }}
                aria-invalid={invalid} aria-describedby={invalid ? "find-budget-error" : undefined} className={`${FIELD} ${getLanguage() === "en" ? "ps-10" : "pe-14"} ${invalid ? "border-red-400" : "border-line/10"}`} />
              <span className={`pointer-events-none absolute top-3 text-sm text-ink-400 ${getLanguage() === "en" ? "left-3" : "right-3"}`} aria-hidden>{t("AED")}</span>
            </div>
            {invalid && <p id="find-budget-error" className="mt-1 text-xs text-ink-300">{t("Enter an amount, such as {example}.", { example: goal === "rent" ? "90,000" : "1,200,000" })}</p>}
          </div>
        </div>
        {ofBuildings && goal === "let" && <p className="max-w-2xl text-xs leading-relaxed text-ink-400">{t("Only ready homes, in buildings with enough sales and new rent contracts to work out a yield.")}</p>}
        {goal !== "rent" && !(ofBuildings && goal === "let") && <div>
          <Buttons label={t("Ready or off-plan")} options={[{ key: "ready", label: t("Ready") }, { key: "offPlan", label: t("Off-plan") }]} value={status} onChange={(next) => { setStatus(next); setAll(false); }} />
          {goal === "let" && status === "offPlan" && <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-400">{t("An off-plan home earns no rent until it's handed over. This yield compares today's rents for finished homes in the area with the off-plan price. Rents may differ by handover, and a new home may rent for more or less.")}</p>}
          {status === "offPlan" && history && (
            // Not a "#" link: the choices are kept there.
            <button type="button" onClick={() => document.getElementById("off-plan-history")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })} className="focus-ring mt-2 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400"><History className="size-4" aria-hidden />{t("Off-plan or ready: what happened before")}</button>
          )}
        </div>}
        <div>
          <Buttons label={t("What matters most")} options={orders.map((key) => ({ key, label: orderName(key, goal) }))} value={order} onChange={setOrder} />
          <p className="mt-2 text-xs text-ink-500">{ofBuildings ? buildingHint(order) : orderHint(order, goal)}</p>
        </div>
      </section>

      {ofBuildings ? <BuildingMatches key={`${home} ${chosenArea} ${status} ${goal}`} buildings={buildings} failed={failed} wish={wish} area={chosenArea} homeName={homeName} invalid={invalid} onRetry={load} onBudget={(value) => setTyped(num(value))} /> : <section aria-labelledby="matches-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="matches-heading" className="section-title"><span role="status">
            {invalid ? t("Areas that fit") : t("Areas that fit: {count}", { count: matches.length })}{homeName && <span className="font-normal text-ink-400"> · {homeName}</span>}
          </span></h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><SavedLink />{matches.length > 1 && <a href={comparePath(language, matches.slice(0, 4).map(({ place }) => place.slug), home) + (status === "offPlan" ? "&prices=off-plan" : "")} className="focus-ring inline-flex items-center gap-2 rounded-xl bg-gulf-300 px-4 py-2 text-sm font-semibold text-night-850 hover:opacity-90"><ArrowLeftRight className="size-4" aria-hidden />{matches.length > 4 ? t("Compare the first four") : t("Compare these")}</a>}</div>
        </div>
        {!invalid && matches.length === 0 && (
          <div className="card mt-3 px-5 py-5 text-sm leading-relaxed text-ink-300">
            {lowest === null ? t("Too few past deals for this home to suggest an area.") : <>
              <p>{goal === "rent" ? t("No area's usual rent for this home is within your budget. The lowest is about {price}.", { price: dirhams(lowest) }) : t("No area's usual price for this home is within your budget. The lowest is about {price}.", { price: aed(lowest) })}</p>
              <button type="button" onClick={() => setTyped(num(lowest))} className="focus-ring mt-3 rounded-xl border border-line/10 px-4 py-2 font-semibold text-gulf-300 hover:border-gulf-400/40">{t("Use {price}", { price: dirhams(lowest) })}</button>
            </>}
          </div>
        )}
        <ol className="mt-3 grid gap-3 lg:grid-cols-2 lg:gap-4">
          {shown.map((match, i) => <AreaCard key={match.place.slug} match={match} rank={i + 1} wish={wish} usual={usual} />)}
        </ol>
        {matches.length > FIRST_ROWS && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-4 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: matches.length })}</button>}
      </section>}

      {status === "offPlan" && history && <OffPlanCard history={history} dataTo={meta?.dataTo ?? null} />}

      <section className="card space-y-2 px-5 py-5 text-sm leading-relaxed text-ink-400 sm:px-7" aria-labelledby="how-heading">
        <h2 id="how-heading" className="section-title">{t("How this works")}</h2>
        {ofBuildings ? <><p>{t("A building fits when its usual (median) price for this home is within your budget, from at least 10 sales in the last 12 months. Only buildings with their own page are listed. The order follows only what you chose. There is no hidden score.")}</p>
          <p>{t("These are past sales, not homes for sale now. A usual price can hide big differences between floors, views and layouts.")}</p></> : <p>{t("An area fits when its usual (median) price or rent for this home is within your budget, from at least 20 deals in the last 12 months. The order follows only what you chose. There is no hidden score.")}</p>}
        <p>{t("Yields are before service charges, empty months, fees and tax. Past price changes don't tell you what happens next, so they never affect the order.")}</p>
        <p>{ofBuildings ? t("This sorts official records. It isn't advice to buy. The records don't show building quality, schools, transport or views, and only some buildings have an approved service charge listed, so check those before you decide.") : t("This sorts official records. It isn't advice to buy or rent. The records don't show building quality, service charges, schools, transport or views, so check those before you decide.")}</p>
      </section>
    </AreaShell>
  );
}
