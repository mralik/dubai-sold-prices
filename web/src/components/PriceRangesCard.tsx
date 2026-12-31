import { Tags } from "lucide-react";
import type { PriceRanges, RangeCount } from "../../../server/market";
import { MIN_READY_SALES } from "../../../server/thresholds";
import { monthLong, num, salesCount } from "../format";
import { t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { rangesFor, type Homes } from "../market";
import { useTheme } from "../theme";
import { bandName } from "./MortgageCards";

/** The market page's last 12 months by price. Off-plan and ready are shares of their own sales, so the larger one doesn't hide the other. */
export function PriceRangesCard({ ranges, homes, title, from, to }: { ranges: PriceRanges; homes: Homes; title: string; from: string; to: string }) {
  const { theme } = useTheme();
  const rows = rangesFor(ranges, homes);
  const total = (kind: keyof RangeCount) => rows.reduce((sum, row) => sum + row[kind], 0);
  const [gold, teal] = LINE_COLORS[theme];
  // A share of a few sales says little.
  const kinds = ([["offPlan", t("Off-plan"), teal], ["ready", t("Ready"), gold]] as const).filter(([kind]) => total(kind) >= MIN_READY_SALES);
  if (!kinds.length) return null;
  const all = rows.map((row) => row.offPlan + row.ready), sum = all.reduce((a, b) => a + b, 0);
  const most = all.indexOf(Math.max(...all));
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="price-ranges-heading">
      <h2 id="price-ranges-heading" className="flex items-center gap-2 section-title"><Tags className="size-4 shrink-0 text-ink-500" aria-hidden />{title}</h2>
      <p className="mt-1 text-xs leading-relaxed text-ink-500">{t("Sales from {from} to {to}.", { from: monthLong(from), to: monthLong(to) })}</p>
      <p className="mt-3 text-base text-ink-200">{t("Most common: {band}, with {percent}% of all sales.", { band: bandName(most), percent: Math.round((all[most]! / sum) * 100) })}</p>
      <ul className="mt-4 space-y-4">
        {rows.map((row, i) => (
          <li key={bandName(i)} className="grid gap-x-4 gap-y-1.5 text-sm tabular-nums sm:grid-cols-[9.5rem_minmax(0,1fr)]">
            <span className="text-ink-300">{bandName(i)}</span>
            <div className="space-y-1.5">
              {kinds.map(([kind, name, color]) => {
                const percent = (row[kind] / total(kind)) * 100;
                return (
                  <div key={kind} className="grid grid-cols-[6rem_minmax(0,1fr)_2.5rem] items-center gap-x-3 sm:grid-cols-[6rem_minmax(0,1fr)_2.5rem_6.5rem]">
                    <span className="text-xs text-ink-400">{name}</span>
                    <span className="block h-2.5 overflow-hidden rounded-full bg-line/[0.06]" aria-hidden><span className="block h-full rounded-full" style={{ width: `${percent}%`, background: color }} /></span>
                    <span className="text-end font-semibold text-ink-100">{row[kind] > 0 && percent < 1 ? percent.toFixed(1) : Math.round(percent)}%</span>
                    <span className="hidden text-end text-xs text-ink-400 sm:block">{salesCount(row[kind])}</span>
                  </div>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{kinds.map(([kind, name]) => t("{name}: a share of {count} sales.", { name, count: num(total(kind)) })).join(" ")}</p>
    </section>
  );
}
