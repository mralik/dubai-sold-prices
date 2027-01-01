import { useState } from "react";
import type { AskResult } from "../api";
import { salesCount } from "../format";
import { t } from "../language";
import { checkFigure } from "../priceCheck";

/** The similar sales behind a price check, with a line at the asking price. On the answer and the client report. */
export function PriceBars({ check, className }: { check: NonNullable<AskResult["priceCheck"]>; className: string }) {
  const [active, setActive] = useState<number | null>(null);
  const { main, bars, value } = check;
  if (bars.length === 0) return null;
  const tallest = Math.max(1, ...bars.map((bar) => bar.count));
  const from = bars[0]!.from;
  const to = bars.at(-1)!.to;
  const marker = Math.min(100, Math.max(0, ((value - from) / (to - from)) * 100));
  const bar = active === null ? null : bars[active];
  return (
    <figure className={className}>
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
  );
}
