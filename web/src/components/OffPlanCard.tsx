import { History } from "lucide-react";
import type { OffPlanHistory, OffPlanYear } from "../../../server/offPlanHistory";
import { keepAmounts, num, signedPercent } from "../format";
import { t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { useTheme } from "../theme";

/** Years that moved this closely, in points, are put down to the market. */
const CLOSE = 5;

/** What the years add up to. Each line is worked out from them, so it changes when they do. */
export function offPlanLines({ years, wait }: OffPlanHistory): string[] {
  const down = years.filter((year) => year.change < 0).length;
  const lines = [down ? t("In {down} of {total} handover years, the usual price was lower after handover than off-plan.", { down, total: years.length })
    : t("In none of these {total} handover years was the usual price lower after handover than off-plan.", { total: years.length })];
  const apart = years.map((year) => Math.abs(year.change - year.ready));
  let count = 0;
  while (count < years.length && apart[years.length - 1 - count]! <= CLOSE) count++;
  if (count >= 3) lines.push(t("In the last {count} handover years, off-plan and ready homes moved within {gap} points of each other. Most of the change came from the market, not from buying early.", { count, gap: Math.max(2, ...apart.slice(-count)) }));
  lines.push(t("From the first sale to handover took about {years} years in the middle case.", { years: wait.toFixed(1) }));
  return lines;
}

function Bar({ value, color, low, high }: { value: number; color: string; low: number; high: number }) {
  const at = (item: number) => ((item - low) / (high - low)) * 100;
  const [left, right] = [at(Math.min(0, value)), at(Math.max(0, value))];
  return (
    <span className="relative block h-4">
      <span className={`absolute top-0.5 h-3 ${value < 0 ? "rounded-s" : "rounded-e"}`} style={{ left: `${left}%`, width: `${Math.max(right - left, 0.5)}%`, background: color }} aria-hidden />
      <span className="absolute top-0 px-1.5 text-xs leading-4 whitespace-nowrap text-ink-200 tabular-nums" style={value < 0 ? { right: `${100 - left}%` } : { left: `${right}%` }}><bdi>{signedPercent(value, 0)}</bdi></span>
    </span>
  );
}

export function OffPlanCard({ history, dataTo }: { history: OffPlanHistory; dataTo: string | null }) {
  const { theme } = useTheme();
  const [offPlan, ready] = LINE_COLORS[theme];
  const values = history.years.flatMap((year) => [year.change, year.ready]);
  const low = Math.min(...values, 0), high = Math.max(...values, 1);
  const zero = (-low / (high - low)) * 100;
  const yearName = ({ year }: OffPlanYear) => (dataTo && dataTo < `${year}-12` ? t("{year} so far", { year }) : String(year));
  const head = "pb-2 text-start text-xs font-medium text-ink-400";
  return (
    <section id="off-plan-history" className="card scroll-mt-20 px-5 py-5 sm:px-7" aria-labelledby="off-plan-heading">
      <h2 id="off-plan-heading" className="flex items-center gap-2 text-base font-semibold text-ink-100"><History className="size-4 text-gulf-300" aria-hidden />{t("Off-plan or ready: what happened before")}</h2>
      <ul className="mt-3 max-w-3xl space-y-1.5 text-sm leading-relaxed text-ink-300">{offPlanLines(history).map((line) => <li key={line}>{keepAmounts(line)}</li>)}</ul>
      <p className="mt-5 max-w-3xl text-xs leading-relaxed text-ink-400">{t("Price per sq ft of the same apartments, from their first year on sale to their first year after handover. Beside it, how ready homes moved over the same time.")}</p>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-300" aria-hidden>
        {([[offPlan, t("Bought off-plan")], [ready, t("Ready homes, same time")]] as const).map(([color, label]) => <li key={label} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: color }} />{label}</li>)}
      </ul>
      <table className="mt-4 w-full table-fixed border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={`${head} w-16 sm:w-28`}>{t("Handed over")}</th>
            <th scope="col" className={head}><span className="sr-only">{t("Bought off-plan")} · {t("Ready homes, same time")}</span></th>
            <th scope="col" className={`${head} w-20 ps-3 sm:w-44`}>{t("Cases lower after handover")}</th>
          </tr>
        </thead>
        <tbody>
          {history.years.map((year) => (
            <tr key={year.year} className="border-t border-line/[0.06]">
              <th scope="row" className="py-2 text-start text-xs font-semibold text-ink-100 tabular-nums sm:text-sm">{yearName(year)}</th>
              {/* Losses to the left and gains to the right, in both languages. */}
              <td dir="ltr">
                {/* The margins hold the figures beside the longest bars. */}
                <div className="relative mx-11 py-2">
                <span className="absolute inset-y-0 w-px bg-line/20" style={{ left: `${zero}%` }} aria-hidden />
                <span className="sr-only">{t("Bought off-plan")}: </span><Bar value={year.change} color={offPlan} low={low} high={high} />
                <span className="sr-only">{t("Ready homes, same time")}: </span><Bar value={year.ready} color={ready} low={low} high={high} />
                </div>
              </td>
              <td className="py-2 ps-3 text-xs text-ink-300 tabular-nums">{year.lower}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 max-w-3xl text-xs leading-relaxed text-ink-400">{t("Based on {projects} finished projects. Unfinished and cancelled projects aren't in it, so the risk of delay doesn't show. The records don't give handover dates, so handover is taken to be a project's fifth ready sale. Fees, payment plans and rent are left out. Past prices don't tell you what happens next.", { projects: num(history.projects) })}</p>
    </section>
  );
}
