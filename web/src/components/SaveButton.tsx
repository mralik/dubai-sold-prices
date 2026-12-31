import { Bookmark, BookmarkCheck } from "lucide-react";
import { useState } from "react";
import { savedPath } from "../areaRoute";
import { getLanguage, t } from "../language";
import { setSaved, useSaved, type SavedKind } from "../saved";

/** The same, as an icon on a result of the finder. It saves the place for the home searched for, so it isn't pressed for a place saved for another one, or for the other of ready and off-plan.
 * A place saved from its own page is shown in the list with its main home, so it's pressed for that home too. Off-plan stays a choice of its own, as the comparison starts with ready prices. */
export function SaveIcon({ kind, slug, name, home, main, offPlan }: { kind: SavedKind; slug: string; name: string; home: string; main: string | null; offPlan: boolean }) {
  const saved = useSaved()[kind].some((item) => item.slug === slug && (item.home ?? main) === home && item.offPlan === offPlan);
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex shrink-0 flex-col items-end">
      <button type="button" aria-pressed={saved} aria-label={t("Save {place}", { place: name })} onClick={() => setFailed(!setSaved(kind, slug, !saved, home, offPlan))}
        className={`focus-ring grid size-11 place-items-center rounded-xl border ${saved ? "border-gulf-400/40 bg-gulf-400/10 text-gulf-300" : "border-line/10 text-ink-400 hover:border-gulf-400/40 hover:text-gulf-300"}`}>
        {saved ? <BookmarkCheck className="size-5" aria-hidden /> : <Bookmark className="size-5" aria-hidden />}
      </button>
      <span role="status" className="max-w-32 text-end text-xs text-ink-400">{failed && t("This browser doesn't allow saving.")}</span>
    </div>
  );
}

/** Shown once something is saved. */
export function SavedLink() {
  const { areas, buildings } = useSaved();
  return areas.length + buildings.length > 0 ? <a href={savedPath(getLanguage())} className="focus-ring tap rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{t("See your list")}</a> : null;
}

/** Saves this area or building in the visitor's browser, and then links to the list. */
export function SaveButton({ kind, slug }: { kind: SavedKind; slug: string }) {
  const saved = useSaved()[kind].some((item) => item.slug === slug);
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button type="button" aria-pressed={saved} onClick={() => setFailed(!setSaved(kind, slug, !saved))}
        className={`focus-ring inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold sm:min-h-0 ${saved ? "border-gulf-400/40 bg-gulf-400/10 text-gulf-300" : "border-line/10 bg-night-850 text-ink-100 hover:border-gulf-400/40"}`}>
        {saved ? <BookmarkCheck className="size-4" aria-hidden /> : <Bookmark className="size-4" aria-hidden />}
        {saved ? t("Saved") : t("Save")}
      </button>
      {saved && <a href={savedPath(getLanguage())} className="focus-ring tap rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{t("See your list")}</a>}
      <span role="status" className="text-xs text-ink-400">{failed && t("This browser doesn't allow saving.")}</span>
    </div>
  );
}
