import { Columns3 } from "lucide-react";
import { Fragment } from "react";
import type { AskResult } from "../api";
import { comparedGroups } from "../compared";
import { aed, dirhams, num, perSqft } from "../format";
import { t } from "../language";

type Side = AskResult["areas"][number];

/** The middle half of prices, or of prices per sq ft when the question was about those. */
export function sideRange(side: Side, perFoot: boolean): string {
  const [low, high] = perFoot ? [side.psfP25, side.psfP75] : [side.priceP25, side.priceP75];
  if (low === null || high === null) return "–";
  return `${perFoot ? dirhams(low) : aed(low)} – ${perFoot ? perSqft(high) : aed(high)}`.replace(/ /g, "\u00a0").replace("–\u00a0", "– ");
}

/** The figures of each place or bedroom count compared. One median across all of them would mean little. */
export function SideBySide({ result }: { result: AskResult }) {
  const perFoot = result.plan.metric === "median_price_per_sqft";
  const figures = (side: Side) => [
    { label: t("Median price"), value: aed(side.medianPrice) },
    { label: t("Median per sq ft"), value: dirhams(side.medianPricePerSqft) },
    { label: t("Middle half"), value: sideRange(side, perFoot) },
    { label: t("Sales"), value: num(side.count) },
  ];
  const groups = comparedGroups(result);
  const labels = figures(result.areas[0]!).map((figure) => figure.label);
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="sides-heading">
      <h2 id="sides-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-100">
        <Columns3 className="size-4 text-ink-500" aria-hidden />
        {t("Side by side")}
      </h2>
      <table className="mt-3 hidden w-full text-sm tabular-nums sm:table">
        <thead className="text-xs text-ink-500">
          <tr><td />{labels.map((label) => <th key={label} scope="col" className="py-2 ps-4 text-end font-medium">{label}</th>)}</tr>
        </thead>
        {groups.map(({ label, sides }) => (
          <tbody key={label} data-compared-group={label}>
            {label && <tr className="border-t border-line/[0.06]"><th scope="rowgroup" colSpan={labels.length + 1} className="pt-4 pb-1 text-start text-xs font-semibold text-gulf-300">{label}</th></tr>}
            {sides.map((side) => (
              <tr key={side.area} className={label ? "" : "border-t border-line/[0.06]"}>
                <th scope="row" className="py-3 text-start font-medium text-ink-100">{side.area}</th>
                {figures(side).map((figure, i) => <td key={figure.label} className={`py-3 ps-4 text-end ${i === 0 ? "font-display text-base font-bold whitespace-nowrap text-gold-200" : "text-ink-200"}`}>{figure.value}</td>)}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <ul className="mt-2 sm:hidden">
        {groups.map(({ label, sides }) => (
          <Fragment key={label}>
            {sides.map((side) => (
              <li key={side.area} className="border-t border-line/[0.06] py-4 first:border-0">
                {label && <p className="text-xs font-semibold text-gulf-300">{label}</p>}
                <h3 className="text-sm font-semibold text-ink-100">{side.area}</h3>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm tabular-nums">
                  {figures(side).map((figure, i) => (
                    <div key={figure.label}><dt className="text-xs text-ink-500">{figure.label}</dt><dd className={i === 0 ? "font-display text-base font-bold text-gold-200" : "text-ink-200"}>{figure.value}</dd></div>
                  ))}
                </dl>
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
