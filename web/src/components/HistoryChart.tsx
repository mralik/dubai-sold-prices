import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronDown, History as HistoryIcon } from "lucide-react";
import { useState } from "react";
import type { AskResult } from "../api";
import { aed, num } from "../format";
import { LOW_SAMPLE_THRESHOLD } from "../../../server/thresholds";
import { useTheme } from "../theme";
import { PALETTE } from "./TrendChart";

// Stronger than the theme's gold and teal, so two lines stay easy to tell apart, including for colour-blind readers.
const LINE_COLORS = { dark: ["#c98a1b", "#12a594"], light: ["#b8720a", "#008c7a"] } as const;

/** Yearly prices or sales for the same places and filters as the answer. */
export function HistoryChart({ result }: { result: AskResult }) {
  const { theme } = useTheme();
  const [showTable, setShowTable] = useState(false);
  const c = PALETTE[theme];
  const history = result.history;
  if (!history) return null;
  // A line with nothing to draw is left out, but keeps its colour from the full list.
  const lines = history.lines
    .map((line, i) => ({ ...line, color: LINE_COLORS[theme][i === 0 ? 0 : 1], dash: i === 0 ? undefined : "6 4" }))
    .filter((line) => line.points.some((point) => point.value !== null && point.count > 0));
  const years = history.lines[0]?.points.map((point) => point.year) ?? [];
  if (lines.length === 0 || years.length < 2) return null;

  const isYield = history.measure === "yield";
  const isRent = history.measure === "rent";
  const isCount = history.metric === "count";
  const isPsf = history.metric === "median_price_per_sqft";
  // Rent and yield lines count contracts.
  const noun = isRent || isYield ? "contract" : "sale";
  const counted = (count: number) => `${num(count)} ${count === 1 ? noun : `${noun}s`}`;
  const title = isYield ? "Gross rental yield by year" : isRent ? (isCount ? "Number of rent contracts by year" : isPsf ? "Median yearly rent per sq ft, by year" : "Median yearly rent, by year") : isCount ? "Number of sales by year" : isPsf ? "Median price per sq ft by year" : "Median sale price by year";
  const format = (value: number) => (isYield ? `${value.toFixed(1)}%` : isCount ? num(value) : isPsf || isRent ? `AED ${num(value)}` : aed(value));
  const axisFormat = (value: number) => (isYield ? `${value}%` : isCount || isPsf ? num(value) : aed(value).replace("AED ", ""));
  const yearLabel = (year: string) => (history.partial?.year === year ? history.partial.label : year);
  const data = years.map((year, i) => ({ year, ...Object.fromEntries(lines.flatMap((line, l) => [[`v${l}`, line.points[i]!.value], [`n${l}`, line.points[i]!.count]])) }));
  const notes = [
    history.readyOnly ? "Ready homes only." : "",
    isYield ? `Years with fewer than ${LOW_SAMPLE_THRESHOLD} new contracts or ready sales are left out, and so are years when the homes rented and sold were too different.`
      : isCount ? "" : `Years with fewer than ${LOW_SAMPLE_THRESHOLD} ${noun}s are left out.`,
    history.partial && years.includes(history.partial.year) ? `${history.partial.label} is not a full year.` : "",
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
      <div className="mt-4 h-72 w-full" role="img" aria-label={`${title}, ${years[0]} to ${years.at(-1)}. The figures are in the table below.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 6" vertical={false} stroke={c.grid} />
            <XAxis dataKey="year" tickLine={false} axisLine={false} tick={axis} minTickGap={12} />
            <YAxis tickLine={false} axisLine={false} width={64} tick={axis} tickFormatter={axisFormat} domain={isCount ? [0, "auto"] : ["auto", "auto"]} />
            <Tooltip
              labelFormatter={(year) => yearLabel(String(year))}
              formatter={(value, name, item) => {
                const count = Number((item.payload as Record<string, unknown>)[String(item.dataKey).replace("v", "n")] ?? 0);
                return [typeof value !== "number" ? `Too few ${noun}s` : isCount ? counted(value) : `${format(value)} · ${counted(count)}`, name];
              }}
              contentStyle={{ background: c.tipBg, borderRadius: 12, border: "1px solid rgba(201,151,60,0.35)", color: c.tipText, fontSize: 13, boxShadow: "0 10px 30px -12px rgba(0,0,0,0.35)" }}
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
        className="focus-ring mt-3 ml-2 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-gulf-300 hover:text-gulf-400"
      >
        {showTable ? "Hide" : "Show"} the figures
        <ChevronDown className={`size-3.5 transition ${showTable ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {showTable && (
        <div className="mt-3 overflow-x-auto px-2">
          <table className="w-full text-left text-sm text-ink-300 tabular-nums">
            <thead className="text-xs text-ink-500">
              <tr>
                <th scope="col" className="py-1.5 pr-4 font-medium">Year</th>
                {lines.map((line) => <th key={line.label} scope="col" className="py-1.5 pr-4 font-medium">{line.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {years.map((year, i) => (
                <tr key={year} className="border-t border-line/[0.06]">
                  <th scope="row" className="py-1.5 pr-4 font-medium whitespace-nowrap">{yearLabel(year)}</th>
                  {lines.map((line) => {
                    const point = line.points[i]!;
                    return (
                      <td key={line.label} className="py-1.5 pr-4">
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
