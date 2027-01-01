import { Building2, ChevronDown, ChevronLeft, ChevronRight, ReceiptText, RotateCcw, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SALE_ROOMS, SALE_TYPES, type AreaName, type SaleRow, type SalesFile, type SalesPlace } from "../../../server/saleRows";
import type { PageMeta } from "../api";
import { areaPath, buildingPath } from "../areaRoute";
import { parseBudget } from "../findArea";
import { dateShort, dirhams, monthLong, monthMedium, num, roomsLabel, salesCount, typeLabel } from "../format";
import { getLanguage, isArabic, t } from "../language";
import { readExactSize } from "../priceCheck";
import { BEDS, buildingsIn, choiceHash, dateOf, inOrder, matchSales, monthsBetween, NO_CHOICE, PAGE_SIZE, pageNumbers, readChoice, SORTS, salesPath, summarise, type SalesChoice, type SalesSummary, type Sort } from "../sales";
import { AreaShell, CopyLink, Crumbs, TITLE_ROW } from "./AreaView";
import { FIELD, PlacePicker } from "./PlacePicker";
import { NoSalesHere, SalesSwitch } from "./SalesSwitch";
import { ErrorState } from "./States";

const SQFT_IN_SQM = 10.7639;
// The table needs a wide screen. Phones and tablets get a compact card for each sale.
export const COLUMNS = "lg:grid-cols-[6.5rem_minmax(0,1.3fr)_minmax(0,1fr)_5.5rem_7.5rem_5rem_1rem]";

export const sortName = (sort: Sort): string => ({
  newest: t("Newest first"), oldest: t("Oldest first"), "price-low": t("Lowest price"), "price-high": t("Highest price"),
  "size-small": t("Smallest size"), "size-large": t("Largest size"), "sqft-low": t("Lowest price per sq ft"), "sqft-high": t("Highest price per sq ft"),
})[sort];

export function Select<T extends string>({ label, value, options, onChange, wide = false }: { label: string; value: T; options: { key: T; label: string }[]; onChange: (next: T) => void; /** A whole row on phones, for long choices. In Arabic every one has it. */ wide?: boolean }) {
  return (
    <label className={`block min-w-0 ${wide ? "max-sm:col-span-2" : "rtl:max-sm:col-span-2"}`}>
      <span className="text-xs font-medium text-ink-400">{label}</span>
      <span className="relative mt-1 block">
        <select value={value} onChange={(event) => onChange(event.target.value as T)} className={`${FIELD} appearance-none truncate border-line/10 pe-9`}>
          {options.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute end-3 top-3.5 size-4 text-ink-500" aria-hidden />
      </span>
    </label>
  );
}

/** A number to filter by. It's used as soon as it can be read, and only complained about once the visitor has left the box. */
export function Amount({ label, value, placeholder, read, error, onChange, onLeave, onWrong }: { label: string; value: number | null; placeholder: string; read: (text: string) => number | null; error: string; onChange: (next: number | null) => void; /** The visitor has finished with the box. */ onLeave: () => void; /** 1 when what was typed can't be read, and -1 when that's over. */ onWrong: (change: 1 | -1) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const wrong = left && typed !== null;
  // Also over when the box is emptied for another place.
  useEffect(() => { if (!wrong) return; onWrong(1); return () => onWrong(-1); }, [wrong]);
  return (
    <label className="block min-w-0">
      <span className="text-xs font-medium text-ink-400">{label}</span>
      <input type="text" inputMode="decimal" autoComplete="off" dir="ltr" style={isArabic() ? { textAlign: "right" } : undefined} value={typed ?? (value === null ? "" : value.toLocaleString("en-US", { maximumFractionDigits: 2 }))} placeholder={placeholder} aria-invalid={wrong}
        onChange={(event) => {
          const text = event.target.value;
          setTyped(text);
          setLeft(false);
          const next = read(text);
          if (next !== null || text.trim() === "") onChange(next);
        }}
        onBlur={() => {
          // Nothing typed: the filter stays as it was.
          if (typed !== null && (typed.trim() === "" || read(typed) !== null)) setTyped(null);
          else if (typed !== null) { setLeft(true); onChange(null); }
          onLeave();
        }}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
        className={`${FIELD} mt-1 ${wrong ? "border-red-400" : "border-line/10"}`} />
      {wrong && <span role="alert" className="mt-1 block text-xs text-ink-300">{error}</span>}
    </label>
  );
}

function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return <div className={wide ? "col-span-2" : ""}><dt className="text-xs text-ink-500">{label}</dt><dd className="mt-0.5 text-ink-200">{children}</dd></div>;
}

export function Sale({ file, row, kind, only }: { file: SalesFile; row: SaleRow; /** What was sold, when it isn't a home. */ kind?: string; /** Lists only this building. Missing when it already does. */ only?: (building: string) => void }) {
  const [id, , areaAt, projectAt, type, rooms, offPlan, size, price, perSqft, unusual] = row;
  const nameOf = (item: { name: string; arabicName: string }) => (isArabic() ? item.arabicName : item.name);
  const project = file.projects[projectAt];
  const area = nameOf(file.areas[areaAt]!);
  const bedrooms = SALE_ROOMS[rooms]!;
  const home = kind ?? `${typeLabel(SALE_TYPES[type]!)}${bedrooms === "unknown" ? "" : ` · ${roomsLabel(bedrooms)}`}`;
  const date = dateShort(dateOf(file, row));
  const link = "focus-ring tap inline-flex items-center gap-1 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400";
  return (
    <li>
      <details className="group">
        <summary className={`focus-ring grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-5 py-3 text-sm tabular-nums hover:bg-line/[0.03] sm:px-7 [&::-webkit-details-marker]:hidden ${COLUMNS}`}>
          <span className="order-5 text-xs text-ink-500 lg:order-none lg:text-sm lg:text-ink-400">{date}</span>
          <span className="order-1 min-w-0 font-medium text-ink-100 lg:order-none">{project ? <bdi>{nameOf(project)}</bdi> : <><bdi>{area}</bdi><span className="block text-xs font-normal text-ink-500">{t("No project name")}</span></>}</span>
          <span className="order-3 min-w-0 text-xs text-ink-400 lg:order-none lg:text-sm lg:text-ink-300">{home}<span className="text-ink-500"> · {offPlan ? t("Off-plan") : t("Ready")}</span><span className="lg:hidden"> · <span className="whitespace-nowrap">{num(size)} {t("sq ft")}</span></span>
            {unusual === 1 && <span className="ms-2 inline-block rounded-md border border-gold-400/40 bg-gold-400/10 px-1.5 text-[11px] font-medium whitespace-nowrap text-gold-200">{t("Not counted")}</span>}</span>
          <span className="hidden text-end whitespace-nowrap text-ink-300 lg:block">{num(size)}</span>
          <span className="order-2 text-end font-semibold whitespace-nowrap text-gold-200 lg:order-none">{dirhams(price)}</span>
          <span className="order-4 text-end text-xs whitespace-nowrap text-ink-500 lg:order-none lg:text-sm lg:text-ink-300">{num(perSqft)}<span className="lg:hidden">/{t("sq ft")}</span></span>
          <ChevronDown className="order-6 size-4 self-center justify-self-end text-ink-500 transition group-open:rotate-180 lg:order-none" aria-hidden />
        </summary>
        <div className="border-t border-line/[0.05] bg-line/[0.02] px-5 py-4 sm:px-7">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm tabular-nums sm:grid-cols-4">
            <Fact label={t("Registered price")}>{dirhams(price)}</Fact>
            <Fact label={t("Size")}>{num(size)} {t("sq ft")}<span className="block text-xs text-ink-500">{num(size / SQFT_IN_SQM)} {t("sq m")}</span></Fact>
            <Fact label={t("Price per sq ft")}>{dirhams(perSqft)}<span className="block text-xs text-ink-500">{t("{price} per sq m", { price: dirhams(price / (size / SQFT_IN_SQM)) })}</span></Fact>
            <Fact label={t("Registered on")}>{date}</Fact>
            <Fact label={t("Official area")}><bdi>{area}</bdi></Fact>
            <Fact label={t("Transaction number")} wide><bdi dir="ltr" className="whitespace-nowrap">{id}</bdi></Fact>
          </dl>
          {project && (project.page || only) && <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            {project.page && <a href={buildingPath(project.page, getLanguage())} className={link}><Building2 className="size-4" aria-hidden />{t("Prices in this building")}</a>}
            {only && <button type="button" onClick={() => only(project.slug)} className={link}>{t("Show only this building")}</button>}
          </p>}
        </div>
      </details>
    </li>
  );
}

/** The usual figures of every matching sale. */
export function Summary({ groups, mixed }: { groups: SalesSummary[]; mixed: boolean }) {
  const figure = (value: string, few: boolean) => (few ? <span className="text-sm font-normal text-ink-500">{t("Too few sales")}</span> : value);
  return (
    <div className="border-t border-line/[0.06] px-5 py-4 sm:px-7">
      <div className={`grid gap-x-10 gap-y-5 ${groups.length > 1 ? "md:grid-cols-2" : ""}`}>
        {groups.map(({ offPlan, count, price, perSqft, size }) => (
          <section key={String(offPlan)} aria-label={offPlan ? t("Off-plan") : t("Ready")}>
            <h3 className="text-sm font-semibold text-ink-200">{offPlan ? t("Off-plan") : t("Ready")}<span className="font-normal text-ink-500"> · {salesCount(count)}</span></h3>
            <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-3 lg:gap-x-8">
              {([[t("Median price"), dirhams(price), price === null], [t("Median per sq ft"), dirhams(perSqft), perSqft === null], [t("Median size"), `${num(size)} ${t("sq ft")}`, size === null]] as const).map(([label, value, few]) => (
                <div key={label}><dt className="text-xs text-ink-400">{label}</dt><dd className="mt-0.5 text-base font-bold whitespace-nowrap text-ink-100 tabular-nums max-[420px]:text-sm lg:text-lg">{figure(value, few)}</dd></div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {mixed && <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("This mixes different kinds of homes. Choose a type and bedrooms for figures you can compare.")}</p>}
    </div>
  );
}

export function Pages({ page, pages, onPage }: { page: number; pages: number; onPage: (next: number) => void }) {
  const button = "focus-ring inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-xl border px-2.5 text-sm font-semibold tabular-nums disabled:opacity-40";
  const plain = "border-line/10 bg-line/[0.03] text-ink-300 enabled:hover:border-gulf-400/40 enabled:hover:text-gulf-300";
  return (
    <nav aria-label={t("Pages of sales")} className="flex flex-wrap items-center justify-center gap-1.5 border-t border-line/[0.06] px-3 py-4">
      <button type="button" disabled={page === 1} onClick={() => onPage(page - 1)} className={`${button} ${plain}`}><ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden /><span className="max-sm:sr-only">{t("Previous")}</span></button>
      {/* Phones have no room for the numbers. */}
      <span className="px-2 text-sm text-ink-300 tabular-nums sm:hidden">{t("Page {page} of {pages}", { page: num(page), pages: num(pages) })}</span>
      <ol className="hidden items-center gap-1.5 sm:flex">
        {pageNumbers(page, pages).map((item, i) => <li key={item || `gap-${i}`}>{item === 0 ? <span className="px-1 text-ink-500">…</span>
          : <button type="button" aria-label={t("Page {page}", { page: item })} aria-current={item === page ? "page" : undefined} onClick={() => onPage(item)} className={`${button} ${item === page ? "border-gulf-400/50 bg-gulf-400/15 text-gulf-300" : plain}`}>{num(item)}</button>}</li>)}
      </ol>
      <button type="button" disabled={page === pages} onClick={() => onPage(page + 1)} className={`${button} ${plain}`}><span className="max-sm:sr-only">{t("Next")}</span><ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden /></button>
    </nav>
  );
}

const fileCache = new Map<string, Promise<SalesFile>>();
/** Each place is read once. A failed read can be tried again. */
export function loadSales(slug: string): Promise<SalesFile> {
  let file = fileCache.get(slug);
  if (!file) {
    file = fetch(`/records/${slug}.json`).then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<SalesFile>;
    });
    file.catch(() => fileCache.delete(slug));
    fileCache.set(slug, file);
  }
  return file;
}

export function SalesView({ places, elsewhere = [], meta, start, initialFile = null }: { places: SalesPlace[]; /** Areas with offices or shops, but no homes. */ elsewhere?: AreaName[]; meta: PageMeta | null; /** For tests. */ start?: Partial<SalesChoice>; initialFile?: SalesFile | null }) {
  const [choice, setChoice] = useState<SalesChoice>(() => ({ ...readChoice(typeof window === "undefined" ? "" : window.location.hash), ...start }));
  const [file, setFile] = useState(initialFile);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  /** Empties the boxes that hold what was typed. */
  const [resets, setResets] = useState(0);
  /** Boxes with an amount that can't be read. The list waits for them, so old figures never look like the new answer. */
  const [wrong, setWrong] = useState(0);
  const countWrong = (change: 1 | -1) => setWrong((count) => count + change);
  const results = useRef<HTMLElement>(null);

  const known = places.find((item) => item.id === choice.area);
  /** An area with sales of offices or shops only. The page says so, and never shows another area's homes instead. */
  const nowhere = known ? undefined : elsewhere.find((item) => item.id === choice.area);
  const place = known ?? nowhere ?? places[0]!;
  const ready = file?.slug === place.id ? file : null;
  const buildings = useMemo(() => (ready ? buildingsIn(ready) : []), [ready]);
  const listed = ready && choice.building !== null ? ready.projects.find((project) => project.slug === choice.building) : undefined;
  // A building this place doesn't have is left out, and the address then says so too.
  const wish: SalesChoice = { ...choice, area: place.id, building: place.id === choice.area && (!ready || listed) ? choice.building : null };
  /** Without an area nobody chose, so offices and shops don't open with it. */
  const own: SalesChoice = { ...wish, area: (known ?? nowhere)?.id ?? null };
  const { sales, unusual } = useMemo(() => (ready ? matchSales(ready, wish) : { sales: [], unusual: 0 }), [ready, choiceHash({ ...wish, page: 1 })]);
  /** What a link asked for that isn't here. It goes once the visitor chooses something. */
  const missing = choice.area !== null && place.id !== choice.area ? t("We couldn't find this area. Showing {area} instead.", { area: place.name })
    : ready && choice.building !== null && !listed ? t("We couldn't find this building. Showing all buildings in {area} instead.", { area: place.name }) : null;
  const summary = useMemo(() => (wish.unusual ? [] : summarise(sales)), [sales, wish.unusual]);
  const mixed = wish.building === null && (wish.type === "any" || wish.beds === "any");
  const pages = Math.max(1, Math.ceil(sales.length / PAGE_SIZE));
  const page = ready ? Math.min(choice.page, pages) : choice.page;
  const shown = sales.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const query = choiceHash({ ...own, page });
  // Keeps the choice when the visitor opens a building and comes back. It never reaches the server.
  useEffect(() => { window.history.replaceState(null, "", query || window.location.pathname + window.location.search); }, [query]);
  useEffect(() => {
    const read = () => { setChoice(readChoice(window.location.hash)); setResets((count) => count + 1); };
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    let current = true;
    setFailed(false);
    if (nowhere) return;
    loadSales(place.id).then((next) => { if (current) setFile(next); }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [place.id, tries]);

  const change = (next: Partial<SalesChoice>) => setChoice({ ...own, ...(next.building && { area: place.id }), ...next, page: 1, unusual: next.unusual ?? false });
  // Not while typing: the first digits of a higher price are always lower.
  const tidy = () => setChoice(inOrder);
  const reset = () => { setChoice({ ...NO_CHOICE, area: own.area }); setResets((count) => count + 1); };
  const toPage = (next: number) => {
    setChoice({ ...own, page: next });
    results.current?.scrollIntoView({ block: "start" });
    results.current?.focus({ preventScroll: true });
  };
  const everyBuilding = { id: "", name: t("All buildings and projects"), within: null };
  const pickable = [everyBuilding, ...buildings.map((item) => ({ id: item.slug, name: isArabic() ? item.arabicName : item.name, within: salesCount(item.sales) }))];
  const months = meta ? monthsBetween(meta.dataFrom, meta.dataTo) : [];
  const monthOptions = (label: string) => [{ key: "", label }, ...months.map((key) => ({ key, label: monthMedium(key) }))];
  const more = [wish.priceFrom, wish.priceTo, wish.sizeFrom, wish.sizeTo, wish.from, wish.to].filter((value) => value !== null).length;
  const [moreAtStart] = useState(more > 0);
  const changed = choiceHash({ ...wish, area: null, page: 1 }) !== "";
  const badPrice = t("Enter an amount, such as {example}.", { example: "1,200,000" });
  const badSize = t("Enter a size, such as {example}.", { example: "1,050" });

  return (
    <AreaShell path={(to) => salesPath(to, { ...own, page })} meta={meta}>
      <Crumbs section="sales" />
      <div className={TITLE_ROW}>
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Sales records")}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("Registered home sales, one by one. Choose an area, then filter by building, home, price, size or date.")}{meta && ` ${t("Sales from {from} to {to}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) })}`}</p>
        </div>
        {/* With the area, as another one may have the most sales later. */}
        <CopyLink query={choiceHash({ ...wish, page })} />
      </div>
      <SalesSwitch at="home" choice={{ ...own, page }} />
      {/* First, so it is seen before the filters on a phone. */}
      {nowhere && (
        <NoSalesHere message={t("There are no home sales in {place} in these records.", { place: nowhere.name })}>
          <a href={areaPath(null, getLanguage())} className="focus-ring tap rounded hover:text-gulf-400">{t("Home prices by area")}</a>
        </NoSalesHere>
      )}

      {/* Above the list, so the names to pick from aren't covered by it. */}
      <section className="card relative z-10 px-5 py-5 sm:px-7" aria-label={t("Your choices")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <PlacePicker places={places} value={place.name} label={t("Area")} placeholder={t("Find an area")} nothing={t("Nothing by that name")} onPick={({ id }) => change({ area: id, building: null })} />
          <PlacePicker places={pickable} value={listed ? (isArabic() ? listed.arabicName : listed.name) : everyBuilding.name} label={t("Building or project")} placeholder={t("Type a building's name")} nothing={t("Nothing by that name")} onPick={({ id }) => change({ building: id || null })} />
        </div>
        {own.area === null && <p className="mt-2 text-xs leading-relaxed text-ink-400">{t("Homes are listed one area at a time, starting with the area with the most sales.")}</p>}
        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Select wide label={t("Type")} value={wish.type} onChange={(type) => change({ type })} options={[{ key: "any", label: t("All homes") }, { key: "apartment", label: t("Apartments") }, { key: "villa", label: t("Villas and townhouses") }]} />
          <Select label={t("Bedrooms")} value={wish.beds} onChange={(beds) => change({ beds })} options={[{ key: "any", label: t("Any") }, ...BEDS.map((key) => ({ key: key as string, label: roomsLabel(key) }))]} />
          <Select label={t("Ready or off-plan")} value={wish.status} onChange={(status) => change({ status })} options={[{ key: "any", label: t("Both") }, { key: "ready", label: t("Ready") }, { key: "off-plan", label: t("Off-plan") }]} />
          <Select wide label={t("Sort by")} value={wish.sort} onChange={(sort) => change({ sort, unusual: wish.unusual })} options={SORTS.map((key) => ({ key, label: sortName(key) }))} />
        </div>
        <details className="group mt-4" open={moreAtStart || undefined}>
          <summary className="focus-ring tap inline-flex cursor-pointer list-none items-center gap-2 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400 [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="size-4" aria-hidden />{t("Price, size and dates")}{more > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-gulf-400/15 px-1.5 text-xs tabular-nums">{more}</span>}<ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden />
          </summary>
          <div key={`${resets}-${place.id}`} className="mt-4 grid grid-cols-2 gap-4 max-[359px]:flex max-[359px]:flex-col max-[359px]:items-stretch lg:grid-cols-4">
            <Amount label={t("Lowest price (AED)")} value={wish.priceFrom} placeholder={t("Any")} read={parseBudget} error={badPrice} onChange={(priceFrom) => change({ priceFrom })} onLeave={tidy} onWrong={countWrong} />
            <Amount label={t("Highest price (AED)")} value={wish.priceTo} placeholder={t("Any")} read={parseBudget} error={badPrice} onChange={(priceTo) => change({ priceTo })} onLeave={tidy} onWrong={countWrong} />
            <Amount label={t("Smallest size (sq ft)")} value={wish.sizeFrom} placeholder={t("Any")} read={readExactSize} error={badSize} onChange={(sizeFrom) => change({ sizeFrom })} onLeave={tidy} onWrong={countWrong} />
            <Amount label={t("Largest size (sq ft)")} value={wish.sizeTo} placeholder={t("Any")} read={readExactSize} error={badSize} onChange={(sizeTo) => change({ sizeTo })} onLeave={tidy} onWrong={countWrong} />
            <Select label={t("From month")} value={wish.from ?? ""} onChange={(from) => change({ ...inOrder({ ...wish, from: from || null }), unusual: false })} options={monthOptions(t("The start"))} />
            <Select label={t("To month")} value={wish.to ?? ""} onChange={(to) => change({ ...inOrder({ ...wish, to: to || null }), unusual: false })} options={monthOptions(t("The latest"))} />
          </div>
        </details>
        {(changed || wrong > 0) && <button type="button" onClick={reset} className="focus-ring tap mt-4 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-ink-300 hover:text-gulf-300"><RotateCcw className="size-4" aria-hidden />{t("Clear filters")}</button>}
      </section>

      {missing && <p role="alert" className="card flex items-start gap-2.5 border-gold-400/40 px-5 py-4 text-sm text-ink-200 sm:px-7"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-gold-300" aria-hidden />{missing}</p>}

      {nowhere ? null : failed && !ready ? <ErrorState message={t("The sales couldn't be loaded. Check your connection and try again.")} onRetry={() => setTries((count) => count + 1)} /> : (
        <section ref={results} tabIndex={-1} className="card scroll-mt-20 overflow-hidden outline-none" aria-labelledby="sales-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 pb-4 sm:px-7">
            <h2 id="sales-heading" className="flex items-center gap-2 section-title"><ReceiptText className="size-4 shrink-0 text-ink-500" aria-hidden />
              <span role="status">{wrong > 0 ? t("Waiting for a correct amount") : !ready ? t("Loading sales…") : wish.unusual ? t("Unusually low prices: {count}", { count: num(sales.length) }) : t("Matching sales: {count}", { count: num(sales.length) })}</span></h2>
            {!wrong && shown.length > 0 && <p className="text-xs text-ink-400 tabular-nums">{t("Showing {from} to {to}", { from: num((page - 1) * PAGE_SIZE + 1), to: num((page - 1) * PAGE_SIZE + shown.length) })}</p>}
          </div>
          {!wrong && wish.unusual && ready && <div className="border-t border-line/[0.06] px-5 py-3 text-sm leading-relaxed text-ink-300 sm:px-7">{t("These were registered far below similar homes in the same building or project. Some look like a sale of only a share in a home. The records don't say why, so no figure on this site counts them.")} <button type="button" onClick={() => change({})} className="focus-ring rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("Back to the other sales")}</button></div>}
          {!wrong && summary.length > 0 && <Summary groups={summary} mixed={mixed} />}
          {wrong > 0 ? <div className="border-t border-line/[0.06] px-5 py-8 text-sm text-ink-300 sm:px-7">{t("One of the amounts above can't be read, so no sales are shown. Correct it or empty the box.")}</div> : !ready ? <div className="h-96 animate-pulse border-t border-line/[0.06] bg-line/[0.02]" /> : shown.length > 0 ? (
            <>
              <div className={`hidden gap-x-4 border-t border-line/[0.06] bg-line/[0.02] px-7 py-2.5 text-xs font-medium text-ink-400 lg:grid ${COLUMNS}`} aria-hidden>
                <span>{t("Date")}</span><span>{t("Building or project")}</span><span>{t("Home")}</span><span className="text-end">{t("Size (sq ft)")}</span><span className="text-end">{t("Price")}</span><span className="text-end">{t("Per sq ft")}</span><span />
              </div>
              <ul className="divide-y divide-line/[0.05] border-t border-line/[0.06]">
                {shown.map((row) => <Sale key={row[0]} file={ready} row={row} only={wish.building ? undefined : (building) => { change({ building }); results.current?.scrollIntoView({ block: "start" }); }} />)}
              </ul>
              {pages > 1 && <Pages page={page} pages={pages} onPage={toPage} />}
            </>
          ) : <div className="border-t border-line/[0.06] px-5 py-8 text-sm text-ink-300 sm:px-7">{t("No sales match all of these choices. Try a wider price, size or period.")}</div>}
          {!wrong && ready && !wish.unusual && unusual > 0 && (
            <p className="flex gap-2 border-t border-line/[0.06] px-5 py-4 text-sm leading-relaxed text-ink-400 sm:px-7"><TriangleAlert className="mt-1 size-4 shrink-0 text-gold-300" aria-hidden /><span>
              {t("Left out: {sales} registered far below similar homes in the same building or project. The records don't say why.", { sales: salesCount(unusual) })} <button type="button" onClick={() => change({ unusual: true })} className="focus-ring rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("Show them")}</button></span></p>
          )}
        </section>
      )}
      <p className="text-xs leading-relaxed text-ink-500">{t("Homes only. The records don't include the unit number, floor or view. Prices are as registered with the Dubai Land Department.")} {t("Not included: sales registered below AED 100 or above AED 20,000 per sq ft, and the few apartments recorded without a number of bedrooms, such as penthouses.")}</p>
    </AreaShell>
  );
}
