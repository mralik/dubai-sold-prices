import { Building2, House, MapPin, SearchCheck } from "lucide-react";
import type { PageMeta } from "../api";
import { areaPath, askPath, buildingPath, findPath } from "../areaRoute";
import { getLanguage, t } from "../language";
import { AreaShell, ToolLink } from "./AreaView";

/** Shown for an address the site doesn't have. */
export function NotFoundView({ meta }: { meta: PageMeta | null }) {
  const language = getLanguage();
  return (
    <AreaShell path={(to) => askPath(null, to)} meta={meta}>
      <div className="py-6 sm:py-10">
        <p className="text-sm font-semibold text-gulf-300 tabular-nums">404</p>
        <h1 className="mt-2 text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("We can't find that page")}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("The link may be old or mistyped, or the place may have too few sales for its own page. You can still ask about it on the home page.")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ToolLink icon={House} href={askPath(null, language)}>{t("Go to the home page")}</ToolLink>
        <ToolLink icon={SearchCheck} href={findPath(language)}>{t("Find by budget")}</ToolLink>
        <ToolLink icon={MapPin} href={areaPath(null, language)}>{t("Prices by area")}</ToolLink>
        <ToolLink icon={Building2} href={buildingPath(null, language)}>{t("Prices by building")}</ToolLink>
      </div>
    </AreaShell>
  );
}
