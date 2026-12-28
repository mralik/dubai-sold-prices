import { AlertTriangle, FileCheck2, Info } from "lucide-react";
import type { AskResult } from "../api";
import { LOW_SAMPLE_WARNING, VERY_LOW_SAMPLE_WARNING } from "../../../server/thresholds";
import { aed, dirhams, keepAmounts, monthEnd, num, perSqft, salesCount } from "../format";
import { DLD_SOURCE_URL, isDldData } from "../dataSource";
import { isArabic, t } from "../language";
import { reportSources } from "../report";
import { askedPrice, checkFigure, fewSalesNote, gapText } from "../priceCheck";

function primaryMetric(result: AskResult): string | null {
  if (!result.summary || result.summary.count === 0 || result.areas.length > 1 || result.priceCheck || result.budget) return null;
  if (result.plan.metric === "count") return salesCount(result.summary.count);
  if (result.plan.metric === "median_price_per_sqft") return result.summary.medianPricePerSqft === null ? null : perSqft(result.summary.medianPricePerSqft);
  return aed(result.summary.medianPrice);
}

/** A price check at a glance: the price, how far it is from the median, and what it was compared with. */
function PriceAnswer({ result, check }: { result: AskResult; check: NonNullable<AskResult["priceCheck"]> }) {
  const { main } = check;
  const { summary } = result;
  const range = `${checkFigure(check, main.p25)} – ${checkFigure(check, main.p75)}`.replace(/ /g, "\u00a0").replace("–\u00a0", "– ");
  const byFoot = check.basis === "psf";
  const figures = [
    { label: byFoot ? t("Median per sq ft") : t("Median price"), value: checkFigure(check, main.median) },
    byFoot ? { label: t("Median price"), value: aed(summary?.medianPrice ?? null) } : { label: t("Median per sq ft"), value: dirhams(summary?.medianPricePerSqft ?? null) },
    // A whole row on phones, where a range in Arabic is too long for half of one.
    { label: t("Usual range"), value: range, wide: true },
  ];
  // Where, what and when. The last one is the asking price, which is shown below in full.
  const [place, ...home] = result.interpretation.slice(0, 5);
  return (
    <>
      <p className="mt-4 font-semibold text-ink-100"><bdi>{place}</bdi></p>
      <p className="mt-0.5 text-sm text-ink-400">{home.join(" · ")}</p>
      <p className="mt-4 font-display text-4xl leading-none font-extrabold tracking-tight text-gold-200 sm:text-5xl">{askedPrice(check)}</p>
      {check.sizeSqft !== null && <p className="mt-2 text-sm text-ink-300">{t("For {size} sq ft", { size: num(check.sizeSqft) })}{byFoot ? ` · ${perSqft(check.value)}` : ""}</p>}
      <p className="mt-3 text-lg font-semibold text-ink-100 sm:text-xl">{gapText(check)}</p>
      <p className="mt-1 text-ink-300">{t(byFoot ? "{percent}% of {count} similar sales were lower per sq ft" : "{percent}% of {count} similar sales were lower", { percent: main.lowerPct, count: num(main.count) })}</p>
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-line/[0.07] pt-5 sm:grid-cols-[1fr_1fr_2fr]">
        {figures.map((figure) => (
          <div key={figure.label} className={`min-w-0 ${figure.wide ? "col-span-2 sm:col-span-1" : ""}`}>
            <dt className="text-xs text-ink-400">{figure.label}</dt>
            <dd className="mt-1 font-display text-lg font-bold tracking-tight text-ink-100 tabular-nums">{figure.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** The two kinds of sale side by side, because the figure above mixes them and they often cost different amounts. */
function SplitTiles({ split }: { split: NonNullable<AskResult["registrationSplit"]> }) {
  return (
    <div className="mt-5">
      <p className="text-sm text-ink-400">{t("That mixes ready and off-plan homes. Apart, they were:")}</p>
      <dl className="mt-2.5 grid max-w-2xl grid-cols-2 gap-3">
        {([["ready", split.ready.line], ["off-plan", split.offPlan.line]] as const).map(([kind, line]) => {
          // "Ready · AED 1.51M · 597 sales", already in the page's language.
          const [label, figure, count] = line.split(" · ");
          return (
            <div key={kind} data-split-line={kind} className="min-w-0 rounded-xl border border-line/10 bg-line/[0.03] px-3 py-3.5 sm:px-4">
              <dt className="text-sm font-semibold text-ink-300">{label}</dt>
              <dd className="mt-1 font-display text-xl font-bold tracking-tight text-ink-100 tabular-nums sm:text-2xl rtl:max-sm:text-base">{keepAmounts(figure ?? "")}</dd>
              <dd className="mt-0.5 text-xs text-ink-400">{count}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function AnswerCard({ result, salesTo }: { result: AskResult; /** The last month of sales, as "2026-11". */ salesTo?: string }) {
  const { answer, warnings, planner, summary } = result;
  if (!answer) return null;
  const empty = summary?.count === 0;
  const phoneMetric = primaryMetric(result);
  const check = result.priceCheck;
  const few = fewSalesNote(result);
  // The first line of a price check gives the median and the gap, which are shown as figures.
  const details = check ? answer.details.slice(1) : answer.details;
  return (
    <section className="card overflow-hidden" aria-labelledby="answer-heading">
      <div className="px-5 py-6 sm:px-8 sm:py-7">
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line/10 bg-line/[0.03] px-2.5 py-1 font-semibold text-ink-300">
            {empty ? <Info className="size-3.5" aria-hidden /> : <FileCheck2 className="size-3.5" aria-hidden />}
            <span id="answer-heading">{t("Market evidence")}</span>
          </span>
          <span className="truncate text-ink-400">{isArabic() ? "«" : "“"}<bdi>{result.question}</bdi>{isArabic() ? "»" : "”"}</span>
          {result.filtered && <span className="rounded-full bg-gulf-400/10 px-2 py-0.5 font-medium text-gulf-300">{t("Changed with filters")}</span>}
        </p>
        {phoneMetric && <p className="mt-4 font-display text-4xl leading-none font-extrabold tracking-tight text-gold-200 sm:hidden">{phoneMetric}</p>}
        {check ? <PriceAnswer result={result} check={check} /> : <p className={`leading-relaxed text-pretty text-ink-100 ${phoneMetric ? "mt-3 text-base sm:mt-4 sm:font-display sm:text-3xl sm:leading-snug sm:font-semibold sm:tracking-tight" : "mt-4 font-display text-xl leading-snug font-semibold tracking-tight sm:text-3xl"}`}>{keepAmounts(answer.headline)}</p>}
        {result.registrationSplit && (
          <SplitTiles split={result.registrationSplit} />
        )}
        {details.length > 0 && (
          <ul className="mt-4 space-y-2 text-ink-300">
            {details.map((d) => (
              <li key={d} className="flex gap-2.5">
                <span className="mt-2 size-1.5 shrink-0 rotate-45 bg-ink-500" aria-hidden />
                {keepAmounts(d)}
              </li>
            ))}
          </ul>
        )}
        {result.lowSample && (
          <div className="mt-5 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3 py-3 text-sm text-ink-300" role="note">
            <p className="flex items-start gap-2 font-medium"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />{t(LOW_SAMPLE_WARNING)}</p>
            {(summary?.count ?? 0) < 5 && <p className="mt-1 ps-6">{t(VERY_LOW_SAMPLE_WARNING)}</p>}
          </div>
        )}
        {few && (
          <p className="mt-5 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3 py-3 text-sm font-medium text-ink-300" role="note" data-few-sales><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />{few}</p>
        )}
        {(warnings.length > 0 || planner.note) && (
          <ul className="mt-5 space-y-2">
            {[...(planner.note ? [planner.note] : []), ...warnings].map((w) => (
              <li key={w} className="flex items-start gap-2 rounded-xl border border-line/10 bg-line/[0.03] px-3 py-2 text-sm text-ink-300">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {keepAmounts(w)}
              </li>
            ))}
          </ul>
        )}
        {!empty && isDldData(result.dataAttribution) && (
          <p className="mt-5 text-xs text-ink-500">{t("Source: Dubai Land Department, via")} <a href={reportSources(result)[0] ?? DLD_SOURCE_URL} target="_blank" rel="noopener" className="focus-ring rounded underline decoration-line/30 underline-offset-2 hover:text-ink-300">data.dubai</a>{salesTo && !result.plan.rentals && <> · {t("Sales up to {date}", { date: monthEnd(salesTo) })}</>}</p>
        )}
      </div>
    </section>
  );
}
