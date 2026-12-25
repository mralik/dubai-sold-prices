import { BarChart3, Coins, Ruler, SlidersHorizontal } from "lucide-react";
import type { AskResult } from "../api";
import { aed, dirhams, num, perSqft } from "../format";
import { t } from "../language";

export function StatTiles({ result }: { result: AskResult }) {
  const s = result.summary!;
  const psf = result.plan.metric === "median_price_per_sqft";
  const middleHalf = psf
    ? s.psfP25 !== null && s.psfP75 !== null ? `${dirhams(s.psfP25)} – ${perSqft(s.psfP75)}` : "–"
    : s.priceP25 !== null && s.priceP75 !== null ? `${aed(s.priceP25)} – ${aed(s.priceP75)}` : "–";
  // A long range may only break after the dash.
  const middleHalfText = middleHalf.replace(/ /g, "\u00a0").replace("–\u00a0", "– ");
  const tiles = [
    { icon: Coins, label: t("Median price"), value: aed(s.medianPrice), hint: t("Half sold above, half below") },
    { icon: Ruler, label: t("Median per sq ft"), value: dirhams(s.medianPricePerSqft), hint: t("Price ÷ size") },
    { icon: BarChart3, label: t("Sales"), value: num(s.count), hint: result.priceCheck ? t("Similar homes only") : result.unusual ? t("Unusually low prices left out") : t("All matching transactions") },
    { icon: SlidersHorizontal, label: t("Middle half"), value: middleHalfText, hint: t("25th to 75th percentile") },
  ];
  return (
    <section aria-label={t("Key figures")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(({ icon: Icon, label, value, hint }) => (
        <div key={label} className="card px-4 py-4 sm:px-5">
          <p className="flex items-center gap-2 text-xs font-medium text-ink-400">
            <Icon className="size-3.5 text-ink-500" aria-hidden />
            {label}
          </p>
          <p className="mt-2 font-display text-lg font-bold tracking-tight text-gold-200 tabular-nums sm:text-2xl">{value}</p>
          <p className="mt-1 text-xs text-ink-500">{hint}</p>
        </div>
      ))}
    </section>
  );
}
