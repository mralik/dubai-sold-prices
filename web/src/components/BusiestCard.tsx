import { ChevronRight, TrendingUp } from "lucide-react";
import type { AskResult } from "../api";
import { num, salesCount } from "../format";
import { t } from "../language";

/** The areas with the most sales. Each one leads to its own figures. */
export function BusiestCard({ result, onAsk }: { result: AskResult; onAsk: (question: string) => void }) {
  const { busiest } = result;
  if (!busiest) return null;
  const most = busiest.rows[0]!.count;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="busiest-heading">
      <h2 id="busiest-heading" className="flex items-center gap-2 section-title"><TrendingUp className="size-4 text-ink-500" aria-hidden />{t("Areas with the most sales")}</h2>
      <p className="mt-1 text-xs text-ink-500">{busiest.areas > busiest.rows.length ? t("The first {shown} of {total} areas with sales. Choose one to see its sales.", { shown: busiest.rows.length, total: busiest.areas }) : t("Choose an area to see its sales.")}</p>
      <ol className="mt-3 divide-y divide-line/[0.06] border-t border-line/[0.06]">
        {busiest.rows.map((row, index) => (
          <li key={row.name}>
            <button type="button" onClick={() => onAsk(row.question)} className="focus-ring grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-lg py-3 text-start hover:bg-line/[0.03] sm:grid-cols-[1.25rem_minmax(0,1.2fr)_minmax(0,1.3fr)_7rem_1rem] sm:gap-x-4">
              <span className="font-display text-sm font-bold text-ink-500">{index + 1}</span>
              <span className="min-w-0">
                <span className="block font-medium text-ink-100">{row.name}</span>
                {row.subtitle && <span className="block truncate text-xs text-ink-500">{row.subtitle}</span>}
              </span>
              <span className="text-end sm:order-2">
                <span className="block font-semibold whitespace-nowrap text-ink-100 tabular-nums">{salesCount(row.count)}</span>
                <span className="block text-xs text-ink-500">{t("{share} of Dubai", { share: `\u2066${row.share}\u2069` })}</span>
              </span>
              <span className="col-start-2 col-end-4 h-2 overflow-hidden rounded-full bg-line/10 sm:order-1 sm:col-auto" aria-hidden><span className="block h-full rounded-full bg-gulf-400" style={{ width: `${Math.max(1, (row.count / most) * 100)}%` }} /></span>
              <ChevronRight className="hidden size-4 text-ink-500 sm:order-3 sm:block rtl:-scale-x-100" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{t("Counted from {total} registered home sales. Unusually low prices aren't included.", { total: num(busiest.total) })}</p>
    </section>
  );
}
