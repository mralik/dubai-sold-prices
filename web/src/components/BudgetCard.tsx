import { Building2, ChevronRight, Gauge, Wallet } from "lucide-react";
import type { AskResult } from "../api";
import { budgetPrice, fitText, limitHeading, shareOf, usualLabel, usualValue, withinLabel } from "../budget";
import { findPath } from "../areaRoute";
import { getLanguage, t } from "../language";

type Budget = NonNullable<AskResult["budget"]>;
type Row = Budget["rows"][number];

/** Columns on larger screens: rank, place, share, usual price, then the yield and an arrow when they're shown. */
const columns = (isList: boolean, showYield: boolean): string => (!isList ? "sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_8.25rem]"
  : showYield ? "sm:grid-cols-[1.25rem_minmax(0,1.2fr)_minmax(0,1.3fr)_8.25rem_4rem_1rem]" : "sm:grid-cols-[1.25rem_minmax(0,1.2fr)_minmax(0,1.3fr)_8.25rem_1rem]");

function RowContent({ budget, row, rank, showYield }: { budget: Budget; row: Row; rank: number | null; showYield: boolean }) {
  const isList = rank !== null;
  return (
    <span className={`grid w-full items-center gap-x-3 gap-y-2 sm:gap-x-4 ${isList ? "grid-cols-[1.25rem_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto]"} ${columns(isList, showYield)}`}>
      {isList && <span className="font-display text-sm font-bold text-ink-500">{rank}</span>}
      <span className="min-w-0">
        <span className="block font-medium text-ink-100">{row.name}</span>
        {row.subtitle && <span className="block truncate text-xs text-ink-500">{row.subtitle}</span>}
      </span>
      <span className="text-end sm:order-2">
        <span className="block font-semibold whitespace-nowrap text-ink-100 tabular-nums">{usualValue(budget, row)}</span>
        <span className="block text-xs text-ink-500 sm:hidden">{budget.of === "rent" ? t("usual rent") : t("usual price")}</span>
      </span>
      <span className={`min-w-0 sm:order-1 sm:col-auto ${isList ? "col-start-2 col-end-4" : "col-span-2"}`}>
        <span className="flex items-center gap-3">
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-line/10" aria-hidden><span className="block h-full rounded-full bg-gulf-400" style={{ width: `${row.pct}%` }} /></span>
          <span className="w-10 shrink-0 text-end text-sm font-semibold text-ink-100 tabular-nums"><bdi dir="ltr">{shareOf(row)}</bdi></span>
        </span>
        <span className="mt-1 flex justify-between gap-3 text-xs text-ink-500 tabular-nums">
          <span>{fitText(row, budget.of)}</span>
          {showYield && row.yield !== null && <span className="whitespace-nowrap sm:hidden">{t("Yield")} {row.yield.toFixed(1)}%</span>}
        </span>
      </span>
      {showYield && <span className="hidden text-end text-sm text-ink-200 tabular-nums sm:order-3 sm:block">{row.yield === null ? "–" : `${row.yield.toFixed(1)}%`}</span>}
      {row.question && <ChevronRight className="hidden size-4 text-ink-500 sm:order-4 sm:block rtl:-scale-x-100" aria-hidden />}
    </span>
  );
}

/** The finder, opened with the home and prices of a list. Null when the question left out something it needs. */
function finderLink({ plan }: AskResult, budget: Budget): string | null {
  const ofBuildings = budget.unit === "building";
  if (budget.of === "rent" || budget.budget === null || (!ofBuildings && budget.scope !== "city")) return null;
  const { rooms } = plan;
  // "A 1-bed" on its own means an apartment. A larger home could be either.
  const type = plan.propertyType !== "any" ? plan.propertyType : rooms === "studio" || rooms === "1" ? "apartment" : null;
  // Only villas can be found without their bedrooms.
  if (!type || (rooms === "any" && (ofBuildings || type !== "villa"))) return null;
  return `${findPath(getLanguage())}#${new URLSearchParams({
    goal: "live", home: `${type}-${rooms}`, ...(budget.from === null ? {} : { min: String(budget.from) }), budget: String(budget.budget),
    ...(plan.registration === "off-plan" ? { prices: "off-plan" } : {}), ...(ofBuildings ? { show: "buildings", ...(budget.area ? { area: budget.area } : {}) } : {}),
  })}`;
}

/** The areas where most past sales fit a budget, or the share that fits in the places asked about. */
export function BudgetCard({ result, onAsk }: { result: AskResult; onAsk: (question: string) => void }) {
  const { budget } = result;
  if (!budget || budget.rows.length === 0) return null;
  const isList = budget.scope === "city";
  const showYield = budget.rows.some((row) => row.yield !== null);
  const isRent = budget.of === "rent";
  const ofBuildings = budget.unit === "building";
  const isBudget = budget.from === null && !isRent;
  const finder = finderLink(result, budget);
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="budget-heading">
      <h2 id="budget-heading" className="flex items-center gap-2 section-title">
        <Wallet className="size-4 text-ink-500" aria-hidden />
        {isList && budget.matching === 0 ? (ofBuildings ? t("Buildings with the lowest usual prices") : isRent ? t("Areas with the lowest usual rents") : t("Areas with the lowest usual prices")) : limitHeading(budget)}
      </h2>
      {isList && <p className="mt-1 text-xs text-ink-500">{ofBuildings ? (budget.matching > budget.rows.length ? t("The first {shown} of {total} buildings, those with the most of these sales first. Choose one to see its sales.", { shown: budget.rows.length, total: budget.matching }) : t("Choose a building to see its sales."))
        : budget.matching > 0 && !isBudget ? t("{shown} of {total} areas, those with the most first. Choose one to see its figures.", { shown: budget.rows.length, total: budget.matching })
        : budget.matching > budget.rows.length ? t("The first {shown} of {total} areas, by the number of sales within the budget. Choose one to see its sales.", { shown: budget.rows.length, total: budget.matching })
        : budget.matching === 0 ? t("Choose an area to see its sales.") : t("Ordered by the number of sales within the budget. Choose one to see its sales.")}</p>}
      <div className={`mt-4 hidden gap-x-4 pb-2 text-xs text-ink-500 sm:grid ${columns(isList, showYield)}`} aria-hidden>
        {isList && <span />}<span>{t("Place")}</span><span>{withinLabel(budget)}</span><span className="text-end">{usualLabel(budget)}</span>{showYield && <span className="text-end">{t("Yield")}</span>}
      </div>
      <ol className="mt-3 divide-y divide-line/[0.06] border-t border-line/[0.06] sm:mt-0">
        {budget.rows.map((row, index) => (
          <li key={row.name}>
            {row.question ? (
              <button type="button" onClick={() => onAsk(row.question!)} className="focus-ring flex w-full rounded-lg py-3 text-start hover:bg-line/[0.03]">
                <RowContent budget={budget} row={row} rank={index + 1} showYield={showYield} />
              </button>
            ) : <div className="py-3"><RowContent budget={budget} row={row} rank={null} showYield={showYield} /></div>}
          </li>
        ))}
      </ol>
      {budget.check && (
        <button type="button" onClick={() => onAsk(budget.check!)} className="focus-ring mt-3 inline-flex items-center gap-2 rounded-xl border border-line/10 bg-line/[0.03] px-4 py-2 text-start text-sm font-medium text-gulf-300 hover:border-gulf-400/40">
          <Gauge className="size-4 shrink-0" aria-hidden /> {t("Compare {price} with similar sales here", { price: budgetPrice(budget.budget!) })}
        </button>
      )}
      {finder && (
        <a href={finder} className="focus-ring mt-3 inline-flex items-center gap-2 rounded-xl border border-line/10 bg-line/[0.03] px-4 py-2 text-start text-sm font-medium text-gulf-300 hover:border-gulf-400/40">
          <Building2 className="size-4 shrink-0" aria-hidden /> {ofBuildings ? t("Sort these buildings by price or size") : t("Open the area finder with this home and price")}
        </a>
      )}
      <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
        {isRent ? t("New one-year contracts. The usual rent is the median of all of them. Where there are many, the share is a close estimate.") : isBudget ? t("The usual price is the median of all these sales, not only those within the budget.") : t("The usual price is the median of all these sales, not only those in this range.")}
        {showYield && ` ${t("Yield is the gross rental yield of ready homes, before charges, empty months, fees and tax.")}`}
      </p>
    </section>
  );
}
