import { AlertTriangle, Check, Copy, ExternalLink, Printer, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AskResult } from "../api";
import { aed, dateShort, dirhams, keepAmounts, monthLong, num, perSqft, roomsLabel, today, typeLabel } from "../format";
import { isArabic, t } from "../language";
import { holdKeyboard } from "../popup";
import { buildReportTitle, buildWhatsAppSummary, forClient, hasYears, initialSalesLines, reportDetails, reportKind, reportSources, selectComparables, type AgentDetails } from "../report";
import { withinLabel } from "../budget";
import { closestFirst, fewSalesNote, yieldLines } from "../priceCheck";
import { comparedGroups, SPLIT_TOGETHER } from "../compared";
import { isDldData } from "../dataSource";
import { SourceCredit } from "./Footer";
import { Logo } from "./Header";
import { HistoryChart } from "./HistoryChart";
import { PriceBars } from "./PriceBars";
import { RentCard } from "./RentCard";
import { RentCheckCard } from "./RentCheckCard";
import { ShareCardButton } from "./ShareCardButton";
import { TrendChart } from "./TrendChart";
import { LOW_SAMPLE_WARNING, VERY_LOW_SAMPLE_WARNING } from "../../../server/thresholds";
import { SIZE_STEP } from "../../../server/sizeBand";

const CALCULATED = {
  sales: "Figures use medians calculated from the registered sales matching these filters.",
  yearlySales: "Each year's figure is calculated from the registered sales matching these filters.",
  rent: "Figures are calculated from registered one-year rent contracts for a single home that match these filters.",
  yield: "Gross yield is the median rent on new contracts divided by the median price of ready sales. It's before service charges, empty months, fees and tax, and it isn't a forecast or advice.",
};

interface Props {
  result: AskResult;
  agent: AgentDetails;
  /** The answer's address, for the WhatsApp message. */
  link?: string;
  onClose: () => void;
}

export default function ReportView({ result, agent, link, onClose }: Props) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const close = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  useEffect(() => holdKeyboard(popup.current!, onClose, { first: close.current! }), []);
  const kind = reportKind(result);
  // Rent, yield and yearly answers have no list of sales behind them.
  const summary = kind === "sales" ? result.summary : null;
  const comparing = result.areas.length > 1;
  const title = buildReportTitle(result.plan, result.placeLabels);
  const text = buildWhatsAppSummary(result, agent, link);
  const comparables = closestFirst(result) ? result.records.slice(0, 10) : selectComparables(result.records);
  const [yieldText, yieldNote] = yieldLines(result);
  const few = fewSalesNote(result);
  const date = today();
  const split = summary && !comparing ? result.registrationSplit : null;
  const psfRange = result.plan.metric === "median_price_per_sqft";
  const middleHalf = !summary ? "–" : psfRange
    ? summary.psfP25 !== null && summary.psfP75 !== null ? `${dirhams(summary.psfP25)} – ${perSqft(summary.psfP75)}` : "–"
    : summary.priceP25 !== null && summary.priceP75 !== null ? `${aed(summary.priceP25)} – ${aed(summary.priceP75)}` : "–";

  // A price check has its own chart, so the sales come right after it and the months last. It then fits two pages.
  const monthly = result.series.length >= 2 && (
    <div className={`report-chart border-y border-slate-200 ${result.priceCheck ? "mt-7 py-2" : "py-5"}`}>
      <TrendChart result={result} compact={Boolean(result.priceCheck)} printMode />
    </div>
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <div ref={popup} className="report-overlay fixed inset-0 z-50 overflow-y-auto bg-night-900 px-3 pt-3 pb-24 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="client-report-title">
      <div className="report-toolbar mx-auto mb-3 flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <button ref={close} type="button" onClick={onClose} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-xl border border-line/10 bg-night-850 px-3 text-sm text-ink-300 hover:bg-line/5">
          <X className="size-4" aria-hidden /> {t("Close")}
        </button>
        <div className="hidden flex-wrap justify-end gap-2 sm:flex">
          <button type="button" onClick={() => void copy()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-xl border border-line/10 bg-night-850 px-3 text-sm font-medium text-ink-300 hover:bg-line/5">
            {copyState === "copied" ? <Check className="size-4 text-gulf-300" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {t("Copy WhatsApp summary")}
          </button>
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-xl border border-gulf-400/30 bg-gulf-400/10 px-3 text-sm font-medium text-gulf-300 hover:bg-gulf-400/15">
            {t("Open in WhatsApp")} <ExternalLink className="size-3.5" aria-hidden />
          </a>
          <ShareCardButton result={result} link={link} tone="quiet" />
          <button type="button" onClick={() => window.print()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-xl bg-gold-400 px-3 text-sm font-semibold text-on-accent hover:brightness-110">
            <Printer className="size-4" aria-hidden /> {t("Print / Save PDF")}
          </button>
        </div>
      </div>

      <p className={`report-copy-status fixed end-3 bottom-20 z-[60] rounded-lg bg-night-850 px-3 py-2 text-xs text-ink-300 shadow-lg transition sm:static sm:mx-auto sm:mb-2 sm:max-w-[210mm] sm:bg-transparent sm:p-0 sm:text-end sm:shadow-none ${copyState === "idle" ? "pointer-events-none opacity-0" : "opacity-100"}`} aria-live="polite">
        {copyState === "copied" ? t("Summary copied.") : copyState === "failed" ? t("Could not copy. Check browser clipboard permission.") : ""}
      </p>

      <article className={`report-paper ${result.priceCheck ? "report-check" : ""} mx-auto max-w-[210mm] bg-white px-5 py-7 text-slate-900 shadow-2xl sm:px-10 sm:py-10`}>
        <header className="report-block flex flex-wrap items-start justify-between gap-5 border-b border-slate-200 pb-6">
          <div>
            <p className="flex items-center gap-2.5 font-display text-[15px] font-bold"><Logo />{t("Sold in Dubai")}</p>
            <p className="mt-4 text-xl font-bold">{agent.name}</p>
            {agent.agency && <p className="text-sm text-slate-600">{agent.agency}</p>}
          </div>
          <div className="text-end">
            <span className="inline-flex rounded-full border border-amber-700/25 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-amber-800 uppercase">{t(result.dataSourceLabel ?? "Sample data")}</span>
            <p className="mt-2 text-sm font-medium text-slate-600">{t("Created {date}", { date })}</p>
          </div>
        </header>

        <section className="report-block py-7">
          <h1 id="client-report-title" className="text-xl leading-tight font-bold sm:text-2xl">{title}</h1>
          {!summary && result.answer && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="font-semibold">{keepAmounts(result.answer.headline)}</p>
              {reportDetails(result).map((line) => <p key={line} className="mt-1.5 text-sm text-slate-600">{keepAmounts(line)}</p>)}
            </div>
          )}
          {summary && (result.priceCheck || result.budget || comparing) && result.answer && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-xs font-semibold text-slate-500">{result.budget ? withinLabel(result.budget) : comparing ? t("Side by side") : t("Asking price against past sales")}</p>
              <p className="mt-1 font-semibold">{keepAmounts(result.answer.headline)}</p>
              {(result.priceCheck || comparing) && <p className="mt-1 text-sm text-slate-600">{reportDetails(result).join(" ")}</p>}
              {yieldText && <div className="mt-3 border-t border-slate-200 pt-3" data-yield-at-price><p className="text-sm font-semibold">{yieldText}</p><p className="mt-1 text-sm text-slate-600">{keepAmounts(yieldNote ?? "")}</p></div>}
            </div>
          )}
          {split && (
            <table className="mt-6 w-full text-start text-sm" data-report-split>
              <thead className="border-y border-slate-200 bg-slate-50 text-xs text-slate-500"><tr>{[t("Off-plan and ready"), psfRange ? t("Median per sq ft") : t("Median price"), t("Sales")].map((label) => <th key={label} scope="col" className="px-2 py-2 text-start font-medium">{label}</th>)}</tr></thead>
              <tbody>{([["Off-plan", split.offPlan], ["Ready", split.ready]] as const).map(([label, side]) => <tr key={label} className="border-b border-slate-200"><th scope="row" className="px-2 py-2 text-start font-medium">{t(label)}</th><td className="px-2 py-2 font-semibold">{psfRange ? dirhams(side.median) : aed(side.median)}</td><td className="px-2 py-2">{num(side.count)}</td></tr>)}</tbody>
            </table>
          )}
          {split && <p className="mt-6 text-xs font-semibold text-slate-500">{t(SPLIT_TOGETHER)}</p>}
          {summary && (comparing ? (
            <table className="mt-6 w-full text-start text-sm">
              <thead className="border-y border-slate-200 bg-slate-50 text-xs text-slate-500"><tr>{[t("Place"), t("Median price"), t("Median per sq ft"), t("Sales")].map((label) => <th key={label} scope="col" className="px-2 py-2 text-start font-medium">{label}</th>)}</tr></thead>
              {comparedGroups(result).map(({ label, sides }) => <tbody key={label} data-compared-group={label}>{label && <tr className="border-b border-slate-200"><th scope="rowgroup" colSpan={4} className="px-2 pt-4 pb-1.5 text-start text-xs font-semibold text-slate-500">{label}</th></tr>}{sides.map((side) => <tr key={side.area} className="border-b border-slate-200"><th scope="row" className="px-2 py-2 text-start font-medium">{side.area}</th><td className="px-2 py-2 font-semibold">{aed(side.medianPrice)}</td><td className="px-2 py-2">{dirhams(side.medianPricePerSqft)}</td><td className="px-2 py-2">{num(side.count)}</td></tr>)}</tbody>)}
            </table>
          ) : <div className={`${split ? "mt-2" : "mt-6"} grid grid-cols-2 gap-3 ${summary.count < 5 ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
            {[
              [t("Median price"), aed(summary.medianPrice)],
              [t("Median per sq ft"), dirhams(summary.medianPricePerSqft)],
              [t("Sales"), num(summary.count)],
              ...(summary.count >= 5 ? [[t("Middle half"), middleHalf]] : []),
            ].map(([label, value]) => (
              <div key={label} className="report-card border-t border-slate-300 py-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {label === t("Middle half") && !psfRange && summary.priceP25 !== null && summary.priceP75 !== null ? (
                    <><span className="whitespace-nowrap">{aed(summary.priceP25)}</span><span> – </span><span className="whitespace-nowrap">{aed(summary.priceP75)}</span></>
                  ) : value}
                </p>
              </div>
            ))}
          </div>)}
          {summary && !result.priceCheck && !comparing && initialSalesLines(result).map((line) => <p key={line} className="mt-3 text-sm text-slate-600">{keepAmounts(line)}</p>)}
          {few && <p className="mt-5 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm font-semibold text-amber-950" role="note" data-few-sales><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{few}</p>}
          {summary && result.lowSample && (
            <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950" role="note">
              <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{t(LOW_SAMPLE_WARNING)}</p>
              {summary.count < 5 && <p className="mt-1 ps-6">{t(VERY_LOW_SAMPLE_WARNING)}</p>}
            </div>
          )}
          {result.warnings.map(forClient).filter(Boolean).map((warning) => (
            <p key={warning} className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700" role="note">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{warning}
            </p>
          ))}
        </section>

        {result.priceCheck && <PriceBars check={result.priceCheck} className="report-block pb-7" />}

        {!result.priceCheck && monthly}

        {kind === "rents" && (
          <div className="report-figures">
            {result.rentCheck && <div className="border-t border-slate-200"><RentCheckCard result={result} /></div>}
            <div className="border-t border-slate-200"><RentCard result={result} /></div>
          </div>
        )}
        {!summary && hasYears(result.history) && <div className="report-figures border-t border-slate-200"><HistoryChart result={result} printMode /></div>}

        {summary && <section className="mt-7">
          <h2 className="text-lg font-bold">{t("Comparable sales")}</h2>
          <p className="mt-1 text-sm text-slate-500">{result.budget ? (result.budget.from === null ? t("The ten most recent sales within the budget.") : t("The ten most recent sales in this price range.")) : closestFirst(result) ? t("Up to ten matching sales. Sizes within {step}% of {size} come first, then within {next}%, and so on, with the newest first in each group.", { step: SIZE_STEP * 100, next: SIZE_STEP * 200, size: t("{size} sq ft", { size: num(result.priceCheck!.sizeSqft!) }) }) : t("The ten most recent matching records available to this report.")}{result.unusual ? ` ${result.unusual.count === 1 ? t("1 matching sale registered at an unusually low price isn't counted in this report.") : t("{count} matching sales registered at an unusually low price aren't counted in this report.", { count: num(result.unusual.count) })}` : ""}</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-start text-xs">
              <thead className="border-y border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2 py-2 font-semibold">{t("Date")}</th><th className="px-2 py-2 font-semibold">{t("Area · project")}</th><th className="px-2 py-2 font-semibold">{t("Type")}</th><th className="px-2 py-2 text-end font-semibold">{t("Size")}</th><th className="px-2 py-2 text-end font-semibold">{t("Price")}</th><th className="px-2 py-2 text-end font-semibold">{t("Per sq ft")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparables.map((record) => (
                  <tr key={record.transaction_id}>
                    <td className="px-2 py-2 whitespace-nowrap">{dateShort(record.instance_date)}</td>
                    <td className="px-2 py-2"><span className="font-semibold">{record.area_name_en}</span><span className="block text-slate-500">{record.project_name}</span></td>
                    <td className="px-2 py-2 whitespace-nowrap">{typeLabel(record.property_type)} · {roomsLabel(record.rooms)}</td>
                    <td className="px-2 py-2 text-end whitespace-nowrap">{num(record.size_sqft)} {t("sq ft")}</td>
                    <td className="px-2 py-2 text-end font-semibold whitespace-nowrap">{dirhams(record.price_aed)}</td>
                    <td className="px-2 py-2 text-end whitespace-nowrap">{dirhams(record.price_per_sqft)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>}
        {result.priceCheck && monthly}

        <section className="report-block mt-7 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h2 className="font-bold">{t("How this was calculated")}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {result.interpretation.map((part) => <li key={part} className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs">{part}</li>)}
          </ul>
          <p className="mt-3 text-sm text-slate-600">{t(CALCULATED[result.plan.rentals ?? (kind === "yearly" ? "yearlySales" : "sales")])}</p>
        </section>

        {agent.note && (
          <section className="report-block mt-7 border-s-4 border-amber-500 ps-4">
            <h2 className="font-bold">{t("Note from {name}", { name: agent.name })}</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{agent.note}</p>
          </section>
        )}

        <footer className="report-block mt-8 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500">
          {t("Market evidence, not a valuation. Data through {date}.", { date: isArabic() ? monthLong(result.dataAsOf) : result.dataAsOf })}{" "}
          {isDldData(result.dataAttribution) ? (
            // The URL is also printed in full, so a paper copy still points to the source.
            <><SourceCredit href={reportSources(result)[0]!} linkClassName="underline underline-offset-2" /> {reportSources(result).join(" · ")}</>
          ) : t(result.dataAttribution ?? "Synthetic data for demonstration only.")}
        </footer>
      </article>

      <div className="report-mobile-actions fixed inset-x-0 bottom-0 z-[55] grid grid-cols-4 gap-2 border-t border-line/10 bg-night-900/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:hidden">
        <button type="button" onClick={() => void copy()} className="focus-ring inline-flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border border-line/10 bg-night-850 text-xs font-medium text-ink-300">
          {copyState === "copied" ? <Check className="size-4 text-gulf-300" aria-hidden /> : <Copy className="size-4" aria-hidden />} {t("Copy")}
        </button>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="focus-ring inline-flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border border-gulf-400/30 bg-gulf-400/10 text-xs font-medium text-gulf-300">
          <ExternalLink className="size-4" aria-hidden /> {t("WhatsApp")}
        </a>
        <ShareCardButton result={result} link={link} tone="compact" />
        <button type="button" onClick={() => window.print()} className="focus-ring inline-flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl bg-gold-400 text-xs font-semibold text-on-accent">
          <Printer className="size-4" aria-hidden /> {t("Save PDF")}
        </button>
      </div>
    </div>
  );
}
