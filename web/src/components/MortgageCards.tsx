import { Landmark } from "lucide-react";
import type { MortgageBands, MortgageCount, MortgageFigures } from "../../../server/mortgages";
import { MIN_READY_SALES, PRICE_BANDS } from "../../../server/thresholds";
import { marketPath } from "../areaRoute";
import { aed, monthLong, num, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { LINE_COLORS } from "../lineColors";
import type { Homes } from "../market";
import { useTheme } from "../theme";

const share = ({ ready, mortgaged }: MortgageCount) => Math.round((mortgaged / ready) * 100);
const ofSales = ({ ready, mortgaged }: MortgageCount) => t("{count} of {total} ready sales", { count: num(mortgaged), total: num(ready) });

function Bar({ percent }: { percent: number }) {
  const { theme } = useTheme();
  return <span className="block h-2.5 overflow-hidden rounded-full bg-line/[0.06]" aria-hidden><span className="block h-full rounded-full" style={{ width: `${percent}%`, background: LINE_COLORS[theme][0] }} /></span>;
}

export const bandName = (index: number): string =>
  index === 0 ? t("Under {price}", { price: aed(PRICE_BANDS[1]) }) : index === PRICE_BANDS.length - 1 ? t("{price} or more", { price: aed(PRICE_BANDS[index]) }) : t("{from} to {to}", { from: aed(PRICE_BANDS[index]), to: aed(PRICE_BANDS[index + 1]) });

export const bandsFor = ({ apartments, villas }: MortgageBands, homes: Homes): MortgageCount[] =>
  homes === "all" ? apartments.map((count, i) => ({ ready: count.ready + villas[i]!.ready, mortgaged: count.mortgaged + villas[i]!.mortgaged })) : homes === "villas" ? villas : apartments;

/** On the market page: the last 12 months by price. */
export function MortgageBandsCard({ bands, homes, title, from, to }: { bands: MortgageBands; homes: Homes; title: string; from: string; to: string }) {
  const rows = bandsFor(bands, homes).map((count, i) => ({ name: bandName(i), count, percent: count.ready >= MIN_READY_SALES ? share(count) : null }));
  const most = rows.reduce((best, row) => ((row.percent ?? -1) > (best.percent ?? -1) ? row : best));
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="mortgage-price-heading">
      <h2 id="mortgage-price-heading" className="flex items-center gap-2 section-title"><Landmark className="size-4 shrink-0 text-ink-500" aria-hidden />{title}</h2>
      <p className="mt-1 text-xs leading-relaxed text-ink-500">{t("Ready homes sold from {from} to {to}.", { from: monthLong(from), to: monthLong(to) })}</p>
      {most.percent !== null && <p className="mt-3 text-base text-ink-200">{t("Highest at {band}: about {percent}% of ready sales had a matching mortgage.", { band: most.name, percent: most.percent })}</p>}
      <ul className="mt-4 space-y-3.5">
        {rows.map(({ name, count, percent }) => (
          <li key={name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 text-sm tabular-nums sm:grid-cols-[9.5rem_minmax(0,1fr)_3rem_11rem]">
            <span className="text-ink-300">{name}</span>
            <span className="order-3 col-span-2 sm:order-none sm:col-span-1"><Bar percent={percent ?? 0} /></span>
            <span className="text-end font-semibold text-ink-100">{percent === null ? "–" : `${percent}%`}</span>
            <span className="order-4 col-span-2 text-xs text-ink-400 sm:order-none sm:col-span-1 sm:text-end">{percent === null ? `${t("Too few sales")} · ${salesCount(count.ready)}` : ofSales(count)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{t("An estimate, explained below. A share needs at least {count} ready sales.", { count: MIN_READY_SALES })}</p>
    </section>
  );
}

/** On an area page: its share beside Dubai's, for each kind of home with enough ready sales. */
export function AreaMortgageCard({ figures: { own, dubai }, from, to }: { figures: MortgageFigures; from: string; to: string }) {
  const kinds = ([["apartments", t("Apartments")], ["villas", t("Villas and townhouses")]] as const).flatMap(([kind, name]) => (own[kind] ? [{ kind, name, count: own[kind], all: dubai[kind] }] : []));
  if (kinds.length === 0) return null;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="mortgage-heading">
      <h2 id="mortgage-heading" className="flex items-center gap-2 section-title"><Landmark className="size-4 shrink-0 text-ink-500" aria-hidden />{t("Bought with a mortgage")}</h2>
      <p className="mt-1 text-xs leading-relaxed text-ink-500">{t("Estimated share of ready homes sold from {from} to {to}.", { from: monthLong(from), to: monthLong(to) })}</p>
      <ul className="mt-4 grid gap-6 sm:grid-cols-2 sm:gap-10">
        {kinds.map(({ kind, name, count, all }) => (
          <li key={kind} className="tabular-nums">
            <h3 className="text-xs font-medium text-ink-400">{name}</h3>
            <p className="mt-1 key-figure">{share(count)}%</p>
            <div className="mt-2.5"><Bar percent={share(count)} /></div>
            <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-xs text-ink-400"><span>{ofSales(count)}</span><span>{t("All of Dubai: {percent}%", { percent: share(all) })}</span></p>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
        {t("A home counts when a mortgage was registered the same day for one of the same size in the same building or project. The other buyers didn't all pay cash: some loans are registered later or in another way.")}{" "}
        <a href={marketPath(getLanguage())} className="focus-ring rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("See the whole market")}</a>
      </p>
    </section>
  );
}
