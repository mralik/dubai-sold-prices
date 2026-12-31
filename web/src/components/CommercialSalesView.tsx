import { ChevronDown, ReceiptText, RotateCcw, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { KIND_SLUGS, type CommercialKind } from "../../../server/commercial";
import type { AreaName, SalesFile, SalesPlace } from "../../../server/saleRows";
import type { PageMeta } from "../api";
import { commercialPath } from "../areaRoute";
import { commercialHash, commercialSalesPath, oneOf, opensAtAreas, readCommercialChoice, readKind } from "../commercial";
import { parseBudget } from "../findArea";
import { monthLong, monthMedium, num, salesCount } from "../format";
import { getLanguage, isArabic, t } from "../language";
import { readExactSize } from "../priceCheck";
import { buildingsIn, choiceHash, inOrder, matchSales, monthsBetween, NO_CHOICE, PAGE_SIZE, SORTS, summarise, type SalesChoice } from "../sales";
import { AreaShell, CopyLink, TITLE_ROW, Trail } from "./AreaView";
import { PlacePicker } from "./PlacePicker";
import { Amount, COLUMNS, loadSales, Pages, Sale, Select, sortName, Summary } from "./SalesView";
import { SalesByArea } from "./SalesByArea";
import { NoSalesHere, SalesSwitch } from "./SalesSwitch";
import { ErrorState } from "./States";

/** The file with every area (server/commercialPages.ts). */
const ALL = "all";

/** Every office or shop sale, one by one. The page of homes (SalesView) works the same way, with bedrooms. */
export function CommercialSalesView({ places, elsewhere = [], meta, start, initialFile = null }: { places: Record<CommercialKind, SalesPlace[]>; /** Areas with homes, but no offices or shops. */ elsewhere?: AreaName[]; meta: PageMeta | null; /** For tests. */ start?: Partial<SalesChoice> & { kind?: CommercialKind }; initialFile?: SalesFile | null }) {
  const hash = () => (typeof window === "undefined" ? "" : window.location.hash);
  const [kind, setKind] = useState<CommercialKind>(() => start?.kind ?? readKind(hash()));
  /** From the budget box: straight to the results, once they are there. */
  const [toAreas, setToAreas] = useState(() => opensAtAreas(hash()));
  const [choice, setChoice] = useState<SalesChoice>(() => { const { kind: _kind, ...rest } = start ?? {}; return { ...readCommercialChoice(hash()), ...rest }; });
  const [loaded, setLoaded] = useState<{ name: string; file: SalesFile } | null>(initialFile && { name: `${KIND_SLUGS[start?.kind ?? "office"]}-${initialFile.slug}`, file: initialFile });
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  /** Empties the boxes that hold what was typed. */
  const [resets, setResets] = useState(0);
  /** Boxes with an amount that can't be read. The list waits for them, so old figures never look like the new answer. */
  const [wrong, setWrong] = useState(0);
  const countWrong = (change: 1 | -1) => setWrong((count) => count + change);
  const results = useRef<HTMLElement>(null);

  const everywhere: SalesPlace = { id: ALL, name: t("All areas"), within: null, sales: 0, page: false };
  const known = places[kind].find((item) => item.id === choice.area);
  /** An area with sales of another kind only. The page says so, and never shows other areas instead. */
  const nowhere = known ? undefined : [...places[kind === "office" ? "shop" : "office"], ...elsewhere].find((item) => item.id === choice.area);
  const place = known ?? nowhere ?? everywhere;
  const area = place.id === ALL ? null : place.id;
  const name = `${KIND_SLUGS[kind]}-${place.id}`;
  const file = loaded?.name === name ? loaded.file : null;
  const buildings = useMemo(() => (file ? buildingsIn(file) : []), [file]);
  const listed = file && choice.building !== null ? file.projects.find((project) => project.slug === choice.building) : undefined;
  const wish: SalesChoice = { ...choice, area, building: area === choice.area && (!file || listed) ? choice.building : null };
  const { sales, unusual } = useMemo(() => (file ? matchSales(file, wish) : { sales: [], unusual: 0 }), [file, choiceHash({ ...wish, page: 1 })]);
  const missing = area !== choice.area ? t("We couldn't find this area. Showing {area} instead.", { area: place.name })
    : file && choice.building !== null && !listed ? t("We couldn't find this building. Showing all buildings in {area} instead.", { area: place.name }) : null;
  const summary = useMemo(() => (wish.unusual ? [] : summarise(sales)), [sales, wish.unusual]);
  const pages = Math.max(1, Math.ceil(sales.length / PAGE_SIZE));
  const page = file ? Math.min(choice.page, pages) : choice.page;
  const shown = sales.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const query = commercialHash(kind, { ...wish, page });
  // Keeps the choice when the visitor opens another page and comes back. It never reaches the server.
  useEffect(() => { window.history.replaceState(null, "", query || window.location.pathname + window.location.search); }, [query]);
  useEffect(() => {
    const read = () => { setKind(readKind(window.location.hash)); setChoice(readCommercialChoice(window.location.hash)); setResets((count) => count + 1); };
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    let current = true;
    setFailed(false);
    if (nowhere) return;
    loadSales(`commercial-${name}`).then((next) => { if (current) setLoaded({ name, file: next }); }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [name, tries]);

  const change = (next: Partial<SalesChoice>) => setChoice({ ...wish, ...next, page: 1, unusual: next.unusual ?? false });
  // Not while typing: the first digits of a higher price are always lower.
  const tidy = () => setChoice(inOrder);
  const reset = () => { setChoice(NO_CHOICE); setResets((count) => count + 1); };
  const toResults = () => results.current?.scrollIntoView({ block: "start" });
  useEffect(() => { if (toAreas && file) { toResults(); results.current?.focus({ preventScroll: true }); setToAreas(false); } }, [toAreas, file]);
  const toPage = (next: number) => { setChoice({ ...wish, page: next }); toResults(); results.current?.focus({ preventScroll: true }); };
  const everyBuilding = { id: "", name: t("All buildings and projects"), within: null };
  const pickable = [everyBuilding, ...buildings.map((item) => ({ id: item.slug, name: isArabic() ? item.arabicName : item.name, within: salesCount(item.sales) }))];
  const months = meta ? monthsBetween(meta.dataFrom, meta.dataTo) : [];
  const monthOptions = (label: string) => [{ key: "", label }, ...months.map((key) => ({ key, label: monthMedium(key) }))];
  const more = [wish.priceFrom, wish.priceTo, wish.sizeFrom, wish.sizeTo, wish.from, wish.to].filter((value) => value !== null).length;
  const [moreAtStart] = useState(more > 0);
  const badPrice = t("Enter an amount, such as {example}.", { example: "1,200,000" }), badSize = t("Enter a size, such as {example}.", { example: "1,050" });

  return (
    <AreaShell path={(to) => commercialSalesPath(to, kind, { ...wish, page })} meta={meta}>
      <Trail steps={[[t("Offices and shops"), commercialPath(null, getLanguage())]]} here={t("Sales records")} />
      <div className={TITLE_ROW}>
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Office and shop sales records")}</h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("Every registered office and shop sale, one by one. Filter by area, building, price, size or date.")}{meta && ` ${t("Sales from {from} to {to}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) })}`}</p>
        </div>
        <CopyLink query={query} />
      </div>
      <SalesSwitch at={kind} choice={{ ...wish, page }} />
      {/* First, so it is seen before the filters on a phone. */}
      {nowhere && (
        <NoSalesHere message={kind === "office" ? t("There are no office sales in {place} in these records.", { place: nowhere.name }) : t("There are no shop sales in {place} in these records.", { place: nowhere.name })}>
          <button type="button" onClick={() => change({ area: null })} className="focus-ring tap rounded hover:text-gulf-400">{kind === "office" ? t("See office sales across Dubai") : t("See shop sales across Dubai")}</button>
        </NoSalesHere>
      )}

      {/* Above the list, so the names to pick from aren't covered by it. */}
      <section className="card relative z-10 px-5 py-5 sm:px-7" aria-label={t("Your choices")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <PlacePicker places={[everywhere, ...places[kind]]} value={place.name} label={t("Area")} placeholder={t("Find an area")} nothing={t("Nothing by that name")} onPick={({ id }) => change({ area: id === ALL ? null : id, building: null })} />
          <PlacePicker places={pickable} value={listed ? (isArabic() ? listed.arabicName : listed.name) : everyBuilding.name} label={t("Building or project")} placeholder={t("Type a building's name")} nothing={t("Nothing by that name")} onPick={({ id }) => change({ building: id || null })} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Select label={t("Ready or off-plan")} value={wish.status} onChange={(status) => change({ status })} options={[{ key: "any", label: t("Both") }, { key: "ready", label: t("Ready") }, { key: "off-plan", label: t("Off-plan") }]} />
          <Select label={t("Sort by")} value={wish.sort} onChange={(sort) => change({ sort, unusual: wish.unusual })} options={SORTS.map((key) => ({ key, label: sortName(key) }))} />
        </div>
        <details className="group mt-4" open={moreAtStart || undefined}>
          <summary className="focus-ring tap inline-flex cursor-pointer list-none items-center gap-2 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400 [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="size-4" aria-hidden />{t("Price, size and dates")}{more > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-gulf-400/15 px-1.5 text-xs tabular-nums">{more}</span>}<ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden />
          </summary>
          <div key={`${resets}-${name}`} className="mt-4 grid grid-cols-2 gap-4 max-[359px]:flex max-[359px]:flex-col max-[359px]:items-stretch lg:grid-cols-4">
            <Amount label={t("Lowest price (AED)")} value={wish.priceFrom} placeholder={t("Any")} read={parseBudget} error={badPrice} onChange={(priceFrom) => change({ priceFrom })} onLeave={tidy} onWrong={countWrong} />
            <Amount label={t("Highest price (AED)")} value={wish.priceTo} placeholder={t("Any")} read={parseBudget} error={badPrice} onChange={(priceTo) => change({ priceTo })} onLeave={tidy} onWrong={countWrong} />
            <Amount label={t("Smallest size (sq ft)")} value={wish.sizeFrom} placeholder={t("Any")} read={readExactSize} error={badSize} onChange={(sizeFrom) => change({ sizeFrom })} onLeave={tidy} onWrong={countWrong} />
            <Amount label={t("Largest size (sq ft)")} value={wish.sizeTo} placeholder={t("Any")} read={readExactSize} error={badSize} onChange={(sizeTo) => change({ sizeTo })} onLeave={tidy} onWrong={countWrong} />
            <Select label={t("From month")} value={wish.from ?? ""} onChange={(from) => change({ ...inOrder({ ...wish, from: from || null }), unusual: false })} options={monthOptions(t("The start"))} />
            <Select label={t("To month")} value={wish.to ?? ""} onChange={(to) => change({ ...inOrder({ ...wish, to: to || null }), unusual: false })} options={monthOptions(t("The latest"))} />
          </div>
        </details>
        {(choiceHash({ ...wish, page: 1 }) !== "" || wrong > 0) && <button type="button" onClick={reset} className="focus-ring tap mt-4 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-ink-300 hover:text-gulf-300"><RotateCcw className="size-4" aria-hidden />{t("Clear filters")}</button>}
      </section>

      {missing && <p role="alert" className="card flex items-start gap-2.5 border-gold-400/40 px-5 py-4 text-sm text-ink-200 sm:px-7"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-gold-300" aria-hidden />{missing}</p>}

      {nowhere ? null : failed && !file ? <ErrorState message={t("The sales couldn't be loaded. Check your connection and try again.")} onRetry={() => setTries((count) => count + 1)} /> : (
        <section ref={results} tabIndex={-1} className="card scroll-mt-20 overflow-hidden outline-none" aria-labelledby="sales-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 pb-4 sm:px-7">
            <h2 id="sales-heading" className="flex items-center gap-2 section-title"><ReceiptText className="size-4 shrink-0 text-ink-500" aria-hidden />
              <span role="status">{wrong > 0 ? t("Waiting for a correct amount") : !file ? t("Loading sales…") : wish.unusual ? t("Sales that aren't counted: {count}", { count: num(sales.length) }) : t("Matching sales: {count}", { count: num(sales.length) })}</span></h2>
            {!wrong && shown.length > 0 && <p className="text-xs text-ink-400 tabular-nums">{t("Showing {from} to {to}", { from: num((page - 1) * PAGE_SIZE + 1), to: num((page - 1) * PAGE_SIZE + shown.length) })}</p>}
          </div>
          {!wrong && wish.unusual && file && <div className="border-t border-line/[0.06] px-5 py-3 text-sm leading-relaxed text-ink-300 sm:px-7">{t("These look like small parts of a unit, or were registered far below others in the same building. Some are many units registered together at one price. The records don't say why, so no figure on this site counts them.")} <button type="button" onClick={() => change({})} className="focus-ring rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("Back to the other sales")}</button></div>}
          {!wrong && summary.length > 0 && <Summary groups={summary} mixed={false} />}
          {!wrong && file && !wish.unusual && !area && !wish.building && <SalesByArea key={kind} file={file} sales={sales} places={places[kind]} onPick={(next) => { change({ area: next, building: null }); toResults(); results.current?.focus({ preventScroll: true }); }} />}
          {wrong > 0 ? <div className="border-t border-line/[0.06] px-5 py-8 text-sm text-ink-300 sm:px-7">{t("One of the amounts above can't be read, so no sales are shown. Correct it or empty the box.")}</div> : !file ? <div className="h-96 animate-pulse border-t border-line/[0.06] bg-line/[0.02]" /> : shown.length > 0 ? (
            <>
              <div className={`hidden gap-x-4 border-t border-line/[0.06] bg-line/[0.02] px-7 py-2.5 text-xs font-medium text-ink-400 lg:grid ${COLUMNS}`} aria-hidden>
                <span>{t("Date")}</span><span>{t("Building or project")}</span><span>{t("Type")}</span><span className="text-end">{t("Size (sq ft)")}</span><span className="text-end">{t("Price")}</span><span className="text-end">{t("Per sq ft")}</span><span />
              </div>
              <ul className="divide-y divide-line/[0.05] border-t border-line/[0.06]">
                {shown.map((row) => <Sale key={row[0]} file={file} row={row} kind={oneOf(kind)} only={wish.building ? undefined : (building) => { change({ building }); toResults(); }} />)}
              </ul>
              {pages > 1 && <Pages page={page} pages={pages} onPage={toPage} />}
            </>
          ) : <div className="border-t border-line/[0.06] px-5 py-8 text-sm text-ink-300 sm:px-7">{t("No sales match all of these choices. Try a wider price, size or period.")}</div>}
          {!wrong && file && !wish.unusual && unusual > 0 && (
            <p className="flex gap-2 border-t border-line/[0.06] px-5 py-4 text-sm leading-relaxed text-ink-400 sm:px-7"><TriangleAlert className="mt-1 size-4 shrink-0 text-gold-300" aria-hidden /><span>
              {t("Left out: {sales}. They look like small parts of a unit, or were registered far below others in the same building.", { sales: salesCount(unusual) })} <button type="button" onClick={() => change({ unusual: true })} className="focus-ring rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("Show them")}</button></span></p>
          )}
        </section>
      )}
      <p className="text-xs leading-relaxed text-ink-500">{t("Offices and shops registered as commercial units. The records don't include the unit number, floor or fit-out. Prices are as registered with the Dubai Land Department.")}</p>
    </AreaShell>
  );
}
