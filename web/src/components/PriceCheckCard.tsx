import { Gauge } from "lucide-react";
import { useState } from "react";
import type { AskResult } from "../api";
import { num, salesCount } from "../format";
import { t } from "../language";
import { DIAL_COLORS, askedPrice, cheaperShare, checkFigure, checkVerdict, readSizeText } from "../priceCheck";
import { PriceDial } from "./PriceDial";

/** Size changes a price more than anything else the records hold, and few visitors know they can give it. */
function SizePrompt({ onSize }: { onSize: (size: number) => void }) {
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState(false);
  return (
    <form className="mt-6 rounded-xl border border-gulf-400/30 bg-gulf-400/[0.06] px-4 py-4" onSubmit={(event) => { event.preventDefault(); const size = readSizeText(text); setWrong(size === null); if (size !== null) onSize(size); }}>
      <label htmlFor="check-size" className="block text-sm font-semibold text-ink-100">{t("Know the size of the home?")}</label>
      <p id="check-size-hint" className="mt-0.5 text-sm text-ink-300">{t("Add it to compare only with homes of a similar size.")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input id="check-size" inputMode="numeric" autoComplete="off" dir="ltr" value={text} onChange={(event) => { setText(event.target.value); setWrong(false); }} placeholder="850" aria-describedby="check-size-hint" aria-invalid={wrong}
          className="focus-ring h-11 w-28 rounded-xl border border-line/15 bg-night-850 px-3 text-base text-ink-100 tabular-nums placeholder:text-ink-500" />
        <span className="text-sm text-ink-400">{t("sq ft")}</span>
        <button type="submit" className="focus-ring h-11 rounded-xl bg-gulf-300 px-4 text-sm font-semibold text-night-850 hover:opacity-90">{t("Compare")}</button>
      </div>
      {wrong && <p role="alert" className="mt-2 text-sm text-ink-100">{t("Enter a size in sq ft, such as 850.")}</p>}
    </form>
  );
}

/** Where an asking price sits among past sales of similar homes. */
export function PriceCheckCard({ result, onSize }: { result: AskResult; onSize?: (size: number) => void }) {
  const [active, setActive] = useState<number | null>(null);
  const check = result.priceCheck;
  if (!check) return null;
  const { main, other, bars, value } = check;
  const tallest = Math.max(1, ...bars.map((bar) => bar.count));
  const from = bars[0]?.from ?? 0;
  const to = bars.at(-1)?.to ?? 1;
  const marker = Math.min(100, Math.max(0, ((value - from) / (to - from)) * 100));
  const bar = active === null ? null : bars[active];
  const figures = [
    { label: t("Asking price"), value: askedPrice(check) },
    { label: t("Median of similar sales"), value: checkFigure(check, main.median) },
    { label: t("Middle half"), value: `${checkFigure(check, main.p25)} – ${checkFigure(check, main.p75)}`.replace(/ /g, "\u00a0").replace("–\u00a0", "– ") },
  ];
  return (
    <section className="card px-5 py-6 sm:px-7" aria-labelledby="price-check-heading">
      <h2 id="price-check-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-100">
        <Gauge className="size-4 text-ink-500" aria-hidden />
        {t("Asking price against past sales")}
      </h2>
      <div className="mt-5 grid items-center gap-8 md:grid-cols-2">
        <div className="mx-auto w-full max-w-72 text-center">
          <PriceDial percent={main.lowerPct} label={`${checkVerdict(check)}. ${cheaperShare(check)}`} colors={DIAL_COLORS} />
          <div dir="ltr" className="mt-1 flex justify-between text-xs text-ink-400" aria-hidden>
            <span>{t("Lower")}</span><span>{t("Higher")}</span>
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-ink-100">{checkVerdict(check)}</p>
          <p className="mt-1 text-sm text-ink-300">{cheaperShare(check)}</p>
        </div>
        <div>
          <dl className="space-y-3">
            {figures.map((figure) => (
              <div key={figure.label} className="flex items-baseline justify-between gap-4 border-b border-line/[0.07] pb-3 last:border-0">
                <dt className="text-sm text-ink-400">{figure.label}</dt>
                <dd className="text-end font-semibold text-ink-100 tabular-nums">{figure.value}</dd>
              </div>
            ))}
          </dl>
          {other && (
            <p className="rounded-xl border border-line/10 bg-line/[0.03] px-3 py-2 text-sm text-ink-300">
              {t(other.registration === "off-plan" ? "Against off-plan homes instead: {percent}% of {sales} were lower." : "Against ready homes instead: {percent}% of {sales} were lower.", { percent: other.lowerPct, sales: salesCount(other.count) })}
            </p>
          )}
        </div>
      </div>
      {onSize && check.sizeSqft === null && check.basis === "price" && <SizePrompt onSize={onSize} />}
      {bars.length > 0 && (
        <figure className="mt-7">
          <figcaption className="flex flex-wrap justify-between gap-2 text-xs text-ink-400">
            <span>{check.basis === "psf" ? t("Similar sales by price per sq ft") : t("Similar sales by price")}</span>
            <span className="tabular-nums">{bar ? `${checkFigure(check, bar.from)} – ${checkFigure(check, bar.to)}: ${salesCount(bar.count)}` : salesCount(main.count)}</span>
          </figcaption>
          <div dir="ltr" className="relative mt-3 flex h-28 items-end gap-0.5 border-b border-line/20" onPointerLeave={() => setActive(null)} role="img" aria-label={t("Half of similar sales were between {from} and {to}.", { from: checkFigure(check, main.p25), to: checkFigure(check, main.p75) })}>
            {bars.map((item, index) => {
              const middle = (item.from + item.to) / 2;
              return (
                <div key={item.from} className="flex h-full flex-1 items-end" onPointerEnter={() => setActive(index)} onPointerDown={() => setActive(index)}>
                  <div className={`w-full rounded-t ${active === index ? "opacity-70" : ""} ${middle >= main.p25 && middle <= main.p75 ? "bg-gulf-400" : "bg-night-600"}`} style={{ height: item.count === 0 ? 0 : `${Math.max(2, (item.count / tallest) * 100)}%` }} />
                </div>
              );
            })}
            <span className="pointer-events-none absolute -top-1 bottom-0 w-0.5 -translate-x-1/2 bg-ink-100" style={{ left: `${marker}%` }} aria-hidden />
          </div>
          <div dir="ltr" className="mt-1.5 flex justify-between text-xs text-ink-400 tabular-nums">
            <bdi>{checkFigure(check, from)}</bdi><bdi>{checkFigure(check, to)}</bdi>
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-400">
            <li className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-ink-100" aria-hidden />{value > to || value < from ? t("Asking price, beyond this chart") : t("Asking price")}</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-gulf-400" aria-hidden />{t("Middle half of sales")}</li>
            <li>{t("The end bars include sales beyond the chart.")}</li>
          </ul>
        </figure>
      )}
      <p className="mt-5 text-xs leading-relaxed text-ink-500">{t("This compares {count} past sales. It isn't a valuation: the records don't show the floor, view or condition.", { count: num(main.count) })}</p>
    </section>
  );
}
