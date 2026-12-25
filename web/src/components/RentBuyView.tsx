import { ChevronDown, House, KeyRound, LineChart as ChartIcon, ListChecks, Search, SlidersHorizontal } from "lucide-react";
import { lazy, Suspense, useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { matchKey } from "../../../server/arabic/letters";
import type { RentBuyHome, RentBuyPlace } from "../../../server/rentOrBuy";
import type { PageMeta } from "../api";
import { areaPath, buildingPath, rentBuyPath } from "../areaRoute";
import { aed, contractsCount, dirhams, num, salesCount, yearsCount } from "../format";
import { getLanguage, t } from "../language";
import { buyingFees, cheaperFrom, DEFAULTS, evenGrowth, MAX_YEARS, minDeposit, monthlyPayment, rentOrBuy, serviceRate, type RentBuyInput } from "../rentBuy";
import { AreaShell, CopyLink, Crumbs } from "./AreaView";

const RentBuyChart = lazy(() => import("./RentBuyChart").then((module) => ({ default: module.RentBuyChart })));

type Key = keyof RentBuyInput;
/** The lowest and highest number each box takes. */
const LIMITS: Record<Key, [number, number]> = {
  price: [50_000, 500_000_000], rent: [1_000, 20_000_000], deposit: [0, 100], rate: [0, 20], loanYears: [1, 25], stay: [1, MAX_YEARS],
  service: [0, 5_000_000], upkeep: [0, 10], selling: [0, 10], savings: [0, 15], priceGrowth: [-15, 20], rentGrowth: [-15, 20],
};
const KEYS = Object.keys(LIMITS) as Key[];
const WHOLE: Key[] = ["loanYears", "stay"];

/** Reads "1,250,000", and Arabic digits. Null when it isn't a number the box takes. */
export function readNumber(text: string, key: Key): number | null {
  const plain = text.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/٫/g, ".").replace(/[,٬\s%]/g, "").replace("−", "-");
  if (!/^-?\d+(\.\d*)?$|^-?\.\d+$/.test(plain)) return null;
  const value = Number(plain);
  const [low, high] = LIMITS[key];
  return value < low || value > high || (WHOLE.includes(key) && !Number.isInteger(value)) ? null : value;
}

const startingInput = (home: RentBuyHome): RentBuyInput => ({
  ...DEFAULTS, deposit: minDeposit(home.price), price: home.price, rent: home.rent, service: Math.round(home.size * serviceRate(home.type) / 100) * 100,
});

/** Shown until the visitor picks a place: the area with some of the most ready sales and rents. */
const FIRST_PLACE = "area:jvc";

/** What the address asks for: #place=area:jvc&home=apartment-1, and any number the visitor changed. */
export function readAddress(hash: string, places: RentBuyPlace[]): { place: RentBuyPlace; home: RentBuyHome; edits: Partial<Record<Key, string>> } {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const place = places.find((item) => item.id === params.get("place")) ?? places.find((item) => item.id === FIRST_PLACE) ?? places[0]!;
  const home = place.homes.find((item) => item.id === params.get("home")) ?? place.homes[0]!;
  const edits = Object.fromEntries(KEYS.flatMap((key) => {
    const text = params.get(key);
    const value = text === null ? null : readNumber(text, key);
    return value === null ? [] : [[key, value >= 1000 ? num(value) : String(value)]];
  }));
  return { place, home, edits };
}

const box = "focus-ring h-11 w-full rounded-xl border bg-night-850 px-3 text-base text-ink-100 tabular-nums";

function PlacePicker({ places, place, onPick }: { places: RentBuyPlace[]; place: RentBuyPlace; onPick: (next: RentBuyPlace) => void }) {
  const [find, setFind] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const id = useId();
  const key = matchKey(find ?? "");
  const nameKey = (item: RentBuyPlace) => matchKey(item.name);
  const found = find === null ? [] : (key ? places.filter((item) => matchKey([item.name, item.within, item.id.replace(/^\w+:|-/g, " ")].filter(Boolean).join(" ")).includes(key))
    .sort((a, b) => Number(nameKey(b).startsWith(key)) - Number(nameKey(a).startsWith(key))) : places).slice(0, 8);
  const pick = (next: RentBuyPlace) => { onPick(next); setFind(null); setActive(0); };
  return (
    <div className="relative">
      <label htmlFor={id} className="text-xs font-medium text-ink-400">{t("Area or building")}</label>
      <div className="relative mt-1">
        <Search className="pointer-events-none absolute start-3 top-3.5 size-4 text-ink-500" aria-hidden />
        <input id={id} type="text" role="combobox" autoComplete="off" aria-expanded={find !== null} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={found[active] ? `${id}-${active}` : undefined}
          value={find ?? place.name} placeholder={t("Find a building or area")}
          onFocus={(event) => { setFind(""); event.target.select(); }}
          onChange={(event) => { setFind(event.target.value); setActive(0); }}
          onBlur={() => setFind(null)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setActive((at) => Math.max(0, Math.min(found.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))); }
            else if (event.key === "Enter" && found[active]) { event.preventDefault(); pick(found[active]!); event.currentTarget.blur(); }
            else if (event.key === "Escape") event.currentTarget.blur();
          }}
          className={`${box} border-line/10 ps-9`} />
      </div>
      {find !== null && (
        <ul id={`${id}-list`} role="listbox" aria-label={t("Area or building")} className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-line/10 bg-night-850 py-1 shadow-xl">
          {found.map((item, index) => (
            // Before the box loses focus, or the list would close first.
            <li key={item.id} id={`${id}-${index}`} role="option" aria-selected={index === active} onMouseDown={(event) => { event.preventDefault(); pick(item); (document.activeElement as HTMLElement | null)?.blur(); }} onMouseEnter={() => setActive(index)}
              className={`cursor-pointer px-3 py-2 text-sm ${index === active ? "bg-gulf-400/10 text-gulf-300" : "text-ink-200"}`}><bdi>{item.name}</bdi>{item.within && <span className="text-xs text-ink-500"> · <bdi>{item.within}</bdi></span>}</li>
          ))}
          {found.length === 0 && <li className="px-3 py-2 text-sm text-ink-400">{t("Nothing by that name with both prices and rents. Choose the area, then type your own numbers.")}</li>}
        </ul>
      )}
    </div>
  );
}

export function RentBuyView({ places, meta }: { places: RentBuyPlace[]; meta: PageMeta | null }) {
  const language = getLanguage();
  const [start] = useState(() => readAddress(typeof window === "undefined" ? "" : window.location.hash, places));
  const [place, setPlace] = useState(start.place);
  const [home, setHome] = useState(start.home);
  const [edits, setEdits] = useState(start.edits);
  const [more, setMore] = useState(() => KEYS.slice(6).some((key) => start.edits[key] !== undefined));
  const [table, setTable] = useState(false);

  // A link to the calculator opened on the calculator itself changes only the part after #.
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener("hashchange", reload);
    return () => window.removeEventListener("hashchange", reload);
  }, []);

  const standard = startingInput(home);
  const read = (key: Key) => (edits[key] === undefined ? standard[key] : readNumber(edits[key]!, key));
  const input = Object.fromEntries(KEYS.map((key) => [key, read(key) ?? standard[key]])) as unknown as RentBuyInput;
  // A large price needs a larger deposit, unless the visitor chose one.
  if (edits.deposit === undefined) input.deposit = minDeposit(input.price);

  const choose = (nextPlace: RentBuyPlace, nextHome: RentBuyHome) => {
    setPlace(nextPlace);
    setHome(nextHome);
    // These belong to the home. The rest is about the visitor.
    setEdits(({ price: _price, rent: _rent, service: _service, ...rest }) => rest);
  };
  const query = `#${new URLSearchParams({ place: place.id, home: home.id, ...Object.fromEntries(KEYS.flatMap((key) => (edits[key] !== undefined && read(key) !== null ? [[key, String(read(key))]] : []))) })}`;

  const costs = rentOrBuy(input);
  const chosen = costs[input.stay - 1]!;
  const gap = chosen.buy.total - chosen.rent.total;
  const close = Math.abs(gap) < 0.05 * Math.max(Math.abs(chosen.buy.total), chosen.rent.total);
  const values = { amount: aed(Math.abs(gap)).replace(/ /g, "\u00a0"), years: yearsCount(input.stay) };
  const verdict = close ? t("Renting and buying cost about the same over {years}.", values)
    : gap > 0 ? t("Renting costs about {amount} less over {years}.", values) : t("Buying costs about {amount} less over {years}.", values);
  const from = cheaperFrom(costs);
  const even = evenGrowth(input);
  const growth = even === null ? null : Math.abs(even) < 0.05 ? t("Both cost the same if prices stay as they are.")
    : even > 0 ? t("For both to cost the same, prices would have to rise about {percent}% a year.", { percent: even.toFixed(1) })
      : t("Both would cost the same even if prices fell about {percent}% a year.", { percent: Math.abs(even).toFixed(1) });
  const loan = input.price * (1 - input.deposit / 100);
  const payment = loan > 0 ? monthlyPayment(loan, input.rate, input.loanYears) : 0;
  const upfront = input.price - loan + buyingFees(input.price, loan);

  const field = (key: Key, label: string, unit: string, hint?: ReactNode, warning?: string | false) => {
    const bad = edits[key] !== undefined && read(key) === null;
    const [low, high] = LIMITS[key];
    return (
      <div>
        <label htmlFor={`rb-${key}`} className="text-xs font-medium text-ink-400">{label}</label>
        <div className="relative mt-1">
          <input id={`rb-${key}`} type="text" inputMode={low < 0 ? "text" : "decimal"} autoComplete="off" dir="ltr" value={edits[key] ?? (["price", "rent", "service"].includes(key) ? num(input[key]) : String(input[key]))}
            onChange={(event) => setEdits((all) => ({ ...all, [key]: event.target.value }))}
            onBlur={() => { const value = read(key); if (edits[key] !== undefined && value !== null && value >= 1000) setEdits((all) => ({ ...all, [key]: num(value) })); }}
            aria-invalid={bad} aria-describedby={`rb-${key}-hint`} className={`${box} pe-14 ${bad ? "border-red-400" : "border-line/10"}`} />
          {/* The box reads left to right in both languages, so its unit is always on the right. */}
          <span className="pointer-events-none absolute top-3 right-3 text-sm text-ink-500" aria-hidden>{unit}</span>
        </div>
        <p id={`rb-${key}-hint`} className={`mt-1 text-xs leading-relaxed ${bad ? "text-red-400" : "text-ink-500"}`}>
          {bad ? t("Enter a number from {low} to {high}.", { low: num(low), high: num(high) })
            : edits[key] !== undefined && input[key] !== standard[key] ? <button type="button" onClick={() => setEdits(({ [key]: _gone, ...rest }) => rest)} className="focus-ring rounded font-medium text-gulf-300 hover:text-gulf-400">{t("Your number. Go back to {value}", { value: standard[key] >= 1000 ? num(standard[key]) : String(standard[key]) })}</button> : hint}
          {!bad && warning && <span className="mt-0.5 block text-gold-200">{warning}</span>}
        </p>
      </div>
    );
  };

  const currency = t("AED");
  const most = Math.max(chosen.buy.total, chosen.rent.total, 1);
  const parts: { label: string; buy: number | null; rent: number | null }[] = [
    { label: t("Rent"), buy: null, rent: chosen.rent.rent },
    { label: t("Mortgage interest"), buy: chosen.buy.interest, rent: null },
    { label: t("Fees when moving in"), buy: chosen.buy.fees, rent: chosen.rent.fees },
    { label: t("Service charge and repairs"), buy: chosen.buy.running, rent: null },
    { label: t("Cost of selling"), buy: chosen.buy.selling, rent: null },
    ...(chosen.buy.value !== 0 ? [{ label: chosen.buy.value > 0 ? t("Fall in the home's price") : t("Rise in the home's price"), buy: chosen.buy.value, rent: null }] : []),
    { label: t("What the money could have earned"), buy: chosen.buy.savings, rent: chosen.rent.savings },
  ];
  const cost = (value: number | null) => (value === null ? "–" : <bdi className="whitespace-nowrap">{value < 0 ? `−${dirhams(-value)}` : dirhams(value)}</bdi>);
  const slug = place.id.replace(/^\w+:/, "");
  const heading = "flex items-center gap-2 text-sm font-semibold text-ink-100";

  return (
    <AreaShell path={(to) => rentBuyPath(to) + query} meta={meta}>
      <Crumbs section="rent-or-buy" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Rent or buy in Dubai?")}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("See what each would cost you for the same home. It starts from real sale prices and rents, and you can change every number.")}</p>
        </div>
        <CopyLink query={query} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section className="card px-5 py-5 sm:px-7" aria-labelledby="home-heading">
          <h2 id="home-heading" className={heading}><House className="size-4 text-ink-500" aria-hidden />{t("The home and you")}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <PlacePicker places={places} place={place} onPick={(next) => choose(next, next.homes.find((item) => item.id === home.id) ?? next.homes[0]!)} />
            <div>
              <label htmlFor="rb-home" className="text-xs font-medium text-ink-400">{t("Home")}</label>
              <div className="relative mt-1">
                <select id="rb-home" value={home.id} onChange={(event) => choose(place, place.homes.find((item) => item.id === event.target.value)!)} className={`${box} appearance-none border-line/10 pe-9`}>
                  {place.homes.map((item) => <option key={item.id} value={item.id}>{item.home}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute end-3 top-3.5 size-4 text-ink-500" aria-hidden />
              </div>
            </div>
            {field("price", t("Price"), currency, t("Median of {sales}, ready homes", { sales: salesCount(home.sales) }))}
            {field("rent", t("Rent a year"), currency, home.rentArea ? t("Median for all of {area}: too few contracts in this building", { area: home.rentArea }) : t("Median of {contracts}, new rents", { contracts: contractsCount(home.contracts) }))}
            {field("deposit", t("Your deposit"), "%", <bdi>{aed(input.price - loan)}</bdi>, input.deposit < minDeposit(input.price) && t("Banks usually need at least {percent}% at this price.", { percent: minDeposit(input.price) }))}
            {field("rate", t("Mortgage rate a year"), "%", t("Three-year fixed offers were around 4% in December 2026. Ask your bank."))}
          </div>
          <div className="mt-5">
            <label htmlFor="rb-stay" className="flex items-baseline justify-between gap-3 text-xs font-medium text-ink-400">{t("How long you'll stay")}<span className="text-base font-semibold text-ink-100">{yearsCount(input.stay)}</span></label>
            <input id="rb-stay" type="range" min={1} max={MAX_YEARS} step={1} value={input.stay} aria-valuetext={yearsCount(input.stay)} onChange={(event) => setEdits((all) => ({ ...all, stay: event.target.value }))} style={{ "--part": `${((input.stay - 1) / (MAX_YEARS - 1)) * 100}%` } as CSSProperties} className="stay-slider focus-ring mt-2 h-6 w-full rounded" />
          </div>
          <button type="button" onClick={() => setMore((open) => !open)} aria-expanded={more} aria-controls="rb-more" className="focus-ring mt-4 inline-flex items-center gap-2 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">
            <SlidersHorizontal className="size-4" aria-hidden />{t("Other costs and assumptions")}<ChevronDown className={`size-4 transition ${more ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {more && (
            <div id="rb-more" className="mt-4 grid gap-4 border-t border-line/[0.06] pt-4 sm:grid-cols-2">
              {field("service", t("Service charge a year"), currency, t("A guess: AED {rate} per sq ft for about {size} sq ft. Ask for the building's real charge.", { rate: serviceRate(home.type), size: num(home.size) }))}
              {field("upkeep", t("Repairs a year"), "%", t("Of the price. Our assumption."))}
              {field("loanYears", t("Mortgage length in years"), "", t("Up to 25 years."))}
              {field("selling", t("Agent's fee when you sell"), "%", t("Of the price, with VAT. Our assumption."))}
              {field("savings", t("What your savings could earn a year"), "%", t("Money put into a home can't earn this. Our assumption."))}
              {field("priceGrowth", t("Change in home prices a year"), "%", t("0 means prices stay as they are. This isn't a forecast."))}
              {field("rentGrowth", t("Change in rent a year"), "%", t("0 means your rent stays the same."))}
            </div>
          )}
        </section>

        <section className="card px-5 py-5 sm:px-7 lg:sticky lg:top-20" aria-labelledby="result-heading">
          <h2 id="result-heading" className={heading}><KeyRound className="size-4 text-ink-500" aria-hidden />{t("What it comes to")}</h2>
          <p className="mt-3 font-display text-2xl leading-snug font-bold text-balance text-ink-100" role="status">{verdict}</p>
          <ul className="mt-5 space-y-4">
            {[{ key: "rent", label: t("Renting"), value: chosen.rent.total, color: "bg-gulf-400" }, { key: "buy", label: t("Buying"), value: chosen.buy.total, color: "bg-gold-400" }].map((bar) => (
              <li key={bar.key} className="text-sm">
                <div className="flex items-baseline justify-between gap-3"><span className="text-ink-300">{bar.label}</span><span className="font-semibold whitespace-nowrap text-ink-100 tabular-nums"><bdi>{bar.value < 0 ? `−${aed(-bar.value)}` : aed(bar.value)}</bdi></span></div>
                <div className="mt-1.5 h-2.5 rounded-full bg-line/[0.06]" aria-hidden><div className={`h-2.5 rounded-full ${bar.color}`} style={{ width: `${Math.max(0, bar.value / most) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("Money you don't get back, plus what it could have earned as savings. Your deposit and the loan you've repaid aren't in it, because they come back when you sell.")}</p>
          <ul className="mt-4 space-y-2 border-t border-line/[0.06] pt-4 text-sm leading-relaxed text-ink-300">
            <li>{from === null ? t("Buying doesn't become the cheaper choice for good within {years}.", { years: yearsCount(MAX_YEARS) }) : from === 1 ? t("Buying costs less however long you stay.") : t("Buying costs less if you stay {years} or longer.", { years: yearsCount(from) })}</li>
            {growth && <li>{growth}</li>}
          </ul>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line/[0.06] pt-4 text-sm">
            <div><dt className="text-xs text-ink-500">{t("Cash needed to buy")}</dt><dd className="mt-0.5 font-semibold text-ink-100 tabular-nums">{aed(upfront)}</dd></div>
            <div><dt className="text-xs text-ink-500">{t("Of which fees")}</dt><dd className="mt-0.5 font-semibold text-ink-100 tabular-nums">{aed(chosen.buy.fees)}</dd></div>
            <div><dt className="text-xs text-ink-500">{t("Mortgage a month")}</dt><dd className="mt-0.5 font-semibold text-ink-100 tabular-nums">{payment ? dirhams(payment) : "–"}</dd></div>
            <div><dt className="text-xs text-ink-500">{t("Rent a month")}</dt><dd className="mt-0.5 font-semibold text-ink-100 tabular-nums">{dirhams(input.rent / 12)}</dd></div>
          </dl>
        </section>
      </div>

      <section className="card px-5 py-5 sm:px-7" aria-labelledby="years-heading">
        <h2 id="years-heading" className={heading}><ChartIcon className="size-4 text-ink-500" aria-hidden />{t("Cost by how long you stay")}</h2>
        <p className="mt-1 text-xs text-ink-500">{t("The dotted line marks your stay. Buying starts high because its fees are paid at once.")}</p>
        <Suspense fallback={<div className="mt-4 h-72 animate-pulse rounded-xl bg-line/[0.03]" aria-label={t("Loading chart")} />}><RentBuyChart costs={costs} stay={input.stay} /></Suspense>
        <button type="button" onClick={() => setTable((open) => !open)} aria-expanded={table} className="focus-ring mt-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-gulf-300 hover:text-gulf-400">{table ? t("Hide the figures") : t("Show the figures")}<ChevronDown className={`size-3.5 transition ${table ? "rotate-180" : ""}`} aria-hidden /></button>
        {table && (
          <table className="mt-3 w-full text-sm text-ink-300 tabular-nums">
            <thead className="text-xs text-ink-500"><tr>{[t("Stay"), t("Renting"), t("Buying")].map((name) => <th key={name} scope="col" className="py-1.5 pe-4 text-start font-medium">{name}</th>)}</tr></thead>
            <tbody>{costs.map(({ year, buy, rent }) => <tr key={year} className="border-t border-line/[0.06]"><th scope="row" className="py-1.5 pe-4 text-start font-medium">{yearsCount(year)}</th><td className="py-1.5 pe-4">{cost(rent.total)}</td><td className="py-1.5">{cost(buy.total)}</td></tr>)}</tbody>
          </table>
        )}
      </section>

      <section className="card px-5 py-5 sm:px-7" aria-labelledby="parts-heading">
        <h2 id="parts-heading" className={heading}><ListChecks className="size-4 text-ink-500" aria-hidden />{t("Where the money goes over {years}", { years: yearsCount(input.stay) })}</h2>
        <table className="mt-3 w-full text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-ink-500"><tr><th scope="col" className="py-2 pe-3 text-start font-medium">{t("Cost")}</th><th scope="col" className="py-2 pe-3 text-end font-medium">{t("Renting")}</th><th scope="col" className="py-2 text-end font-medium">{t("Buying")}</th></tr></thead>
          <tbody>
            {parts.map((part) => <tr key={part.label} className="border-t border-line/[0.06]"><th scope="row" className="py-2.5 pe-3 text-start font-normal text-ink-300">{part.label}</th><td className="py-2.5 pe-3 text-end text-ink-200">{cost(part.rent)}</td><td className="py-2.5 text-end text-ink-200">{cost(part.buy)}</td></tr>)}
            <tr className="border-t border-line/20 font-semibold text-ink-100"><th scope="row" className="py-2.5 pe-3 text-start">{t("Total")}</th><td className="py-2.5 pe-3 text-end">{cost(chosen.rent.total)}</td><td className="py-2.5 text-end">{cost(chosen.buy.total)}</td></tr>
          </tbody>
        </table>
        <div className="mt-3 space-y-2 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
          <p>{t("Buying fees: 4% Dubai Land Department transfer fee, 2% agent plus VAT, the trustee office and title deed, and with a mortgage 0.25% registration, 1% bank fee plus VAT and a valuation. Renting: 5% agent plus VAT, once, and Ejari.")}</p>
          <p>{t("Selling with a mortgage adds the bank's early settlement fee: 1% of what's left, up to AED 10,000.")}</p>
          <p>{t("Not counted: the 5% housing fee, which tenants and owners both pay, moving, furniture, and home or life insurance. The mortgage rate stays the same throughout, but real rates usually change after the fixed years.")}</p>
          <p>{t("Fees are typical ones from published guides, checked in December 2026. This is arithmetic on your numbers, not advice or a forecast.")}</p>
        </div>
      </section>

      <a href={(place.id.startsWith("area:") ? areaPath : buildingPath)(slug, language)} className="focus-ring self-start rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{t("All sold prices for this place")}</a>
    </AreaShell>
  );
}
