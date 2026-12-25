import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { aed, aedAxis, yearsCount } from "../format";
import { chartText, isArabic, t } from "../language";
import type { YearCosts } from "../rentBuy";
import { useTheme } from "../theme";
import { LINE_COLORS } from "./HistoryChart";
import { PALETTE } from "./TrendChart";

/** Total cost of each if you leave after each year. */
export function RentBuyChart({ costs, stay }: { costs: YearCosts[]; stay: number }) {
  const { theme } = useTheme();
  const c = PALETTE[theme];
  const [gold, teal] = LINE_COLORS[theme];
  const axis = { fontSize: 12, fill: c.axis };
  const data = costs.map(({ year, buy, rent }) => ({ year, buy: Math.round(buy.total), rent: Math.round(rent.total) }));
  return (
    <div className="mt-4 h-72 w-full" dir="ltr" role="img" aria-label={t("Total cost of renting and buying by years of stay. The figures are in the table below.")}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 6" vertical={false} stroke={c.grid} />
          <XAxis dataKey="year" type="number" domain={[1, data.length]} ticks={[1, 5, 10, 15, 20, 25]} tickLine={false} axisLine={false} tick={axis} />
          <YAxis tickLine={false} axisLine={false} width={isArabic() ? 76 : 64} tick={axis} tickFormatter={(value: number) => chartText(aedAxis(value))} />
          <ReferenceLine x={stay} stroke={c.axis} strokeDasharray="2 4" />
          <Tooltip
            labelFormatter={(year) => t("After {years}", { years: yearsCount(Number(year)) })}
            formatter={(value, name) => [aed(Number(value)), name]}
            contentStyle={{ direction: isArabic() ? "rtl" : "ltr", background: c.tipBg, borderRadius: 12, border: "1px solid rgba(201,151,60,0.35)", color: c.tipText, fontSize: 13, boxShadow: "0 10px 30px -12px rgba(0,0,0,0.35)" }}
            itemStyle={{ color: c.tipText }} labelStyle={{ color: c.tipLabel, fontWeight: 600 }} cursor={{ stroke: "rgba(201,151,60,0.45)" }}
          />
          <Legend itemSorter={null} formatter={(value) => <span style={{ color: c.legend }}>{String(value)}</span>} wrapperStyle={{ fontSize: 13 }} />
          <Line type="linear" name={t("Buying")} dataKey="buy" stroke={gold} strokeWidth={2} dot={false} activeDot={{ r: 6, strokeWidth: 0 }} isAnimationActive={false} />
          <Line type="linear" name={t("Renting")} dataKey="rent" stroke={teal} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={{ r: 6, strokeWidth: 0 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
