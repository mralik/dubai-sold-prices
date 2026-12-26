import { ArrowLeftRight, ChartNoAxesColumn, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { AreaLink } from "../../../server/areaPages";
import type { HomeStanding, Measure, Standing } from "../../../server/areaStanding";
import { areaPath, buildingPath, compareBuildingsPath, comparePath, mapPath } from "../areaRoute";
import { contractsCount, dirhams, salesCount, signedPercent } from "../format";
import { getLanguage, t } from "../language";

/** Below this many deals, the row says the figure could shift. A building has far fewer than an area. */
const FEW_DEALS = { area: 50, building: 20 };

type Kind = keyof typeof FEW_DEALS;

const labelOf = (measure: Measure) => (measure === "psf" ? t("Price per sq ft") : measure === "readyPsf" ? t("Ready price per sq ft") : measure === "offPlanPsf" ? t("Off-plan price per sq ft") : measure === "rent" ? t("New rent a year") : measure === "yield" ? t("Gross yield") : t("Price change in a year"));
const show = (measure: Measure, value: number) => (measure === "yield" ? `${value.toFixed(1)}%` : measure === "change" ? signedPercent(value) : dirhams(value));

/** "Higher than 53 of 78 other areas". Areas with the same value count as neither. */
export function standingText({ value, others }: Pick<Standing, "value" | "others">, kind: Kind = "area"): string {
  const total = others.length;
  const below = others.filter((other) => other < value).length;
  const above = others.filter((other) => other > value).length;
  if (kind === "building") {
    if (below === total) return t("The highest of {total} buildings", { total: total + 1 });
    if (above === total) return t("The lowest of {total} buildings", { total: total + 1 });
    return below >= above ? t("Higher than {count} of {total} other buildings", { count: below, total }) : t("Lower than {count} of {total} other buildings", { count: above, total });
  }
  if (below === total) return t("The highest of {total} areas", { total: total + 1 });
  if (above === total) return t("The lowest of {total} areas", { total: total + 1 });
  return below >= above ? t("Higher than {count} of {total} other areas", { count: below, total }) : t("Lower than {count} of {total} other areas", { count: above, total });
}

export const middleOf = (sorted: number[]): number => sorted[Math.floor((sorted.length - 1) / 2)]!;

function Row({ standing, name, kind }: { standing: Standing; name: string; kind: Kind }) {
  const { measure, value, others, count, deals } = standing;
  const low = Math.min(value, others[0]!);
  const high = Math.max(value, others.at(-1)!);
  const at = (item: number) => (high === low ? 50 : Math.round(((item - low) / (high - low)) * 1000) / 10);
  const middle = middleOf(others);
  const lines = (values: number[], top: number, bottom: number) => values.map((item) => `M${at(item)} ${top}V${bottom}`).join("");
  const end = (which: "lowest" | "highest") => {
    const other = standing[which];
    // This place itself can be the lowest or the highest.
    const own = which === "lowest" ? value < other.value : value > other.value;
    return <span className={which === "highest" ? "text-end" : ""}>{own ? <bdi>{name}</bdi> : <a href={(kind === "area" ? areaPath : buildingPath)(other.slug, getLanguage())} className="focus-ring rounded hover:text-gulf-300"><bdi>{other.name}</bdi></a>} <bdi className="whitespace-nowrap tabular-nums">{show(measure, own ? value : other.value)}</bdi></span>;
  };
  return (
    <li className="border-t border-line/[0.06] py-4">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-sm text-ink-300">{labelOf(measure)}</h3>
        <p className="text-lg font-bold whitespace-nowrap text-ink-100 tabular-nums"><bdi>{show(measure, value)}</bdi></p>
      </div>
      <p className="mt-0.5 text-sm font-medium text-ink-100">{standingText(standing, kind)}</p>
      <div className="relative mx-2 mt-3 h-6" aria-hidden>
        <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible rtl:-scale-x-100">
          <path d={lines(others, 7, 17)} className="stroke-ink-400" strokeOpacity={0.55} strokeWidth={1.5} vectorEffect="non-scaling-stroke" fill="none" />
          <path d={lines([middle], 0, 24)} className="stroke-ink-100" strokeWidth={2} vectorEffect="non-scaling-stroke" fill="none" />
        </svg>
        <span className="absolute top-1/2 size-4 -translate-y-1/2 rounded-full border-2 border-night-850 bg-gulf-300" style={{ insetInlineStart: `calc(${at(value)}% - 0.5rem)` }} />
      </div>
      <div className="mt-1.5 flex justify-between gap-6 text-xs text-ink-500">{end("lowest")}{end("highest")}</div>
      <p className="mt-1.5 text-xs text-ink-400">{kind === "area" ? t("Middle of the other areas: {value}", { value: show(measure, middle) }) : t("Middle of the other buildings: {value}", { value: show(measure, middle) })}{count < FEW_DEALS[kind] && ` · ${t("Based on only {deals}, so the figures could shift.", { deals: deals === "contracts" ? contractsCount(count) : salesCount(count) })}`}</p>
    </li>
  );
}

/** Where a place stands among others, one kind of home at a time. */
function Card({ kind, name, homes, about, line, links, note }: { kind: Kind; name: string; homes: HomeStanding[]; about: string; line?: { home: string; text: string } | null; links?: (home: string) => ReactNode; note: string }) {
  const [chosen, setChosen] = useState(0);
  const home = homes[chosen];
  if (!home) return null;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="standing-heading">
      <h2 id="standing-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-100"><ChartNoAxesColumn className="size-4 shrink-0 text-ink-500" aria-hidden /><span>{kind === "area" ? t("How {place} compares", { place: name }) : t("How this building compares")}</span></h2>
      <p className="mt-1 text-xs text-ink-500">{about}</p>
      {homes.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t("Home")}>
          {homes.map((item, index) => (
            <button key={item.id} type="button" aria-pressed={index === chosen} onClick={() => setChosen(index)}
              className={`focus-ring tap rounded-full border px-3.5 py-1.5 text-sm first-letter:uppercase ${index === chosen ? "border-gulf-400/40 bg-gulf-400/10 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40"}`}>
              {item.home}
            </button>
          ))}
        </div>
      )}
      {line?.home === home.id && <p className="mt-4 text-base text-ink-200">{line.text}</p>}
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-400" aria-hidden>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-gulf-300" /><bdi>{name}</bdi></span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-px bg-ink-400" />{kind === "area" ? t("Another area") : t("Another building")}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-4 w-0.5 bg-ink-100" />{t("The middle")}</span>
      </p>
      <ul className="mt-4 grid lg:grid-cols-2 lg:gap-x-10">
        {home.standings.map((standing) => <Row key={standing.measure} standing={standing} name={name} kind={kind} />)}
      </ul>
      {links?.(home.id)}
      <p className={links ? "mt-3 text-xs leading-relaxed text-ink-500" : "border-t border-line/[0.06] pt-4 text-xs leading-relaxed text-ink-500"}>{note}</p>
    </section>
  );
}

export function StandingCard({ slug, name, similar, homes }: { slug: string; name: string; similar: AreaLink[]; homes: HomeStanding[] }) {
  const language = getLanguage();
  const link = "focus-ring inline-flex items-center gap-1.5 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400";
  return (
    <Card kind="area" name={name} homes={homes}
      about={t("The same kind of home in other Dubai areas.")}
      links={(home) => (
        <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-line/[0.06] pt-4">
          {similar.length > 0 && <a href={comparePath(language, [slug, ...similar.slice(0, 2).map((place) => place.slug)], home)} className={link}><ArrowLeftRight className="size-4" aria-hidden />{t("Compare with other areas")}</a>}
          <a href={mapPath(language)} className={link}>{t("See them on a map")}<ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden /></a>
        </div>
      )}
      note={t("Higher isn't better or worse. An area is included with at least 20 sales or new contracts for this home, and a yield needs both. Areas that share sales with this one are left out. Prices per sq ft cover ready and off-plan homes, yields are before charges and tax, and a past price change isn't a forecast.")} />
  );
}

/** The same for a building, among the others in its area. `line` compares one kind of home with the area as a whole. */
export function BuildingStandingCard({ slug, name, area, closest, line, homes }: { slug: string; name: string; area: string; closest: Record<string, string[]>; line: { home: string; text: string } | null; homes: HomeStanding[] }) {
  return (
    <Card kind="building" name={name} homes={homes}
      about={t("The same kind of home in other buildings and projects in {area}.", { area })} line={line}
      links={(home) => closest[home] && (
        <div className="border-t border-line/[0.06] pt-4">
          <a href={compareBuildingsPath(getLanguage(), [slug, ...closest[home]], home)} className="focus-ring inline-flex items-center gap-1.5 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400"><ArrowLeftRight className="size-4" aria-hidden />{t("Compare with similar buildings")}</a>
        </div>
      )}
      note={t("Higher isn't better or worse. Age, view, floor and finish differ, so a gap doesn't mean a home is cheap or dear. Only buildings with their own page are included, with at least 10 sales or new contracts for this home. Yields are before charges and tax.")} />
  );
}
