import { Check, ChevronRight, RotateCcw, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { KIND_SLUGS } from "../../../server/commercial";
import type { SalesFile } from "../../../server/saleRows";
import { LOW_SAMPLE_THRESHOLD } from "../../../server/thresholds";
import { commercialPath } from "../areaRoute";
import { commercialSalesPath, kindName, opensAtAreas } from "../commercial";
import { parseBudget } from "../findArea";
import { commercialFindHash, findCommercial, ORDERS, readCommercialWish, type CommercialArea, type CommercialGroup, type CommercialOrder, type CommercialWish } from "../findCommercial";
import { aed, dirhams, num, salesCount } from "../format";
import { getLanguage, isArabic, t } from "../language";
import { readExactSize } from "../priceCheck";
import { inOrder, NO_CHOICE, type SalesChoice } from "../sales";
import { ChoiceButtons } from "./ChoiceButtons";
import { FewSales } from "./FewSales";
import { Amount, loadSales } from "./SalesView";
import { ErrorState } from "./States";

const FIRST_ROWS = 6;
/** Below this many matching sales, the card says the figures could shift. */
const FEW_SALES = 30;

const orderName = (order: CommercialOrder) => ({ choice: t("Most matching sales"), price: t("Lowest price"), sqft: t("Lowest price per sq ft"), space: t("Largest size") })[order];
const orderHint = (order: CommercialOrder) => ({
  choice: t("Areas with the most matching sales come first."), price: t("Areas with the lowest median price come first. Only matching sales count."),
  sqft: t("Areas with the lowest median price per sq ft come first. Only matching sales count."), space: t("Areas with the largest median size come first. Only matching sales count."),
})[order];

const nameOf = ({ place, name }: CommercialArea) => place?.name ?? (isArabic() ? name.arabicName : name.name);
/** The same sales, one by one. Null when no list has just these. */
const salesHref = ({ place }: CommercialArea, { offPlan }: CommercialGroup, { kind, choice }: CommercialWish) =>
  place && commercialSalesPath(getLanguage(), kind, { ...inOrder(choice), area: place.id, status: offPlan ? "off-plan" : "ready" });

function AreaCard({ area, group, rank, wish, level: Heading }: { area: CommercialArea; group: CommercialGroup; rank: number; wish: CommercialWish; level: "h3" | "h4" }) {
  const { place, figures, half, count, total } = area;
  const second = isArabic() ? place?.arabicWithin : place?.within;
  const sales = salesHref(area, group, wish), page = place?.page ? commercialPath(`${KIND_SLUGS[wish.kind]}/${place.id}`, getLanguage()) : sales;
  const rows: [string, string][] = [[t("Median price"), aed(figures.price!)], [t("Middle half"), `${aed(half![0])} – ${aed(half![1])}`], [t("Median per sq ft"), dirhams(figures.perSqft)], [t("Median size"), `${num(figures.size)} ${t("sq ft")}`]];
  return (
    <li className="card px-5 py-5 sm:px-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-line/10 bg-line/[0.04] text-xs font-semibold text-ink-300 tabular-nums" aria-hidden>{rank}</span>
        <div className="min-w-0 flex-1">
          <Heading className="text-lg leading-snug font-bold text-ink-100">{page ? <a href={page} className="focus-ring inline-flex items-center gap-1 rounded hover:text-gulf-300"><bdi>{nameOf(area)}</bdi><ChevronRight className="size-4 shrink-0 text-ink-500 rtl:-scale-x-100" aria-hidden /></a> : <bdi>{nameOf(area)}</bdi>}</Heading>
          {second && <p className="text-xs text-ink-500"><bdi>{second}</bdi></p>}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
        {rows.map(([label, value]) => <div key={label}><dt className="text-xs text-ink-400">{label}</dt><dd className="mt-0.5 text-lg font-bold text-ink-100 tabular-nums"><bdi>{value.split(" – ").map((part, i) => <span key={i}>{i > 0 && " – "}<span className="whitespace-nowrap">{part}</span></span>)}</bdi></dd></div>)}
      </dl>
      <div className="mt-4 space-y-1.5 border-t border-line/[0.06] pt-4 text-sm leading-relaxed text-ink-300">
        <p className="flex gap-2"><Check className="mt-1 size-4 shrink-0 text-gulf-300" aria-hidden />{group.offPlan ? t("Matching: {part} of {sales} here, off-plan only.", { part: num(count), sales: salesCount(total) }) : t("Matching: {part} of {sales} here, ready only.", { part: num(count), sales: salesCount(total) })}</p>
        {count < FEW_SALES && <p className="flex gap-2"><TriangleAlert className="mt-1 size-4 shrink-0 text-gold-300" aria-hidden /><span><span className="sr-only">{t("Keep in mind:")} </span>{t("Based on only {deals}, so the figures could shift.", { deals: salesCount(count) })}</span></p>}
        {sales && <p className="pt-1"><a href={sales} className="focus-ring tap inline-flex items-center gap-1 rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("View matching sales")}<span className="sr-only">: {nameOf(area)}</span><ChevronRight className="size-4 shrink-0 rtl:-scale-x-100" aria-hidden /></a></p>}
      </div>
    </li>
  );
}

/** The areas for one of ready and off-plan. */
function Group({ group, wish, titled }: { group: CommercialGroup; wish: CommercialWish; /** Beside the other one, so it says which it is. */ titled: boolean }) {
  const [all, setAll] = useState(false);
  const { areas, few } = group;
  return (
    <section aria-label={titled ? (group.offPlan ? t("Off-plan") : t("Ready")) : undefined} className={titled ? "mt-5" : "mt-1"}>
      {titled && <h3 className="font-display text-lg font-bold text-ink-100">{group.offPlan ? t("Off-plan") : t("Ready")}<span className="text-sm font-normal text-ink-400"> · {salesCount(group.sales)}</span></h3>}
      {group.sales === 0 ? <p className="card mt-3 px-5 py-5 text-sm leading-relaxed text-ink-300">{t("No sales match these choices. Try a wider price or size.")}</p> : <>
        <p className="mt-1 text-sm text-ink-400">{t("Areas with matching sales: {count}", { count: areas.length + few.length })}</p>
        {areas.length === 0 && <p className="card mt-3 px-5 py-5 text-sm leading-relaxed text-ink-300">{t("No area has {count} matching sales, so there are no reliable prices to show.", { count: LOW_SAMPLE_THRESHOLD })}</p>}
        <ol className="mt-3 grid gap-3 lg:grid-cols-2 lg:gap-4">
          {(all ? areas : areas.slice(0, FIRST_ROWS)).map((area, i) => <AreaCard key={area.place?.id ?? area.name.name} area={area} group={group} rank={i + 1} wish={wish} level={titled ? "h4" : "h3"} />)}
        </ol>
        {areas.length > FIRST_ROWS && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-4 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: areas.length })}</button>}
        {few.length > 0 && <FewSales title={t("Areas with fewer than {least} matching sales: {count}", { least: LOW_SAMPLE_THRESHOLD, count: few.length })} open={areas.length < FIRST_ROWS} rows={few.map((area) => ({ slug: area.place?.id ?? area.name.name, name: nameOf(area), href: salesHref(area, group, wish), within: area.count, count: area.total }))} />}
        {group.overlap && <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("Some communities overlap official areas, so the areas can add up to more than the total.")}</p>}
      </>}
    </section>
  );
}

/** Areas for an office or a shop, from the same file and rules as the list of sales. The file loads when this opens, so homes never wait for it. */
export function FindCommercial({ onAddress, start, initialFile = null }: { onAddress: (query: string, ownBudget: boolean) => void; /** For tests. */ start?: string; initialFile?: SalesFile | null }) {
  const [hash] = useState(() => start ?? (typeof window === "undefined" ? "" : window.location.hash));
  const [{ kind, order, choice }, setWish] = useState(() => readCommercialWish(hash));
  const [file, setFile] = useState(initialFile);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  /** Empties the boxes that hold what was typed. */
  const [resets, setResets] = useState(0);
  /** Boxes with an amount that can't be read. The results wait for them. */
  const [wrong, setWrong] = useState(0);
  /** From the budget box on the page of offices and shops: straight to the results, once they are there. */
  const [toResults, setToResults] = useState(() => opensAtAreas(hash));
  const results = useRef<HTMLElement>(null);
  const countWrong = (change: 1 | -1) => setWrong((count) => count + change);
  const change = (next: Partial<SalesChoice>) => setWish((wish) => ({ ...wish, choice: { ...wish.choice, ...next } }));
  // Not while typing: the first digits of a higher price are always lower.
  const tidy = () => setWish((wish) => ({ ...wish, choice: inOrder(wish.choice) }));
  const wish: CommercialWish = { kind, order, choice };
  const query = commercialFindHash(wish);

  useEffect(() => { onAddress(query, choice.priceTo !== null); }, [query]);
  useEffect(() => {
    let current = true;
    setFailed(false);
    loadSales(`commercial-${KIND_SLUGS[kind]}-all`).then((next) => { if (current) setFile(next); }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [kind, tries]);
  useEffect(() => { if (toResults && file) { results.current?.scrollIntoView({ block: "start" }); results.current?.focus({ preventScroll: true }); setToResults(false); } }, [toResults, file]);

  const places = useMemo(() => (file?.places ?? []).map((place) => (isArabic() ? { ...place, name: place.arabicName } : place)), [file]);
  const groups = useMemo(() => (file ? findCommercial(file, places, wish) : []), [file, places, query]);
  const sales = groups.reduce((sum, group) => sum + group.sales, 0);
  const changed = commercialFindHash({ kind, order: "choice", choice }) !== commercialFindHash({ kind, order: "choice", choice: { ...NO_CHOICE, status: "ready" } });
  const badPrice = t("Enter an amount, such as {example}.", { example: "1,200,000" }), badSize = t("Enter a size, such as {example}.", { example: "1,050" });

  return (
    <>
      <section className="card space-y-5 px-5 py-5 sm:px-7" aria-label={t("Your choices")}>
        <div key={resets} className="grid grid-cols-2 gap-4 max-[359px]:flex max-[359px]:flex-col max-[359px]:items-stretch lg:grid-cols-4">
          <Amount label={t("Lowest price (AED)")} value={choice.priceFrom} placeholder={t("Any")} read={parseBudget} error={badPrice} onChange={(priceFrom) => change({ priceFrom })} onLeave={tidy} onWrong={countWrong} />
          <Amount label={t("Highest price (AED)")} value={choice.priceTo} placeholder={t("Any")} read={parseBudget} error={badPrice} onChange={(priceTo) => change({ priceTo })} onLeave={tidy} onWrong={countWrong} />
          <Amount label={t("Smallest size (sq ft)")} value={choice.sizeFrom} placeholder={t("Any")} read={readExactSize} error={badSize} onChange={(sizeFrom) => change({ sizeFrom })} onLeave={tidy} onWrong={countWrong} />
          <Amount label={t("Largest size (sq ft)")} value={choice.sizeTo} placeholder={t("Any")} read={readExactSize} error={badSize} onChange={(sizeTo) => change({ sizeTo })} onLeave={tidy} onWrong={countWrong} />
        </div>
        <ChoiceButtons label={t("Ready or off-plan")} options={[{ key: "ready", label: t("Ready") }, { key: "off-plan", label: t("Off-plan") }, { key: "any", label: t("Both") }]} value={choice.status} onChange={(status) => change({ status })} />
        <div>
          <ChoiceButtons label={t("Sort by")} options={ORDERS.map((key) => ({ key, label: orderName(key) }))} value={order} onChange={(next) => setWish((wish) => ({ ...wish, order: next }))} />
          <p className="mt-2 text-xs text-ink-500">{orderHint(order)}</p>
        </div>
        {(changed || wrong > 0) && <button type="button" onClick={() => { setWish({ kind, order, choice: { ...NO_CHOICE, status: "ready" } }); setResets((count) => count + 1); }} className="focus-ring tap inline-flex items-center gap-1.5 rounded text-sm font-semibold text-ink-300 hover:text-gulf-300"><RotateCcw className="size-4" aria-hidden />{t("Clear filters")}</button>}
      </section>

      {failed && !file ? <ErrorState message={t("The sales couldn't be loaded. Check your connection and try again.")} onRetry={() => setTries((count) => count + 1)} /> : (
        <section ref={results} tabIndex={-1} className="scroll-mt-20 outline-none" aria-labelledby="matches-heading">
          <h2 id="matches-heading" className="section-title"><span role="status">{wrong > 0 ? t("Waiting for a correct amount") : !file ? t("Loading sales…") : t("Matching sales: {count}", { count: num(sales) })}<span className="font-normal text-ink-400"> · {kindName(kind)}</span></span></h2>
          {wrong > 0 ? <p className="card mt-3 px-5 py-5 text-sm text-ink-300">{t("One of the amounts above can't be read, so no sales are shown. Correct it or empty the box.")}</p>
            : !file ? <div className="card mt-3 h-96 animate-pulse" />
              : groups.map((group) => <Group key={`${group.offPlan} ${query}`} group={group} wish={wish} titled={groups.length > 1} />)}
        </section>
      )}

      <section className="card space-y-2 px-5 py-5 text-sm leading-relaxed text-ink-400 sm:px-7" aria-labelledby="how-heading">
        <h2 id="how-heading" className="section-title">{t("How this works")}</h2>
        <p>{t("Every price and size here comes only from the sales that match your choices, over the last 12 months. So the prices follow your budget, and aren't what a usual unit costs in the area. Open an area for that.")}</p>
        <p>{t("Ready and off-plan are always apart. The order follows only what you chose. There is no hidden score.")}</p>
        <p>{t("These are past sales, not units for sale now, and this isn't advice to buy. The records don't show the floor, fit-out, number of parking spaces or whether a tenant was in place, so check those before you decide.")}</p>
        <p><a href={commercialPath(KIND_SLUGS[kind], getLanguage())} className="focus-ring tap rounded font-semibold text-gulf-300 hover:text-gulf-400">{kind === "office" ? t("See office prices by area") : t("See shop prices by area")}</a></p>
      </section>
    </>
  );
}
