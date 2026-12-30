import { ArrowLeftRight, Check, ChevronRight, ConciergeBell, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { FitBuilding, FitMatch } from "../../../server/buildingFitRows";
import { buildingPath, compareBuildingsPath } from "../areaRoute";
import { budgetPrice } from "../budget";
import type { Wish } from "../findArea";
import { findBuildings, lowestInBuildings } from "../findBuildings";
import { aed, dirhams, dirhamsExact, keepAmounts, num, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { SavedLink, SaveIcon } from "./SaveButton";

const FIRST_ROWS = 6;
/** Below this many sales, the card says the figures could shift. */
const FEW_SALES = 20;

function BuildingCard({ match, rank, wish }: { match: FitMatch; rank: number; wish: Wish }) {
  const { building, home, side, within } = match;
  const language = getLanguage();
  const name = (item: { name: string; arabicName: string }) => (language === "ar" ? item.arabicName : item.name);
  const apartment = home.id.startsWith("apartment");
  const figures = [[t("Usual price"), aed(side.median)] as const,
    ...(home.yield !== null && wish.status === "ready" ? [[t("Gross yield"), `${home.yield.toFixed(1)}%`] as const] : []),
    ...(apartment ? [[t("Usual size"), `${num(side.size)} ${t("sq ft")}`] as const] : [])];
  const service = building.service && home.id.startsWith(`${building.service.type}-`) ? building.service : null;
  return (
    <li className="card px-5 py-5 sm:px-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-line/10 bg-line/[0.04] text-xs font-semibold text-ink-300 tabular-nums" aria-hidden>{rank}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-snug font-bold text-ink-100"><a href={buildingPath(building.slug, language)} className="focus-ring inline-flex items-center gap-1 rounded hover:text-gulf-300"><bdi>{name(building)}</bdi><ChevronRight className="size-4 shrink-0 text-ink-500 rtl:-scale-x-100" aria-hidden /></a></h3>
          <p className="text-xs text-ink-500"><bdi>{name(building.areas[0]!)}</bdi></p>
        </div>
        <SaveIcon kind="buildings" slug={building.slug} name={name(building)} home={home.id} offPlan={wish.status === "offPlan"} />
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        {figures.map(([label, value]) => <div key={label}><dt className="text-xs text-ink-400">{label}</dt><dd className="mt-0.5 text-lg font-bold whitespace-nowrap text-ink-100 tabular-nums"><bdi>{value}</bdi></dd></div>)}
      </dl>
      <ul className="mt-4 space-y-1.5 border-t border-line/[0.06] pt-4 text-sm leading-relaxed text-ink-300">
        <li className="flex gap-2"><Check className="mt-1 size-4 shrink-0 text-gulf-300" aria-hidden /><span>{keepAmounts(t("Sold for {price} or less: {part} of {sales}.", { price: budgetPrice(wish.budget), part: num(within), sales: salesCount(side.count) }))}</span></li>
        {service && <li className="flex gap-2"><ConciergeBell className="mt-1 size-4 shrink-0 text-ink-500" aria-hidden /><span>{keepAmounts(t("Service charge in {year}: {rate} per sq ft a year.", { year: service.year, rate: dirhamsExact(service.rate) }))}</span></li>}
        {side.count < FEW_SALES && <li className="flex gap-2"><TriangleAlert className="mt-1 size-4 shrink-0 text-gold-300" aria-hidden /><span><span className="sr-only">{t("Keep in mind:")} </span>{t("Based on only {deals}, so the figures could shift.", { deals: salesCount(side.count) })}</span></li>}
      </ul>
    </li>
  );
}

/** The list of buildings on the page that finds areas. Null while the figures load. */
export function BuildingMatches({ buildings, failed, wish, area, homeName, invalid, onRetry, onBudget }: {
  buildings: FitBuilding[] | null; failed: boolean; wish: Wish; area: string; homeName: string; invalid: boolean; onRetry: () => void; onBudget: (budget: number) => void;
}) {
  const [all, setAll] = useState(false);
  const matches = buildings && !invalid ? findBuildings(buildings, wish, area) : [];
  const lowest = buildings && !invalid && matches.length === 0 ? lowestInBuildings(buildings, wish, area) : null;
  const shown = all ? matches : matches.slice(0, FIRST_ROWS);
  return (
    <section aria-labelledby="buildings-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="buildings-heading" className="section-title"><span role="status">
          {failed ? t("The buildings didn't load.") : !buildings ? t("Loading the buildings…") : invalid ? t("Buildings that fit") : t("Buildings that fit: {count}", { count: num(matches.length) })}{homeName && <span className="font-normal text-ink-400"> · {homeName}</span>}
        </span></h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><SavedLink />{matches.length > 1 && <a href={compareBuildingsPath(getLanguage(), matches.slice(0, 4).map(({ building }) => building.slug), wish.home) + (wish.status === "offPlan" ? "&prices=off-plan" : "")} className="focus-ring inline-flex items-center gap-2 rounded-xl bg-gulf-300 px-4 py-2 text-sm font-semibold text-night-850 hover:opacity-90"><ArrowLeftRight className="size-4" aria-hidden />{matches.length > 4 ? t("Compare the first four") : t("Compare these")}</a>}</div>
      </div>
      {failed && <button type="button" onClick={onRetry} className="focus-ring mt-3 rounded-xl border border-line/10 px-4 py-2 text-sm font-semibold text-gulf-300 hover:border-gulf-400/40">{t("Try again")}</button>}
      {buildings && !invalid && matches.length === 0 && (
        <div className="card mt-3 px-5 py-5 text-sm leading-relaxed text-ink-300">
          {lowest === null ? (wish.goal === "let" ? t("No building here has enough past sales and rents of this home.") : t("No building here has enough past sales of this home.")) : <>
            <p>{t("No building's usual price for this home is within your budget. The lowest is about {price}.", { price: aed(lowest) })}</p>
            <button type="button" onClick={() => onBudget(lowest)} className="focus-ring mt-3 rounded-xl border border-line/10 px-4 py-2 font-semibold text-gulf-300 hover:border-gulf-400/40">{t("Use {price}", { price: dirhams(lowest) })}</button>
          </>}
        </div>
      )}
      <ol className="mt-3 grid gap-3 lg:grid-cols-2 lg:gap-4">
        {shown.map((match, i) => <BuildingCard key={match.building.slug} match={match} rank={i + 1} wish={wish} />)}
      </ol>
      {matches.length > FIRST_ROWS && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-4 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: num(matches.length) })}</button>}
    </section>
  );
}
