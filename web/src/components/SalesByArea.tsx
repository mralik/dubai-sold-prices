import { ChevronRight, MapPin } from "lucide-react";
import { useState } from "react";
import type { SalesFile, SalesPlace } from "../../../server/saleRows";
import { LOW_SAMPLE_THRESHOLD } from "../../../server/thresholds";
import { aed, dirhams, num, salesCount } from "../format";
import { isArabic, t } from "../language";
import { salesByArea } from "../sales";

/** The list starts short, so the sales themselves aren't far below. */
const FIRST_AREAS = 6;

/** Which areas the matching sales are in, most sales first. Choosing one keeps the other filters. */
export function SalesByArea({ file, sales, places, onPick }: { file: SalesFile; sales: SalesFile["sales"]; places: SalesPlace[]; onPick: (area: string) => void }) {
  const [all, setAll] = useState(false);
  const rows = salesByArea(file, sales, places);
  if (rows.length < 2) return null;
  const overlap = rows.reduce((sum, row) => sum + row.count, 0) > sales.length;
  return (
    <div className="border-t border-line/[0.06] px-5 py-4 sm:px-7" role="group" aria-labelledby="by-area-heading">
      <h3 id="by-area-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-200"><MapPin className="size-4 shrink-0 text-ink-500" aria-hidden />{t("Areas with matching sales")}<span className="font-normal text-ink-500 tabular-nums">{num(rows.length)}</span></h3>
      <ul className="mt-3 divide-y divide-line/[0.06] border-y border-line/[0.06]">
        {(all ? rows : rows.slice(0, FIRST_AREAS)).map(({ place, name, sides }) => {
          const second = isArabic() ? place?.arabicWithin : place?.within;
          const content = <>
            <span className="flex items-center justify-between gap-3 lg:w-72 lg:shrink-0">
              <span className="min-w-0 font-medium text-ink-100"><bdi>{place?.name ?? (isArabic() ? name.arabicName : name.name)}</bdi>{second && <span className="font-normal text-ink-400"> · <bdi>{second}</bdi></span>}</span>
              {place && <ChevronRight className="size-4 shrink-0 text-ink-500 lg:hidden rtl:-scale-x-100" aria-hidden />}
            </span>
            <span className="mt-1 block min-w-0 grow space-y-2 lg:mt-0">
              {sides.map(({ offPlan, count, price, size, perSqft }) => (
                <span key={String(offPlan)} className="flex flex-wrap gap-x-5 gap-y-1 lg:grid lg:gap-x-3 lg:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]">
                  <span className="w-full text-xs text-ink-400 tabular-nums lg:w-auto lg:self-center lg:text-sm">{offPlan ? t("Off-plan") : t("Ready")} · {salesCount(count)}</span>
                  {price === null ? <span className="text-xs text-ink-500 lg:col-span-3 lg:self-center">{t("Too few sales")}</span>
                    : ([[t("Median price"), aed(price)], [t("Median size"), `${num(size)} ${t("sq ft")}`], [t("Median per sq ft"), dirhams(perSqft)]] as const).map(([label, value]) => (
                      <span key={label} className="min-w-0"><span className="block text-[11px] leading-tight text-ink-500">{label}</span><span className="block text-sm font-semibold whitespace-nowrap text-ink-100 tabular-nums">{value}</span></span>
                    ))}
                </span>
              ))}
            </span>
            {place && <ChevronRight className="hidden size-4 shrink-0 text-ink-500 lg:block rtl:-scale-x-100" aria-hidden />}
          </>;
          const box = "w-full rounded-lg py-3 text-start lg:flex lg:items-center lg:gap-4";
          return <li key={place?.id ?? name.name}>{place ? <button type="button" onClick={() => onPick(place.id)} className={`focus-ring block hover:bg-line/[0.03] ${box}`}>{content}</button> : <div className={box}>{content}</div>}</li>;
        })}
      </ul>
      {rows.length > FIRST_AREAS && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-1 rounded py-2 text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: rows.length })}</button>}
      <p className="mt-2 text-xs leading-relaxed text-ink-500">{t("These are past sales, not units for sale. A median needs at least {count} matching sales.", { count: LOW_SAMPLE_THRESHOLD })}{overlap && ` ${t("Some communities overlap official areas, so the areas can add up to more than the total.")}`}</p>
    </div>
  );
}
