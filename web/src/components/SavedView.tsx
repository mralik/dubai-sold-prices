import { ArrowLeftRight, Bookmark, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { SavedPlaces, SavedRow } from "../../../server/savedPlaces";
import type { PageMeta } from "../api";
import { areaPath, buildingPath, compareBuildingsPath, comparePath, savedPath } from "../areaRoute";
import { aed, monthLong, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { loadSavedPlaces, setSaved, useSaved, type SavedKind } from "../saved";
import { AreaShell, Crumbs } from "./AreaView";
import { MAX_PLACES } from "./CompareView";
import { ErrorState } from "./States";

const BUTTON = "focus-ring inline-flex items-center gap-2 rounded-xl border border-gulf-400/40 bg-gulf-400/10 px-4 py-2 text-sm font-semibold text-gulf-300 hover:bg-gulf-400/20";

function SavedList({ kind, rows, missing, onRemove }: { kind: SavedKind; rows: SavedRow[]; /** Saved, but without a page now. */ missing: string[]; onRemove: (row: SavedRow) => void }) {
  const language = getLanguage();
  const areas = kind === "areas";
  // With more than can be compared at once, the visitor chooses. The last ones saved are chosen first.
  const [choice, setChoice] = useState<string[] | null>(null);
  const choosing = rows.length > MAX_PLACES;
  const chosen = choosing && choice ? rows.filter(({ slug }) => choice.includes(slug)) : rows.slice(0, MAX_PLACES);
  const chosenSlugs = chosen.map(({ slug }) => slug);
  const compare = (areas ? comparePath : compareBuildingsPath)(language, chosenSlugs);
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby={`saved-${kind}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`saved-${kind}`} className="section-title">{areas ? t("Areas") : t("Buildings")}</h2>
        {chosen.length > 1 && <a href={compare} className={BUTTON}><ArrowLeftRight className="size-4" aria-hidden />{areas ? t("Compare saved areas") : t("Compare saved buildings")}</a>}
      </div>
      {rows.length > 0 && chosen.length < 2 && <p className="mt-2 text-sm text-ink-400">{choosing ? t("Choose at least two to compare.") : areas ? t("Save another area to compare them.") : t("Save another building to compare them.")}</p>}
      {choosing && chosen.length > 1 && <p className="mt-2 text-sm text-ink-400">{t("Choose up to four to compare.")}</p>}
      <ul className="mt-3 divide-y divide-line/[0.06] border-t border-line/[0.06]">
        {rows.map((row) => {
          const on = chosenSlugs.includes(row.slug);
          return (
            <li key={row.slug} className="flex items-center gap-3 py-3">
              {choosing && (
                <label className="-m-2.5 grid size-11 shrink-0 cursor-pointer place-items-center">
                  <input type="checkbox" checked={on} disabled={!on && chosen.length >= MAX_PLACES} aria-label={t("Compare {place}", { place: row.name })} className="focus-ring size-5 accent-gulf-400"
                    onChange={() => setChoice(on ? chosenSlugs.filter((slug) => slug !== row.slug) : [...chosenSlugs, row.slug])} />
                </label>
              )}
              <a href={(areas ? areaPath : buildingPath)(row.slug, language)} className="focus-ring grid min-w-0 flex-1 gap-x-4 gap-y-1 rounded-lg hover:bg-line/[0.03] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_6rem] sm:items-center">
                <span className="min-w-0">
                  <span className="block font-medium text-ink-100"><bdi>{row.name}</bdi>{row.fullName && <span className="font-normal text-ink-400"> · {row.fullName}</span>}</span>
                  <span className="block text-xs text-ink-500">{!areas && row.subtitle && `${row.subtitle} · `}{salesCount(row.sales)}</span>
                </span>
                <span className="min-w-0"><span className="font-semibold whitespace-nowrap text-ink-100 tabular-nums">{aed(row.median)}</span><span className="block text-xs text-ink-500 first-letter:uppercase">{row.home}</span></span>
                <span className="text-sm text-ink-300 tabular-nums">{row.yield !== null && <>{t("Yield")} {row.yield.toFixed(1)}%</>}</span>
              </a>
              <button type="button" onClick={() => onRemove(row)} aria-label={t("Remove {place}", { place: row.name })} className="focus-ring tap grid size-9 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-line/[0.06] hover:text-ink-100"><X className="size-4" aria-hidden /></button>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && (
        <p className="mt-3 border-t border-line/[0.06] pt-3 text-sm text-ink-400">
          {t("Some places you saved have no page now, usually because they had too few recent sales.")}{" "}
          <button type="button" onClick={() => missing.forEach((slug) => setSaved(kind, slug, false))} className="focus-ring tap rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("Take them off the list")}</button>
        </p>
      )}
    </section>
  );
}

/** The areas and buildings saved in this browser, with their figures now. */
export function SavedView({ meta, initial = null }: { meta: PageMeta | null; /** For tests. */ initial?: SavedPlaces | null }) {
  const language = getLanguage();
  const saved = useSaved();
  const [places, setPlaces] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [removed, setRemoved] = useState<{ kind: SavedKind; row: SavedRow } | null>(null);
  const count = saved.areas.length + saved.buildings.length;
  const wanted = count > 0 && !places && !failed;
  useEffect(() => {
    if (wanted) loadSavedPlaces(language).then(setPlaces, () => setFailed(true));
  }, [wanted, language]);

  const kinds = (["areas", "buildings"] as const).filter((kind) => saved[kind].length > 0).map((kind) => {
    const found = saved[kind].map((slug) => places?.[kind].find((row) => row.slug === slug));
    return { kind, rows: found.flatMap((row) => row ?? []), missing: saved[kind].filter((_, i) => !found[i]) };
  });
  return (
    <AreaShell path={savedPath} meta={meta}>
      <Crumbs section="saved" />
      <div>
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Your saved places")}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("The areas and buildings you saved, with their latest figures.")}{meta && ` ${t("Sales from {from} to {to}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) })}`}</p>
      </div>
      <p role="status" className={removed ? "text-sm text-ink-300" : "sr-only"}>
        {removed && <>{t("Removed {place}.", { place: removed.row.name })} <button type="button" onClick={() => { setSaved(removed.kind, removed.row.slug, true); setRemoved(null); }} className="focus-ring tap rounded font-semibold text-gulf-300 hover:text-gulf-400">{t("Undo")}</button></>}
      </p>
      {/* The ready-made page can't know what this browser has saved. */}
      {typeof window === "undefined" && !initial ? <div className="card h-48 animate-pulse bg-line/[0.03]" />
        : count === 0 ? (
          <section className="card px-5 py-8 text-center sm:px-7">
            <Bookmark className="mx-auto size-6 text-ink-500" aria-hidden />
            <h2 className="mt-3 font-semibold text-ink-100">{t("Nothing saved yet")}</h2>
            <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink-400">{t("Open an area or a building and select Save. Then you can come back to it here, or compare up to four.")}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2"><a href={areaPath(null, language)} className={BUTTON}>{t("Prices by area")}</a><a href={buildingPath(null, language)} className={BUTTON}>{t("Prices by building")}</a></div>
          </section>
        )
        : failed ? <ErrorState message={t("The figures didn't load.")} onRetry={() => setFailed(false)} />
        : !places ? <div className="card h-48 animate-pulse bg-line/[0.03]" />
        : kinds.map((item) => <SavedList key={item.kind} {...item} onRemove={(row) => { if (setSaved(item.kind, row.slug, false)) setRemoved({ kind: item.kind, row }); }} />)}
      <div className="space-y-1 text-xs leading-relaxed text-ink-500">
        {count > 0 && <p>{t("Prices are the median of the home sold most in each place, ready and off-plan sales together. Yields are gross, before charges and tax.")}</p>}
        <p>{t("Your list is kept in this browser only, so it won't show on your other devices. Clearing this site's data removes it, and some browsers clear it if you don't visit for a while.")}</p>
      </div>
    </AreaShell>
  );
}
