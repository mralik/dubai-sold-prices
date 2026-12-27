import { ChevronDown, TrendingUp } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import type { MarketFigures } from "../../../server/market";
import { salesCount, signedPercent } from "../format";
import { t } from "../language";
import { priceLine, quarterName, type Homes } from "../market";

const PriceTrendChart = lazy(() => import("./MarketCharts").then((module) => ({ default: module.PriceTrendChart })));

/** How prices of ready homes have moved, each project compared only with itself. Apartments and villas keep their own lines. */
export function PriceTrendCard({ prices, homes, lastMonth }: { prices: MarketFigures["prices"]; homes: Homes; lastMonth: string }) {
  const [open, setOpen] = useState(false);
  const lines = ([["apartments", t("Apartments")], ["villas", t("Villas and townhouses")]] as const)
    .filter(([kind]) => (homes === "all" || homes === kind) && prices[kind].length > 1)
    .map(([kind, name]) => ({ name, villas: kind === "villas", prices: prices[kind] }));
  const first = lines[0]?.prices[0], last = lines[0]?.prices.at(-1);
  if (!first || !last) return null;
  const [from, to] = [quarterName(first.quarter), quarterName(last.quarter)];
  // A quarter ends in March, June, September or December.
  const partial = last.quarter === `${lastMonth.slice(0, 4)}-${Math.ceil(Number(lastMonth.slice(5, 7)) / 3)}` && Number(lastMonth.slice(5, 7)) % 3 !== 0;
  return (
    <section className="card px-3 pt-5 pb-4 sm:px-6" aria-labelledby="prices-heading">
      <div className="px-2">
        <h2 id="prices-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-100"><TrendingUp className="size-4 text-ink-500" aria-hidden />{t("Prices of ready homes since {quarter}", { quarter: from })}</h2>
        <ul className="mt-2 space-y-1 text-sm leading-relaxed text-ink-300">{lines.map((line) => <li key={line.name}>{priceLine(line.prices, line.name)}</li>)}</ul>
        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-500">{t("Change in price per sq ft. Each project is compared only with itself, so the lines don't move just because more expensive homes sold.")}{partial && ` ${t("{period} is not a full quarter, so its dots are hollow.", { period: to })}`}</p>
      </div>
      <div className="mt-4 min-h-72">
        <Suspense fallback={<div className="h-72" />}><PriceTrendChart lines={lines} partial={partial ? last.quarter : null} label={t("Change in the price of ready homes, {from} to {to}. The figures are in the table below.", { from, to })} /></Suspense>
      </div>
      <div className="mt-3 px-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="focus-ring tap inline-flex items-center gap-1.5 rounded-md text-sm font-semibold text-gulf-300 hover:text-gulf-400">
          {open ? t("Hide the figures") : t("Show the figures")}<ChevronDown className={`size-4 transition ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {open && (
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={t("Price change since {quarter}", { quarter: from })}>
            <table className="w-full text-start text-sm text-ink-300 tabular-nums">
              <thead className="text-xs text-ink-500"><tr>{[t("Quarter"), ...lines.map(({ name }) => name)].map((label) => <th key={label} scope="col" className="py-1.5 pe-4 text-start font-medium">{label}</th>)}</tr></thead>
              <tbody>
                {[...lines[0]!.prices].reverse().map(({ quarter }) => (
                  <tr key={quarter} className="border-t border-line/[0.06]">
                    <th scope="row" className="py-1.5 pe-4 text-start font-medium whitespace-nowrap">{quarterName(quarter)}</th>
                    {lines.map((line) => { const found = line.prices.find((item) => item.quarter === quarter); return <td key={line.name} className="py-1.5 pe-4">{found ? <>{signedPercent(found.change, 0)}<span className="block text-xs text-ink-500">{salesCount(found.sales)}</span></> : "–"}</td>; })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
