import { Bookmark, BookmarkCheck } from "lucide-react";
import { useState } from "react";
import { savedPath } from "../areaRoute";
import { getLanguage, t } from "../language";
import { setSaved, useSaved, type SavedKind } from "../saved";

/** Saves this area or building in the visitor's browser, and then links to the list. */
export function SaveButton({ kind, slug }: { kind: SavedKind; slug: string }) {
  const saved = useSaved()[kind].includes(slug);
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
