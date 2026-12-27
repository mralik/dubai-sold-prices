import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { QuarterPrice } from "../../../server/priceTrend";
import { num, signedPercent } from "../format";
import { chartText, isArabic, t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { mortgageShare, offPlanShare, quarterName, type MarketPeriod } from "../market";
import { useTheme } from "../theme";
import { PALETTE } from "./TrendChart";

/** Home sales as stacked bars, or the two shares as lines. */
export function MarketChart({ kind, periods, name, label }: { kind: "sales" | "shares"; periods: MarketPeriod[]; /** A period's name on the axis. */ name: (key: string) => string; label: string }) {
  const { theme } = useTheme();
  const c = PALETTE[theme];
  const [gold, teal] = LINE_COLORS[theme];
  const axis = { fontSize: 12, fill: c.axis };
  const data = periods.map((period) => ({ name: chartText(name(period.key)), offPlan: period.offPlan, ready: period.sales - period.offPlan, offPlanShare: Math.round(offPlanShare(period)), mortgageShare: Math.round(mortgageShare(period)) }));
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
            <Bar stackId="sales" dataKey="offPlan" name={t("Off-plan")} fill={teal} maxBarSize={34} isAnimationActive={false} />
            <Bar stackId="sales" dataKey="ready" name={t("Ready")} fill={gold} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false} />
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
            {shared}
            <Line type="linear" dataKey="offPlanShare" name={t("Off-plan, of all sales")} stroke={teal} strokeWidth={2} dot={{ r: 3, fill: teal, strokeWidth: 0 }} isAnimationActive={false} />
            <Line type="linear" dataKey="mortgageShare" name={t("With a mortgage, of ready homes")} stroke={gold} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3, fill: gold, strokeWidth: 0 }} isAnimationActive={false} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** One line for each kind of home: the change in price since the first quarter. */
export function PriceTrendChart({ lines, label }: { lines: { name: string; villas: boolean; prices: QuarterPrice[] }[]; label: string }) {
  const { theme } = useTheme();
  const c = PALETTE[theme];
  const axis = { fontSize: 12, fill: c.axis };
  const color = (villas: boolean) => LINE_COLORS[theme][villas ? 3 : 2];
  const data = lines[0]!.prices.map(({ quarter }) => ({ name: chartText(quarterName(quarter)), ...Object.fromEntries(lines.map((line, i) => [`line${i}`, line.prices.find((item) => item.quarter === quarter)?.change])) }));
  return (
    <div className="h-72 w-full" dir="ltr" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 6" vertical={false} stroke={c.grid} />
          <XAxis dataKey="name" tickLine={false} axisLine={false} tick={axis} minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} width={58} tick={axis} tickFormatter={(value: number) => signedPercent(value, 0)} />
          <ReferenceLine y={0} stroke={c.axis} strokeOpacity={0.5} />
          <Tooltip
            formatter={(value, series) => [signedPercent(Number(value), 0), series]}
            contentStyle={{ direction: isArabic() ? "rtl" : "ltr", background: c.tipBg, borderRadius: 12, border: "1px solid rgba(201,151,60,0.35)", color: c.tipText, fontSize: 13, boxShadow: "0 10px 30px -12px rgba(0,0,0,0.35)" }}
            itemStyle={{ color: c.tipText }}
            labelStyle={{ color: c.tipLabel, fontWeight: 600 }}
            cursor={{ stroke: "rgba(201,151,60,0.45)" }}
          />
          <Legend itemSorter={null} formatter={(value) => <span style={{ color: c.legend }}>{String(value)}</span>} wrapperStyle={{ fontSize: 13 }} />
          {lines.map((line, i) => <Line key={line.name} type="linear" dataKey={`line${i}`} name={line.name} stroke={color(line.villas)} strokeWidth={2} strokeDasharray={line.villas ? "6 4" : undefined} dot={{ r: 2.5, fill: color(line.villas), strokeWidth: 0 }} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
