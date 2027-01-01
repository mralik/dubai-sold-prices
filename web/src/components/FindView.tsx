import { ArrowLeftRight, Check, ChevronDown, ChevronRight, History, TriangleAlert } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { FitBuilding } from "../../../server/buildingFitRows";
import type { FindPlace, FindPrices } from "../../../server/findArea";
import type { OffPlanHistory } from "../../../server/offPlanHistory";
import type { PageMeta } from "../api";
import { areaPath, comparePath, findPath } from "../areaRoute";
import { budgetPrice } from "../budget";
import { ANY_VILLA, findFew, findMatches, hasMinimum, loadFindPrices, lowestBudget, ordersFor, parseBudget, sideFor, startingMost, usualBudget, usualYield, yieldFor, type Goal, type Match, type Order, type Status, type Wish } from "../findArea";
import { findingHash, readFinding, type Finding } from "../findCommercial";
import { areasWithBuildings, loadBuildingFits } from "../findBuildings";
import { aed, contractsCount, dirhams, keepAmounts, monthLong, num, salesCount, signedPercent } from "../format";
import { getLanguage, t } from "../language";
import { BEDS, salesPath } from "../sales";
import { AreaShell, CopyLink, TITLE_ROW, Crumbs } from "./AreaView";
import { BuildingMatches } from "./BuildingMatches";
import { ChoiceButtons } from "./ChoiceButtons";
import { FewSales } from "./FewSales";
import { FindCommercial } from "./FindCommercial";
import { OffPlanCard } from "./OffPlanCard";
import { FIELD } from "./PlacePicker";
import { SavedLink, SaveIcon } from "./SaveButton";
import { KindSwitch } from "./SalesSwitch";

const FIRST_ROWS = 6;
/** Below this many deals, the card says the figures could shift. */
const FEW_DEALS = 50;
/** The same for the sales inside a price range. */
const FEW_IN_RANGE = 30;
const HOME_ORDER = ["apartment", "townhouse", "villa"].flatMap((type) => ["studio", "1", "2", "3", "4", "5+"].map((rooms) => `${type}-${rooms}`)).concat(ANY_VILLA);
/** A home is offered when this many areas have figures for it. */
const MIN_PLACES = 3;
const GOALS: Goal[] = ["live", "let", "rent"];

const goalName = (goal: Goal) => (goal === "live" ? t("Buy to live in") : goal === "let" ? t("Buy to rent out") : t("Rent a home"));
const orderName = (order: Order, goal: Goal) => (order === "choice" ? (goal === "rent" ? t("Most rentals in budget") : t("Most sales in budget")) : order === "yield" ? t("Highest gross yield") : order === "income" ? t("Highest yearly rent")
  : order === "space" ? t("Largest home") : goal === "rent" ? t("Lowest rent") : t("Lowest price"));
const buildingHint = (order: Order) => (order === "choice" ? t("Buildings with the most sales within your budget come first.") : order === "yield" ? t("Buildings where a year's rent is the largest share of the price come first.")
  : order === "space" ? t("Buildings where the usual home is largest come first.") : t("Buildings with the lowest usual price come first."));
const orderHint = (order: Order, goal: Goal) => (order === "choice" ? (goal === "rent" ? t("Areas with the most rentals within your budget come first.") : t("Areas with the most sales within your budget come first."))
  : order === "yield" ? t("Areas where a year's rent is the largest share of the price come first.")
    : order === "income" ? t("Areas with the highest usual rent on new contracts come first. Areas without enough of them come last.")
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

/** What the address asks for: #goal=let&home=apartment-1&min=900000&budget=1200000&sort=price, with &show=buildings&area=jvc for buildings. */
export function readFindAddress(hash: string, places: FindPlace[]): Wish & { from: number | null; ownBudget: boolean; show: "areas" | "buildings"; area: string } {
  const params = new URLSearchParams(hash.replace(/^#/, "").replace(/\+/g, "%2B"));
  const goal = GOALS.find((item) => item === params.get("goal")) ?? "live";
  const status: Status = goal !== "rent" && params.get("prices") === "off-plan" ? "offPlan" : "ready";
  const homes = homesFor(places, { goal, status });
  const home = homes.find((item) => item.id === params.get("home"))?.id ?? homes.find((item) => item.id === "apartment-1")?.id ?? homes[0]?.id ?? "apartment-1";
  const budget = parseBudget(params.get("budget") ?? "");
  const from = goal === "rent" ? null : parseBudget(params.get("min") ?? "");
  const show = goal !== "rent" && params.get("show") === "buildings" ? "buildings" : "areas";
  const orders = ordersFor(goal, home, show === "buildings");
  const order = orders.find((item) => item === params.get("sort")) ?? orders[0]!;
  return { show, area: show === "buildings" ? params.get("area") ?? "" : "", goal, status, home, order, from, budget: budget ?? startingMost(usualBudget(places, { goal, home, status }), from), ownBudget: budget !== null };
}

/** Why an area is on the list, and what to keep in mind. Each line is a figure from the records. */
export function explain({ place, home, side, share, within, range, includes }: Match, goal: Goal, usual: number | null, status: Status = "ready"): { reasons: string[]; history: string[]; cautions: string[] } {
  const deals = goal === "rent" ? contractsCount(side.count) : salesCount(side.count);
  const percent = Math.min(95, Math.round(share * 20) * 5);
  const own = yieldFor(home, status);
  const reasons = [range ? t("Sold in your price range: {part} of {sales}.", { part: num(within), sales: deals }) : share === 1 ? t("Within your budget: all of {deals}.", { deals }) : t("Within your budget: about {percent}% of {deals}.", { percent, deals })];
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
  if (!range && share < 0.6) cautions.push(goal === "rent" ? t("Your budget is close to the usual rent here, so many homes will cost more.") : t("Your budget is close to the usual price here, so many homes will cost more."));
  if (range ? within < FEW_IN_RANGE : side.count < FEW_DEALS) cautions.push(t("Based on only {deals}, so the figures could shift.", { deals: range ? salesCount(within) : deals }));
  if (includes.length) cautions.push(t("These sales include {places}, listed separately here.", { places: includes.map(({ name }) => name).join(getLanguage() === "ar" ? "، " : ", ") }));
  const offPlan = Math.round((place.offPlan / place.sales) * 100);
  const { onTheWay } = place;
  if (goal !== "rent" && onTheWay && onTheWay.sales > (onTheWay.rented ?? 0)) {
    cautions.push(onTheWay.rented ? t("{count} off-plan sales here aren't handed over yet, against {contracts} yearly rent contracts in 12 months. Many new homes are on the way.", { count: num(onTheWay.sales), contracts: num(onTheWay.rented) })
      : t("{count} off-plan sales here aren't handed over yet, so many new homes are on the way.", { count: num(onTheWay.sales) }));
  } else if (goal !== "rent" && !onTheWay && offPlan >= 60) cautions.push(t("{percent}% of all home sales here were off-plan, so more new homes are on the way.", { percent: offPlan }));
  return { reasons, history, cautions };
}

/** A price in dirhams, with its error beside it. */
function Amount({ id, label, value, placeholder, error, onChange, onBlur }: { id: string; label: string; value: string; placeholder?: string; error: string | null; onChange: (text: string) => void; onBlur: () => void }) {
  const english = getLanguage() === "en";
  return (
    <div>
      <label htmlFor={id} className="text-xs font-medium text-ink-400">{label}</label>
      <div className="relative mt-1" dir="ltr">
        <input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} onBlur={onBlur}
          aria-invalid={error !== null} aria-describedby={error ? `${id}-error` : undefined} className={`${FIELD} ${english ? "ps-12" : "pe-14"} ${error ? "border-red-400" : "border-line/10"}`} />
        <span className={`pointer-events-none absolute top-3 text-sm text-ink-400 ${english ? "left-3" : "right-3"}`} aria-hidden>{t("AED")}</span>
      </div>
      <p id={`${id}-error`} role="status" className="text-xs text-ink-300">{error && <span className="mt-1 block">{error}</span>}</p>
    </div>
  );
}

/** The sales behind a result, one by one. */
function salesFor({ place, home }: Match, wish: Wish): string {
  const [type, rooms] = home.id.split("-") as [string, string];
  return salesPath(getLanguage(), { area: place.slug, type: type === "apartment" ? "apartment" : "villa", beds: BEDS.find((item) => item === rooms) ?? "any", status: wish.status === "offPlan" ? "off-plan" : "ready", priceFrom: wish.from ?? null, priceTo: hasMinimum(wish) ? wish.budget : null });
}

function AreaCard({ match, rank, wish, usual }: { match: Match; rank: number; wish: Wish; usual: number | null }) {
  const { place, home, side } = match;
  const { reasons, history, cautions } = explain(match, wish.goal, usual, wish.status);
  const { range } = match;
  const size = home.id.startsWith("apartment") ? [[range ? t("Usual size, all prices") : t("Usual size"), `${num(side.size)} ${t("sq ft")}`] as const] : [];
  // Rents and yields cover this home in the whole area. Nothing says which of the rents belong to homes in a price range.
  const price = range ? [[t("Usual price in your range"), aed(range.median)] as const, [t("Middle half in your range"), `${aed(range.low)} – ${aed(range.high)}`] as const] : [[t("Usual price"), aed(side.median)] as const];
  const figures = wish.goal === "rent" ? [[t("Usual rent a year"), dirhams(side.median)] as const, ...size]
    : wish.goal === "let" ? [...price, ...(home.rent ? [[range ? t("New rent a year, whole area") : t("New rent a year"), dirhams(home.rent.median)] as const] : []),
      [range ? (wish.status === "offPlan" ? t("Yield at today's rents, whole area") : t("Gross yield, whole area")) : wish.status === "offPlan" ? t("Yield at today's rents") : t("Gross yield"), `${yieldFor(home, wish.status)!.toFixed(1)}%`] as const]
      : [...price, ...size];
  const link = place.page ? areaPath(place.slug, getLanguage()) : salesFor(match, wish);
  return (
    <li className="card px-5 py-5 sm:px-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-line/10 bg-line/[0.04] text-xs font-semibold text-ink-300 tabular-nums" aria-hidden>{rank}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-snug font-bold text-ink-100"><a href={link} className="focus-ring inline-flex items-center gap-1 rounded hover:text-gulf-300"><bdi>{place.name}</bdi><ChevronRight className="size-4 shrink-0 text-ink-500 rtl:-scale-x-100" aria-hidden /></a></h3>
          {place.detail && <p className="text-xs text-ink-500"><span className="inline-block first-letter:uppercase">{place.detail}</span></p>}
        </div>
        {place.page && <SaveIcon kind="areas" slug={place.slug} name={place.name} home={home.id} main={place.main} offPlan={wish.status === "offPlan"} />}
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        {figures.map(([label, value]) => <div key={label}><dt className="text-xs text-ink-400">{label}</dt><dd className="mt-0.5 text-lg font-bold text-ink-100 tabular-nums"><bdi>{value.split(" – ").map((part, i) => <Fragment key={part}>{i > 0 && " – "}<span className="whitespace-nowrap">{part}</span></Fragment>)}</bdi></dd></div>)}
      </dl>
      <ul className="mt-4 space-y-1.5 border-t border-line/[0.06] pt-4 text-sm leading-relaxed text-ink-300">
        {reasons.map((text) => <li key={text} className="flex gap-2"><Check className="mt-1 size-4 shrink-0 text-gulf-300" aria-hidden />{keepAmounts(text)}</li>)}
        {history.map((text) => <li key={text} className="flex gap-2"><History className="mt-1 size-4 shrink-0 text-ink-500" aria-hidden />{keepAmounts(text)}</li>)}
        {cautions.map((text) => <li key={text} className="flex gap-2"><TriangleAlert className="mt-1 size-4 shrink-0 text-gold-300" aria-hidden /><span><span className="sr-only">{t("Keep in mind:")} </span>{text}</span></li>)}
      </ul>
    </li>
  );
}

/** Says why nothing is listed for a price range, and offers only what would show something. */
function NothingInRange({ places, prices, wish, few, onRemove, onStatus, onLive, onAnyVilla }: { places: FindPlace[]; prices: FindPrices | null; wish: Wish; few: boolean; onRemove: () => void; onStatus: () => void; onLive: () => void; onAnyVilla: () => void }) {
  const found = (change: Partial<Wish>) => findMatches(places, { ...wish, order: "choice", ...change }, prices).length;
  const withoutYield = wish.goal === "let" ? found({ goal: "live" }) : 0;
  const anyVilla = wish.home.startsWith("villa-") && wish.home !== ANY_VILLA && found({ goal: "live", home: ANY_VILLA }) > 0;
  const other = found({ status: wish.status === "ready" ? "offPlan" : "ready" }) > 0;
  const actions: [string, () => void][] = [
    ...(withoutYield ? [[t("Show them without a yield"), onLive] as [string, () => void]] : []),
    ...(anyVilla ? [[t("See villas with any bedrooms in this budget"), onAnyVilla] as [string, () => void]] : []),
    ...(other ? [[wish.status === "ready" ? t("See off-plan homes") : t("See ready homes"), onStatus] as [string, () => void]] : []),
    [t("Remove the minimum"), onRemove],
  ];
  return (
    <div className="card mt-3 px-5 py-5 text-sm leading-relaxed text-ink-300">
      <p>{withoutYield ? t("Areas with enough sales in your range: {count}. None has enough new rents to work out a yield.", { count: withoutYield })
        : few ? t("No area has 10 or more sales of this home in your range, so there's no reliable price to show.")
          : t("The records show no sales of this home in your range, in the areas with enough sales to compare.")}{anyVilla && ` ${t("The records leave out the bedrooms for many villas.")}`}</p>
      {anyVilla && wish.goal === "let" && <p className="mt-2 text-ink-400">{t("Villas with any bedrooms are under “Buy to live in”. They have no rental yield, because a yield needs homes with the same bedrooms.")}</p>}
      <div className="mt-3 flex flex-wrap gap-2">{actions.map(([label, act]) => <button key={label} type="button" onClick={act} className="focus-ring rounded-xl border border-line/10 px-4 py-2 font-semibold text-gulf-300 hover:border-gulf-400/40">{label}</button>)}</div>
    </div>
  );
}

/** Homes, offices or shops. The kind is in the address, so Back, a reload and a shared link open the same one. */
export function FindView({ places, history, meta }: { places: FindPlace[]; history: OffPlanHistory | null; meta: PageMeta | null }) {
  const language = getLanguage();
  const [at, setAt] = useState(() => ({ finding: readFinding(typeof window === "undefined" ? "" : window.location.hash), times: 0 }));
  /** What the part below shows, as an address. */
  const [now, setNow] = useState({ query: "", ownBudget: false });
  /** The same, without waiting for the page to draw again. */
  const latest = useRef(now);
  /** How each kind was left. */
  const last = useRef<Partial<Record<Finding, string>>>({});
  useEffect(() => {
    // Reads the new address from the start, with the switch still in focus.
    const read = () => setAt(({ times }) => ({ finding: readFinding(window.location.hash), times: times + 1 }));
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const onAddress = useCallback((query: string, ownBudget: boolean) => {
    // Keeps the choice when the visitor opens an area and comes back. It never reaches the server.
    window.history.replaceState(null, "", query);
    last.current[readFinding(query)] = query;
    latest.current = { query, ownBudget };
    setNow(latest.current);
  }, []);
  const href = (to: Finding) => findPath(language) + findingHash(to, { at: at.finding, ...latest.current }, last.current);

  return (
    <AreaShell path={(to) => findPath(to) + now.query} meta={meta}>
      <Crumbs section="find" />
      <div className={TITLE_ROW}>
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Find areas that fit your budget")}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("Say what you want and what you can spend. See where past deals match, and why.")}{meta && ` ${t("Sales from {from} to {to}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) })}`}</p>
        </div>
        <CopyLink query={now.query} />
      </div>
      <KindSwitch at={at.finding} href={href} />
      {at.finding === "home" ? <FindHomes key={at.times} places={places} history={history} meta={meta} onAddress={onAddress} /> : <FindCommercial key={at.times} onAddress={onAddress} />}
    </AreaShell>
  );
}

function FindHomes({ places, history, meta, onAddress }: { places: FindPlace[]; history: OffPlanHistory | null; meta: PageMeta | null; onAddress: (query: string, ownBudget: boolean) => void }) {
  const language = getLanguage();
  const [start] = useState(() => readFindAddress(typeof window === "undefined" ? "" : window.location.hash, places));
  const [goal, setGoal] = useState(start.goal);
  const [chosenStatus, setStatus] = useState(start.status);
  const [chosenHome, setHome] = useState(start.home);
  const [chosenOrder, setOrder] = useState<Order | null>(start.order);
  /** What the visitor typed. Null until then, so the starting budget follows the goal and the home. */
  const [typed, setTyped] = useState<string | null>(start.ownBudget ? num(start.budget) : null);
  /** The least to pay, as typed. Empty for none. */
  const [typedFrom, setTypedFrom] = useState(start.from === null ? "" : num(start.from));
  const [prices, setPrices] = useState<FindPrices | null>(null);
  const [pricesFailed, setPricesFailed] = useState(false);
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
  const orders = ordersFor(goal, home, ofBuildings);
  const order = chosenOrder && orders.includes(chosenOrder) ? chosenOrder : orders[0]!;
  const read = typed === null ? null : parseBudget(typed);
  const from = goal === "rent" || !typedFrom.trim() ? null : parseBudget(typedFrom);
  const unclear = typed !== null && read === null;
  const unclearFrom = goal !== "rent" && typedFrom.trim() !== "" && from === null;
  const budget = read ?? startingMost(usualBudget(places, { goal, home, status }), from);
  const crossed = !unclear && from !== null && from > budget;
  const invalid = unclear || unclearFrom || crossed;
  const wish: Wish = { goal, home, status, order, budget, from };
  // Areas need every price for a range. They load once a least to pay is set.
  const needsPrices = from !== null && !ofBuildings;
  const waiting = needsPrices && !prices;

  const matches = invalid || waiting ? [] : findMatches(places, wish, prices);
  const few = invalid || waiting ? [] : findFew(places, wish, prices);
  // Only places with a page of their own can be compared.
  const comparable = matches.filter(({ place }) => place.page);
  const usual = goal === "let" ? usualYield(places, home, status) : null;
  const lowest = matches.length || invalid || from !== null ? null : lowestBudget(places, wish);
  const shown = all ? matches : matches.slice(0, FIRST_ROWS);
  const query = `#${new URLSearchParams({ goal, home, ...(from === null || invalid ? {} : { min: String(from) }), ...(invalid ? {} : { budget: String(budget) }), sort: order, ...(status === "offPlan" ? { prices: "off-plan" } : {}), ...(ofBuildings ? { show: "buildings", ...(area ? { area } : {}) } : {}) })}`;
  useEffect(() => { onAddress(query, read !== null); }, [query, read !== null]);

  const load = () => { setFailed(false); loadBuildingFits().then(setBuildings, () => setFailed(true)); };
  useEffect(() => { if (ofBuildings && !buildings) load(); }, [ofBuildings, buildings]);
  const loadPrices = () => { setPricesFailed(false); loadFindPrices().then(setPrices, () => setPricesFailed(true)); };
  useEffect(() => { if (needsPrices && !prices) loadPrices(); }, [needsPrices, prices]);
  const areas = buildings ? areasWithBuildings(buildings) : [];
  // An address can name an area with no buildings to list.
  const chosenArea = !buildings || areas.some(({ slug }) => slug === area) ? area : "";

  const chooseGoal = (next: Goal) => {
    // A budget for buying makes no sense as a yearly rent.
    if ((next === "rent") !== (goal === "rent")) { setTyped(null); setTypedFrom(""); }
    setGoal(next);
    setOrder(null);
    setAll(false);
  };

  return (
    <>
      <section className="card space-y-5 px-5 py-5 sm:px-7" aria-label={t("Your choices")}>
        <ChoiceButtons label={t("I want to")} options={GOALS.map((key) => ({ key, label: goalName(key) }))} value={goal} onChange={chooseGoal} />
        {goal !== "rent" && <div className="grid gap-4 sm:grid-cols-2">
          <ChoiceButtons label={t("Show me")} options={[{ key: "areas", label: t("Areas") }, { key: "buildings", label: t("Buildings") }]} value={chosenShow} onChange={(next) => { setShow(next); setAll(false); }} />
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
        <div className={`grid gap-4 ${goal === "rent" ? "sm:grid-cols-2" : "min-[400px]:grid-cols-2 lg:grid-cols-3"}`}>
          <div className={goal === "rent" ? "" : "min-[400px]:col-span-2 lg:col-span-1"}>
            <label htmlFor="find-home" className="text-xs font-medium text-ink-400">{t("Home")}</label>
            <div className="relative mt-1">
              <select id="find-home" value={home} onChange={(event) => { setHome(event.target.value); setAll(false); }} className={`${FIELD} appearance-none border-line/10 pe-9`}>
                {homes.map((item) => <option key={item.id} value={item.id}>{item.label.replace(/^./, (letter) => letter.toUpperCase())}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute end-3 top-3.5 size-4 text-ink-500" aria-hidden />
            </div>
          </div>
          {goal !== "rent" && <Amount id="find-min" label={t("Minimum price (optional)")} value={typedFrom} placeholder={t("No minimum")} onChange={(text) => { setTypedFrom(text); setAll(false); }} onBlur={() => { if (from !== null) setTypedFrom(num(from)); }}
            error={unclearFrom ? t("Enter an amount, such as {example}, or leave it empty.", { example: "1,200,000" }) : crossed ? t("The minimum is higher than the maximum.") : null} />}
          <Amount id="find-budget" label={goal === "rent" ? t("Most you'd pay a year") : t("Maximum price")} value={typed ?? num(budget)} onChange={(text) => { setTyped(text); setAll(false); }} onBlur={() => { if (read !== null) setTyped(num(read)); }}
            error={unclear ? t("Enter an amount, such as {example}.", { example: goal === "rent" ? "90,000" : "1,200,000" }) : null} />
        </div>
        {home === ANY_VILLA && <p className="max-w-2xl text-xs leading-relaxed text-ink-400">{t("This puts every villa together, small and large, including the many with no bedroom count in the records. Prices differ a lot, so look at the sales behind a figure. There's no rent or yield, because those need homes with the same bedrooms.")}</p>}
        {ofBuildings && goal === "let" && <p className="max-w-2xl text-xs leading-relaxed text-ink-400">{t("Only ready homes, in buildings with enough sales and new rent contracts to work out a yield.")}</p>}
        {goal !== "rent" && !(ofBuildings && goal === "let") && <div>
          <ChoiceButtons label={t("Ready or off-plan")} options={[{ key: "ready", label: t("Ready") }, { key: "offPlan", label: t("Off-plan") }]} value={status} onChange={(next) => { setStatus(next); setAll(false); }} />
          {goal === "let" && status === "offPlan" && <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-400">{t("An off-plan home earns no rent until it's handed over. This yield compares today's rents for finished homes in the area with the off-plan price. Rents may differ by handover, and a new home may rent for more or less.")}</p>}
          {status === "offPlan" && history && (
            // Not a "#" link: the choices are kept there.
            <button type="button" onClick={() => document.getElementById("off-plan-history")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })} className="focus-ring mt-2 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400"><History className="size-4" aria-hidden />{t("Off-plan or ready: what happened before")}</button>
          )}
        </div>}
        <div>
          <ChoiceButtons label={t("What matters most")} options={orders.map((key) => ({ key, label: orderName(key, goal) }))} value={order} onChange={setOrder} />
          <p className="mt-2 text-xs text-ink-500">{ofBuildings ? buildingHint(order) : orderHint(order, goal)}</p>
        </div>
      </section>

      {ofBuildings ? <BuildingMatches key={`${home} ${chosenArea} ${status} ${goal}`} buildings={buildings} failed={failed} wish={wish} area={chosenArea} homeName={homeName} invalid={invalid} onRetry={load} onBudget={(value) => setTyped(num(value))} onRemove={() => setTypedFrom("")} /> : <section aria-labelledby="matches-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="matches-heading" className="section-title"><span role="status">
            {needsPrices && pricesFailed ? t("The prices didn't load.") : waiting && !invalid ? t("Loading the prices…") : invalid ? t("Areas that fit") : t("Areas that fit: {count}", { count: matches.length })}{homeName && <span className="font-normal text-ink-400"> · {homeName}</span>}
          </span></h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><SavedLink />{comparable.length > 1 && <a href={comparePath(language, comparable.slice(0, 4).map(({ place }) => place.slug), home) + (status === "offPlan" ? "&prices=off-plan" : "")} className="focus-ring inline-flex items-center gap-2 rounded-xl bg-gulf-300 px-4 py-2 text-sm font-semibold text-night-850 hover:opacity-90"><ArrowLeftRight className="size-4" aria-hidden />{comparable.length > 4 ? t("Compare the first four") : t("Compare these")}</a>}</div>
        </div>
        {needsPrices && pricesFailed && <button type="button" onClick={loadPrices} className="focus-ring mt-3 rounded-xl border border-line/10 px-4 py-2 text-sm font-semibold text-gulf-300 hover:border-gulf-400/40">{t("Try again")}</button>}
        {from !== null && matches.length > 0 && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-400">{t("Each area listed has at least 10 sales from {from} to {to}.", { from: budgetPrice(from), to: budgetPrice(budget) })}{goal === "let" && ` ${t("The rent and yield cover this home across the whole area, at every price. Homes in your range may rent for more or less.")}`}</p>}
        {!invalid && !waiting && from !== null && matches.length === 0 && <NothingInRange places={places} prices={prices} wish={wish} few={few.length > 0}
          onRemove={() => setTypedFrom("")} onStatus={() => setStatus(status === "ready" ? "offPlan" : "ready")} onLive={() => { setGoal("live"); setOrder(null); }} onAnyVilla={() => { setGoal("live"); setOrder(null); setHome(ANY_VILLA); }} />}
        {!invalid && from === null && matches.length === 0 && (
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
        {few.length > 0 && <FewSales title={t("Areas with fewer than 10 sales in your range: {count}", { count: few.length })} open={matches.length === 0} rows={few.map((match) => ({ slug: match.place.slug, name: match.place.name, href: salesFor(match, wish), within: match.within, count: match.side.count }))} />}
        {!invalid && !waiting && from !== null && <p className="mt-3 max-w-3xl text-xs leading-relaxed text-ink-500">{goal === "let" ? t("Areas with fewer than 20 sales of this home in the last 12 months, or without enough new rents for a yield, aren't listed or counted here.") : t("Areas with fewer than 20 sales of this home in the last 12 months aren't listed or counted here.")}</p>}
      </section>}

      {status === "offPlan" && history && <OffPlanCard history={history} dataTo={meta?.dataTo ?? null} />}

      <section className="card space-y-2 px-5 py-5 text-sm leading-relaxed text-ink-400 sm:px-7" aria-labelledby="how-heading">
        <h2 id="how-heading" className="section-title">{t("How this works")}</h2>
        {ofBuildings ? <><p>{t("A building fits when its usual (median) price for this home is within your budget, from at least 10 sales in the last 12 months. Only buildings with their own page are listed. The order follows only what you chose. There is no hidden score.")}</p>
          <p>{t("These are past sales, not homes for sale now. A usual price can hide big differences between floors, views and layouts.")}</p></> : <p>{t("An area fits when its usual (median) price or rent for this home is within your budget, from at least 20 deals in the last 12 months. The order follows only what you chose. There is no hidden score.")}</p>}
        {goal !== "rent" && <p>{t("With a minimum price as well, a place fits when at least 10 of its sales were in your range, and the price shown is the median of those. Every sale is counted, so nothing is estimated.")}</p>}
        <p>{t("Yields are before service charges, empty months, fees and tax. Past price changes don't tell you what happens next, so they never affect the order.")}</p>
        <p>{ofBuildings ? t("This sorts official records. It isn't advice to buy. The records don't show building quality, schools, transport or views, and only some buildings have an approved service charge listed, so check those before you decide.") : t("This sorts official records. It isn't advice to buy or rent. The records don't show building quality, service charges, schools, transport or views, so check those before you decide.")}</p>
      </section>
    </>
  );
}
