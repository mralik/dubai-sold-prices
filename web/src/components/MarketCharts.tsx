import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { QuarterPrice } from "../../../server/priceTrend";
import { num, salesCount, signedPercent } from "../format";
import { chartText, isArabic, t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { billions, mortgageShare, offPlanShare, quarterName, type MarketPeriod } from "../market";
import { useTheme } from "../theme";
import { PALETTE } from "./TrendChart";

/** A period that isn't over is drawn lighter: a pale bar or a hollow dot. */
const PALE = 0.45;
const dotFor = (color: string, background: string, partial: string | null) => function PeriodDot({ cx, cy, payload }: { cx?: number; cy?: number; payload?: { key?: string } }) {
  if (cx === undefined || cy === undefined) return <g />;
  const hollow = payload?.key !== undefined && payload.key === partial;
  return <circle cx={cx} cy={cy} r={hollow ? 4 : 3} fill={hollow ? background : color} stroke={color} strokeWidth={hollow ? 2 : 0} />;
};

/** Home sales as stacked bars, or the two shares as lines. */
export function MarketChart({ kind, periods, name, label, partial = null }: { kind: "sales" | "shares"; periods: MarketPeriod[]; /** The key of a period that isn't over. */ partial?: string | null; /** A period's name on the axis. */ name: (key: string) => string; label: string }) {
  const { theme } = useTheme();
  const c = PALETTE[theme];
  const [gold, teal] = LINE_COLORS[theme];
  const axis = { fontSize: 12, fill: c.axis };
  const data = periods.map((period) => ({ key: period.key, name: chartText(name(period.key)), offPlan: period.offPlan, ready: period.sales - period.offPlan, offPlanShare: Math.round(offPlanShare(period)), mortgageShare: Math.round(mortgageShare(period)) }));
  const shared = (
    <>
      <CartesianGrid strokeDasharray="3 6" vertical={false} stroke={c.grid} />
      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axis} minTickGap={18} />
      <YAxis tickLine={false} axisLine={false} width={kind === "sales" ? 60 : 48} tick={axis} tickFormatter={(value: number) => chartText(kind === "sales" ? num(value) : `${value}%`)} domain={kind === "sales" ? [0, "auto"] : [0, 100]} />
      <Tooltip
        formatter={(value, series) => [kind === "sales" ? num(Number(value)) : `${value}%`, series]}
        contentStyle={{ direction: isArabic() ? "rtl" : "ltr", background: c.tipBg, borderRadius: 12, border: "1px solid rgba(201,151,60,0.35)", color: c.tipText, fontSize: 13, boxShadow: "0 10px 30px -12px rgba(0,0,0,0.35)" }}
        itemStyle={{ color: c.tipText }}
        labelStyle={{ color: c.tipLabel, fontWeight: 600 }}
        cursor={kind === "sales" ? { fill: "rgba(201,151,60,0.08)" } : { stroke: "rgba(201,151,60,0.45)" }}
      />
      <Legend itemSorter={null} formatter={(value) => <span style={{ color: c.legend }}>{String(value)}</span>} wrapperStyle={{ fontSize: 13 }} />
    </>
  );
  return (
    <div className="h-72 w-full" dir="ltr" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        {kind === "sales" ? (
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {shared}
            <Bar stackId="sales" dataKey="offPlan" name={t("Off-plan")} fill={teal} maxBarSize={34} isAnimationActive={false}>{data.map((item) => <Cell key={item.key} fillOpacity={item.key === partial ? PALE : 1} />)}</Bar>
            <Bar stackId="sales" dataKey="ready" name={t("Ready")} fill={gold} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false}>{data.map((item) => <Cell key={item.key} fillOpacity={item.key === partial ? PALE : 1} />)}</Bar>
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
            {shared}
            <Line type="linear" dataKey="offPlanShare" name={t("Off-plan, of all sales")} stroke={teal} strokeWidth={2} dot={dotFor(teal, c.tipBg, partial)} isAnimationActive={false} />
            <Line type="linear" dataKey="mortgageShare" name={t("Estimated mortgage share, ready homes")} stroke={gold} strokeWidth={2} strokeDasharray="6 4" dot={dotFor(gold, c.tipBg, partial)} isAnimationActive={false} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** The total value in bars, or this year beside last year in lines. */
export function TotalChart({ rows, measure, label }: { rows: { name: string; now: number | null; before?: number | null; /** Not over yet. */ partial?: boolean }[]; /** With two names, lines for the two years. */ measure: { value: boolean; names: string[] }; label: string }) {
  const { theme } = useTheme();
  const c = PALETTE[theme];
  const color = LINE_COLORS[theme][2];
  const axis = { fontSize: 12, fill: c.axis };
  // Drawn in billions, so the scale has round steps.
  const unit = measure.value ? 1e9 : 1;
  const inUnits = (value: number | null | undefined) => (value == null ? value : value / unit);
  const text = (value: number) => (measure.value ? billions(value * unit) : num(value));
  const lines = measure.names.length > 1;
  const data = rows.map((row) => ({ ...row, now: inUnits(row.now), before: inUnits(row.before), name: chartText(row.name) }));
  const shared = (
    <>
      <CartesianGrid strokeDasharray="3 6" vertical={false} stroke={c.grid} />
      <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axis} minTickGap={lines ? 8 : 18} />
      <YAxis tickLine={false} axisLine={false} width={measure.value ? 40 : 60} tick={axis} tickFormatter={(value: number) => chartText(num(value))} allowDecimals={false} domain={[0, "auto"]} />
      <Tooltip
        formatter={(value, series) => [text(Number(value)), series]}
        contentStyle={{ direction: isArabic() ? "rtl" : "ltr", background: c.tipBg, borderRadius: 12, border: "1px solid rgba(201,151,60,0.35)", color: c.tipText, fontSize: 13, boxShadow: "0 10px 30px -12px rgba(0,0,0,0.35)" }}
        itemStyle={{ color: c.tipText }}
        labelStyle={{ color: c.tipLabel, fontWeight: 600 }}
        cursor={lines ? { stroke: "rgba(201,151,60,0.45)" } : { fill: "rgba(201,151,60,0.08)" }}
      />
      {lines && <Legend itemSorter={null} formatter={(value) => <span style={{ color: c.legend }}>{String(value)}</span>} wrapperStyle={{ fontSize: 13 }} />}
    </>
  );
  return (
    <div className="h-72 w-full" dir="ltr" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        {lines ? (
          <LineChart data={data} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
            {shared}
            <Line type="linear" dataKey="now" name={measure.names[0]} stroke={color} strokeWidth={2.5} dot={dotFor(color, c.tipBg, null)} isAnimationActive={false} />
            <Line type="linear" dataKey="before" name={measure.names[1]} stroke={c.axis} strokeWidth={2} strokeDasharray="6 4" dot={dotFor(c.axis, c.tipBg, null)} isAnimationActive={false} />
          </LineChart>
        ) : (
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {shared}
            <Bar dataKey="now" name={measure.names[0]} fill={color} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false}>{data.map((item) => <Cell key={item.name} fillOpacity={item.partial ? PALE : 1} />)}</Bar>
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** One line for each kind of home: the change in price since the first quarter. */
export function PriceTrendChart({ lines, label, partial = null }: { lines: { name: string; villas: boolean; prices: QuarterPrice[] }[]; label: string; /** The quarter that isn't over. */ partial?: string | null }) {
  const { theme } = useTheme();
  const c = PALETTE[theme];
  const axis = { fontSize: 12, fill: c.axis };
  const color = (villas: boolean) => LINE_COLORS[theme][villas ? 3 : 2];
  const data = lines[0]!.prices.map(({ quarter }) => ({ key: quarter, name: chartText(quarterName(quarter)), ...Object.fromEntries(lines.flatMap((line, i) => { const found = line.prices.find((item) => item.quarter === quarter); return [[`line${i}`, found?.change], [`sales${i}`, found?.sales]]; })) }));
  return (
    <div className="h-72 w-full" dir="ltr" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 6" vertical={false} stroke={c.grid} />
          <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axis} minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} width={58} tick={axis} tickFormatter={(value: number) => signedPercent(value, 0)} />
          <ReferenceLine y={0} stroke={c.axis} strokeOpacity={0.5} />
          <Tooltip
            formatter={(value, series, item) => { const sales = (item.payload as Record<string, number | undefined>)[String(item.dataKey).replace("line", "sales")]; return [`${signedPercent(Number(value), 0)}${sales ? ` · ${salesCount(sales)}` : ""}`, series]; }}
            contentStyle={{ direction: isArabic() ? "rtl" : "ltr", background: c.tipBg, borderRadius: 12, border: "1px solid rgba(201,151,60,0.35)", color: c.tipText, fontSize: 13, boxShadow: "0 10px 30px -12px rgba(0,0,0,0.35)" }}
            itemStyle={{ color: c.tipText }}
            labelStyle={{ color: c.tipLabel, fontWeight: 600 }}
            cursor={{ stroke: "rgba(201,151,60,0.45)" }}
          />
          <Legend itemSorter={null} formatter={(value) => <span style={{ color: c.legend }}>{String(value)}</span>} wrapperStyle={{ fontSize: 13 }} />
          {lines.map((line, i) => <Line key={line.name} type="linear" dataKey={`line${i}`} name={line.name} stroke={color(line.villas)} strokeWidth={2} strokeDasharray={line.villas ? "6 4" : undefined} dot={dotFor(color(line.villas), c.tipBg, partial)} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
