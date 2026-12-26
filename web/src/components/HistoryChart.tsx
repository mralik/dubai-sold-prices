import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronDown, History as HistoryIcon } from "lucide-react";
import { useState } from "react";
import type { AskResult } from "../api";
import { aed, aedAxis, contractsCount, dirhams, num, salesCount } from "../format";
import { chartText, isArabic, t } from "../language";
import { LOW_SAMPLE_THRESHOLD } from "../../../server/thresholds";
import { useTheme } from "../theme";
import { LINE_COLORS } from "../lineColors";
import { PALETTE } from "./TrendChart";

const DASHES = [undefined, "6 4", "2 4", "10 4 2 4"];

/** Yearly prices or sales for the same places and filters as the answer. */
export function HistoryChart({ result, slots, note }: { result: Pick<AskResult, "history">; /** The colour of each line, when a line must keep its own as others come and go. */ slots?: number[]; note?: string }) {
  const { theme } = useTheme();
  const [showTable, setShowTable] = useState(false);
  const c = PALETTE[theme];
  const history = result.history;
  if (!history) return null;
  // A line with nothing to draw is left out, but keeps its colour from the full list.
  const lines = history.lines
    .map((line, i) => ({ line, slot: slots?.[i] ?? Math.min(i, 1) }))
    .map(({ line, slot }) => ({ ...line, color: LINE_COLORS[theme][slot]!, dash: DASHES[slot] }))
    .filter((line) => line.points.some((point) => point.value !== null && point.count > 0));
  const years = history.lines[0]?.points.map((point) => point.year) ?? [];
  if (lines.length === 0 || years.length < 2) return null;

  const isYield = history.measure === "yield";
  const isRent = history.measure === "rent";
  const isCount = history.metric === "count";
  const isPsf = history.metric === "median_price_per_sqft";
  // Rent and yield lines count contracts.
  const noun = isRent || isYield ? "contract" : "sale";
  const counted = noun === "contract" ? contractsCount : salesCount;
  const title = isYield ? t("Gross rental yield by year") : isRent ? (isCount ? t("Number of rent contracts by year") : isPsf ? t("Median yearly rent per sq ft, by year") : t("Median yearly rent, by year")) : isCount ? t("Number of sales by year") : isPsf ? t("Median price per sq ft by year") : t("Median sale price by year");
  const format = (value: number) => (isYield ? `${value.toFixed(1)}%` : isCount ? num(value) : isPsf || isRent ? dirhams(value) : aed(value));
  const axisFormat = (value: number) => chartText(isYield ? `${value}%` : isCount || isPsf ? num(value) : aedAxis(value));
  const yearLabel = (year: string) => (history.partial?.year === year ? history.partial.label : year);
  const data = years.map((year, i) => ({ year, ...Object.fromEntries(lines.flatMap((line, l) => [[`v${l}`, line.points[i]!.value], [`n${l}`, line.points[i]!.count]])) }));
  const notes = [
    note ?? "",
    history.readyOnly ? t("Ready homes only.") : "",
    isYield ? t("Years with fewer than {count} new contracts or ready sales are left out, and so are years when the homes rented and sold were too different.", { count: LOW_SAMPLE_THRESHOLD })
      : isCount ? "" : noun === "contract" ? t("Years with fewer than {count} contracts are left out.", { count: LOW_SAMPLE_THRESHOLD }) : t("Years with fewer than {count} sales are left out.", { count: LOW_SAMPLE_THRESHOLD }),
    history.partial && years.includes(history.partial.year) ? t("{period} is not a full year.", { period: history.partial.label }) : "",
  ].filter(Boolean).join(" ");
  const axis = { fontSize: 12, fill: c.axis };

  return (
    <section className="card px-3 pt-5 pb-4 sm:px-6" aria-labelledby="history-heading">
      <div className="px-2">
        <h2 id="history-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-100">
          <HistoryIcon className="size-4 text-ink-500" aria-hidden />
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-ink-500">{notes}</p>
      </div>
      <div className="mt-4 h-72 w-full" dir="ltr" role="img" aria-label={t("{title}, {from} to {to}. The figures are in the table below.", { title, from: years[0]!, to: years.at(-1)! })}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 6" vertical={false} stroke={c.grid} />
            <XAxis dataKey="year" tickLine={false} axisLine={false} tick={axis} minTickGap={12} />
            <YAxis tickLine={false} axisLine={false} width={isArabic() ? 76 : 64} tick={axis} tickFormatter={axisFormat} domain={isCount ? [0, "auto"] : ["auto", "auto"]} />
            <Tooltip
              labelFormatter={(year) => yearLabel(String(year))}
              formatter={(value, name, item) => {
                const count = Number((item.payload as Record<string, unknown>)[String(item.dataKey).replace("v", "n")] ?? 0);
                return [typeof value !== "number" ? (noun === "contract" ? t("Too few contracts") : t("Too few sales")) : isCount ? counted(value) : `${format(value)} · ${counted(count)}`, name];
              }}
              contentStyle={{ direction: isArabic() ? "rtl" : "ltr", background: c.tipBg, borderRadius: 12, border: "1px solid rgba(201,151,60,0.35)", color: c.tipText, fontSize: 13, boxShadow: "0 10px 30px -12px rgba(0,0,0,0.35)" }}
              itemStyle={{ color: c.tipText }}
              labelStyle={{ color: c.tipLabel, fontWeight: 600 }}
              cursor={{ stroke: "rgba(201,151,60,0.45)" }}
            />
            {(lines.length > 1 || (!isCount && !isYield)) && <Legend itemSorter={null} formatter={(value) => <span style={{ color: c.legend }}>{String(value)}</span>} wrapperStyle={{ fontSize: 13 }} />}
            {lines.map((line, l) => (
              <Line key={line.label} type="linear" name={line.label} dataKey={`v${l}`} stroke={line.color} strokeWidth={2} strokeDasharray={line.dash} dot={{ r: 4, fill: line.color, strokeWidth: 0 }} activeDot={{ r: 6, strokeWidth: 0 }} connectNulls={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <button
        type="button"
        onClick={() => setShowTable((open) => !open)}
        aria-expanded={showTable}
        className="focus-ring mt-3 ms-2 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-gulf-300 hover:text-gulf-400"
      >
        {showTable ? t("Hide the figures") : t("Show the figures")}
        <ChevronDown className={`size-3.5 transition ${showTable ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {showTable && (
        <div className="mt-3 overflow-x-auto px-2">
          <table className="w-full text-start text-sm text-ink-300 tabular-nums">
            <thead className="text-xs text-ink-500">
              <tr>
                <th scope="col" className="py-1.5 pe-4 font-medium">{t("Year")}</th>
                {lines.map((line) => <th key={line.label} scope="col" className="py-1.5 pe-4 font-medium">{line.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {years.map((year, i) => (
                <tr key={year} className="border-t border-line/[0.06]">
                  <th scope="row" className="py-1.5 pe-4 font-medium whitespace-nowrap">{yearLabel(year)}</th>
                  {lines.map((line) => {
                    const point = line.points[i]!;
                    return (
                      <td key={line.label} className="py-1.5 pe-4">
                        {isCount ? num(point.count) : <>{point.value === null ? "–" : format(point.value)} <span className="text-xs text-ink-500">· {counted(point.count)}</span></>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
