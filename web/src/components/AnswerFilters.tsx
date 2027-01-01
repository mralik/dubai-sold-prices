import { ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { AskResult } from "../api";
import { FILTER_KEYS, hasFilters, withFilter, type FilterKey, type Filters } from "../../../server/filters";
import { isDldData } from "../dataSource";
import { monthMedium, roomsLabel } from "../format";
import { t } from "../language";

const NAMES: Record<FilterKey, () => string> = { show: () => t("Show"), beds: () => t("Bedrooms"), type: () => t("Property type"), status: () => t("Off-plan or ready"), period: () => t("Period") };
/** Shown in this order. */
const ORDER: FilterKey[] = [...FILTER_KEYS].sort((a, b) => Object.keys(NAMES).indexOf(a) - Object.keys(NAMES).indexOf(b));

function optionLabel(key: FilterKey, value: string, result: AskResult): string {
  const { dateFrom, dateTo } = result.plan;
  if (key === "beds") return value === "" ? result.plan.compareRooms!.map(roomsLabel).join(" + ") : value === "any" ? t("Any bedrooms") : value === "5+" ? t("5 or more bedrooms") : roomsLabel(value);
  if (key === "type") return { any: t("All property types"), apartment: t("Apartments"), villa: result.filters!.type!.options.includes("townhouse") ? t("Villas") : t("Villas and townhouses"), townhouse: t("Townhouses") }[value]!;
  if (key === "status") return { any: t("Off-plan and ready"), "off-plan": t("Off-plan"), ready: t("Ready") }[value]!;
  if (key === "show") return { price: t("Sale price"), psf: t("Price per sq ft"), sales: t("Number of sales"), rent: t("Rent"), yield: t("Rental yield") }[value]!;
  return { latest: isDldData(result.dataAttribution) ? t("Last 12 months") : t("Latest figures"), "6m": t("Last 6 months"), "3m": t("Last 3 months"), all: t("Every year"), "": dateFrom === dateTo ? monthMedium(dateFrom) : `${monthMedium(dateFrom)} – ${monthMedium(dateTo)}` }[value] ?? value;
}

/** Changes a detail of the answer with a tap. The question stays the same. */
export function AnswerFilters({ result, filters, busy, onChange }: { result: AskResult; filters: Filters; busy: boolean; onChange: (filters: Filters) => void }) {
  const shown = result.filters;
  if (!shown) return null;
  return (
    <section data-filters="" className="print:hidden card px-4 py-4 sm:order-first sm:px-6" aria-label={t("Change this answer")} aria-busy={busy}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-100"><SlidersHorizontal className="size-4 text-ink-500" aria-hidden />{t("Change this answer")}</h2>
        {hasFilters(filters) && (
          <button type="button" onClick={() => onChange({})} className="focus-ring inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-gulf-300 hover:text-gulf-400">
            <RotateCcw className="size-3.5" aria-hidden />{t("Reset")}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {ORDER.map((key) => {
          const choice = shown[key];
          if (!choice) return null;
          // While the new answer loads, the filter already shows the visitor's choice.
          const value = busy && filters[key] && choice.options.includes(filters[key]) ? filters[key] : choice.value;
          return (
            // On phones each one is as wide as its own choice needs, and they share what's left of the row, so none is cut off.
            <span key={key} className="relative min-w-0 max-w-full max-sm:flex-auto">
              <span className={`block h-0 overflow-hidden ps-3 pe-8 text-base whitespace-nowrap sm:hidden ${filters[key] ? "font-semibold" : ""}`} aria-hidden>{optionLabel(key, value, result)}</span>
              <select aria-label={NAMES[key]()} value={value} onChange={(event) => onChange(withFilter(filters, shown, key, event.target.value))}
                className={`focus-ring min-h-11 w-full max-w-full cursor-pointer max-sm:w-0 max-sm:min-w-full appearance-none truncate rounded-full border bg-night-850 py-2 ps-3 pe-7 text-base first-letter:uppercase sm:w-auto sm:ps-3.5 sm:pe-9 sm:text-sm ${filters[key] ? "border-gulf-400/50 font-semibold text-gulf-300" : "border-line/15 text-ink-300 hover:border-gulf-400/40"}`}>
                {!choice.options.includes(value) && <option value={value} disabled>{optionLabel(key, value, result)}</option>}
                {choice.options.map((option) => <option key={option} value={option}>{optionLabel(key, option, result)}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute end-2.5 sm:end-3 top-1/2 size-4 -translate-y-1/2 text-ink-500" aria-hidden />
            </span>
          );
        })}
      </div>
    </section>
  );
}
