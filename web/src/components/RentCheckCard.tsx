import { Gauge } from "lucide-react";
import type { AskResult } from "../api";
import { contractsCount, dirhams, num } from "../format";
import { t } from "../language";
import { DIAL_COLORS } from "../priceCheck";
import { PriceDial } from "./PriceDial";

type Check = NonNullable<AskResult["rentCheck"]>;
type Group = Check["main"];

const kindLabel = (kind: Group["kind"]) => (kind === "new" ? t("New contracts") : t("Renewed contracts"));
const verdict = (rent: number, { p25, p75 }: Group) => (rent > p75 ? t("Higher than usual") : rent < p25 ? t("Lower than usual") : t("In the usual range"));
const lowerShare = (group: Group) => t(group.kind === "new" ? "{percent}% of new rents were lower" : "{percent}% of renewed rents were lower", { percent: group.lowerPct });
const range = (from: number, to: number) => `${dirhams(from)} – ${dirhams(to)}`.replace(/ /g, "\u00a0").replace("–\u00a0", "– ");

/** One line per kind of contract on a shared scale: the usual range, the median and this rent. */
function Scale({ check, groups }: { check: Check; groups: Group[] }) {
  const low = Math.min(...groups.map((group) => group.from));
  const high = Math.max(...groups.map((group) => group.to));
  const place = (value: number) => (high === low ? 50 : Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100)));
  const beyond = check.rent > high || check.rent < low;
  return (
    <figure className="mt-7">
      <figcaption className="text-xs text-ink-400">{t("This rent against new and renewed contracts, a year")}</figcaption>
      <div className="mt-3 space-y-4">
        {groups.map((group) => (
          <div key={group.kind}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-xs text-ink-400 tabular-nums">
              <span className="font-medium text-ink-200">{kindLabel(group.kind)}</span>
              <span>{contractsCount(group.count)}</span>
            </div>
            <div dir="ltr" className="relative mt-2 h-6" role="img" aria-label={`${kindLabel(group.kind)}. ${t("Half were between {from} and {to}.", { from: dirhams(group.p25), to: dirhams(group.p75) })} ${lowerShare(group)}`}>
              <span className="absolute inset-y-2 rounded-full bg-night-600" style={{ insetInlineStart: `${place(group.from)}%`, width: `${place(group.to) - place(group.from)}%` }} />
              <span className="absolute inset-y-1 rounded bg-gulf-400" style={{ insetInlineStart: `${place(group.p25)}%`, width: `${Math.max(0.5, place(group.p75) - place(group.p25))}%` }} />
              <span className="absolute inset-y-1 w-0.5 -translate-x-1/2 bg-night-900" style={{ insetInlineStart: `${place(group.median)}%` }} />
              <span className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-ink-100 ring-2 ring-night-900" style={{ insetInlineStart: `${place(check.rent)}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div dir="ltr" className="mt-2 flex justify-between text-xs text-ink-400 tabular-nums"><bdi>{dirhams(low)}</bdi><bdi>{dirhams(high)}</bdi></div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-400">
        <li className="flex items-center gap-1.5"><span className="h-3 w-1 rounded-full bg-ink-100" aria-hidden />{beyond ? t("This rent, beyond this scale") : t("This rent")}</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-gulf-400" aria-hidden />{t("Middle half of contracts, with the median marked")}</li>
        <li>{t("The lowest and highest 2.5% are beyond the scale.")}</li>
      </ul>
    </figure>
  );
}

/** Where a rent sits among one-year contracts for similar homes. */
export function RentCheckCard({ result }: { result: AskResult }) {
  const check = result.rentCheck;
  if (!check) return null;
  const { main, other, rent } = check;
  const figures = [
    { label: check.monthly ? t("This rent, a year") : t("This rent"), value: dirhams(rent) },
    { label: main.kind === "new" ? t("Median of new contracts") : t("Median of renewed contracts"), value: dirhams(main.median) },
    { label: t("Middle half"), value: range(main.p25, main.p75) },
    ...(other ? [{ label: other.kind === "new" ? t("Median of new contracts") : t("Median of renewed contracts"), value: dirhams(other.median) }] : []),
  ];
  return (
    <section className="card px-5 py-6 sm:px-7" aria-labelledby="rent-check-heading">
      <h2 id="rent-check-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-100">
        <Gauge className="size-4 text-ink-500" aria-hidden />
        {t("This rent against past contracts")}
      </h2>
      <div className="mt-5 grid items-center gap-8 md:grid-cols-2">
        <div className="mx-auto w-full max-w-72 text-center">
          <PriceDial percent={main.lowerPct} label={`${verdict(rent, main)}. ${lowerShare(main)}`} colors={DIAL_COLORS} />
          <div dir="ltr" className="mt-1 flex justify-between text-xs text-ink-400" aria-hidden><span>{t("Lower")}</span><span>{t("Higher")}</span></div>
          <p className="mt-2 font-display text-2xl font-bold text-ink-100">{verdict(rent, main)}</p>
          <p className="mt-1 text-sm text-ink-300">{lowerShare(main)}</p>
        </div>
        <dl className="space-y-3">
          {figures.map((figure) => (
            <div key={figure.label} className="flex items-baseline justify-between gap-4 border-b border-line/[0.07] pb-3 last:border-0">
              <dt className="text-sm text-ink-400">{figure.label}</dt>
              <dd className="text-end font-semibold whitespace-nowrap text-ink-100 tabular-nums">{figure.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <Scale check={check} groups={other ? [main, other] : [main]} />
      <p className="mt-5 text-xs leading-relaxed text-ink-500">
        {t("This compares {count} one-year contracts. The records don't show the floor, view, furniture or condition.", { count: num(main.count + (other?.count ?? 0)) })}{" "}
        {t("It isn't Dubai's official rental index, which decides how much a rent may go up on renewal.")}
      </p>
    </section>
  );
}
