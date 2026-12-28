import { CircleCheck, Construction } from "lucide-react";
import type { OfficialFigures } from "../../../server/officialProjects";
import { PROJECT_SOURCE_URL } from "../dataSource";
import { dateShort, monthLong } from "../format";
import { t } from "../language";
import { LINE_COLORS } from "../lineColors";
import { useTheme } from "../theme";

const LINK = "font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 hover:text-gold-400";

/** One line under a finished project's name. */
export function FinishedLine({ project }: { project: OfficialFigures }) {
  if (project.state !== "finished") return null;
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-400"><CircleCheck className="mt-0.5 size-3.5 shrink-0 text-ink-500" aria-hidden />
      <span>{project.finished ? t("Finished in {month}", { month: monthLong(project.finished) }) : t("Finished")} · <a href={PROJECT_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Official project register")}</a></span></p>
  );
}

/** How far an unfinished project is, and its planned end. */
export function ConstructionCard({ project }: { project: OfficialFigures }) {
  const { theme } = useTheme();
  if (project.state !== "building") return null;
  const { progress, planned, past } = project;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="construction-heading">
      <h2 id="construction-heading" className="flex items-center gap-2 section-title"><Construction className="size-4 text-ink-500" aria-hidden />{t("Construction progress")}</h2>
      <div className="mt-3 grid gap-5 sm:grid-cols-2 sm:gap-10">
        {progress !== null && (
          <div>
            <p className="text-xs font-medium text-ink-400">{t("Complete")}</p>
            <p className="mt-1 key-figure">{progress < 1 ? t("Less than 1%") : `${progress}%`}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-line/10" aria-hidden><div className="h-full rounded-full" style={{ width: `${progress}%`, background: LINE_COLORS[theme][0] }} /></div>
          </div>
        )}
        <div>
          <p className="text-xs font-medium text-ink-400">{t("Planned completion")}</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink-100">{planned ? monthLong(planned) : t("No date given")}</p>
          {past && <p className="mt-2 text-sm leading-relaxed text-ink-300">{t("This date has passed and the project isn't finished yet.")}</p>}
        </div>
      </div>
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{t("Status, progress and planned end dates are official, from the Dubai Land Department's")} <a href={PROJECT_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("project register")}</a> {t("of {date}. Planned dates often change, so they don't promise a handover date.", { date: dateShort(project.asOf) })}</p>
    </section>
  );
}
