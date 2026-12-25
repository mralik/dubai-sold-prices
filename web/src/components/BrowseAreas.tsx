import { Building2, ChevronRight, Map as MapIcon, Scale } from "lucide-react";
import type { AskResult, Meta } from "../api";
import { areaPath, buildingPath, mapPath, rentBuyPath } from "../areaRoute";
import { areasCount } from "../format";
import { isArabic, t, useLanguage } from "../language";

type AreaPages = NonNullable<Meta["areaPages"]>;
const nameOf = (area: AreaPages[number]) => (isArabic() ? area.arabicName : area.name);

/** Links to the areas with the most sales, for visitors who'd rather look around than ask. */
export function BrowseAreas({ areas }: { areas: AreaPages }) {
  const language = useLanguage();
  if (areas.length === 0) return null;
  return (
    <section aria-labelledby="browse-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="browse-heading" className="text-sm font-semibold text-ink-100">{t("Browse by area")}</h2>
        <a href={areaPath(null, language)} className="focus-ring inline-flex items-center gap-1 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{t("See all {areas}", { areas: areasCount(areas.length) })}<ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden /></a>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2">
        {areas.filter((area) => area.wellKnown).slice(0, 12).map((area) => (
          <li key={area.slug}><a href={areaPath(area.slug, language)} className="focus-ring inline-block rounded-full border border-line/10 bg-line/[0.03] px-3.5 py-1.5 text-sm text-ink-300 transition hover:border-gulf-400/40 hover:text-gulf-300">{nameOf(area)}</a></li>
        ))}
        <li><a href={mapPath(language)} className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-gulf-400/40 bg-gulf-400/10 px-3.5 py-1.5 text-sm font-semibold text-gulf-300 transition hover:bg-gulf-400/20"><MapIcon className="size-4" aria-hidden />{t("See them on a map")}</a></li>
        <li><a href={buildingPath(null, language)} className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-gulf-400/40 bg-gulf-400/10 px-3.5 py-1.5 text-sm font-semibold text-gulf-300 transition hover:bg-gulf-400/20"><Building2 className="size-4" aria-hidden />{t("Prices by building")}</a></li>
        <li><a href={rentBuyPath(language)} className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-gulf-400/40 bg-gulf-400/10 px-3.5 py-1.5 text-sm font-semibold text-gulf-300 transition hover:bg-gulf-400/20"><Scale className="size-4" aria-hidden />{t("Rent or buy?")}</a></li>
      </ul>
    </section>
  );
}

/** From an answer about one area or building to its page. */
export function AreaPageLink({ result, areas }: { result: AskResult; areas: AreaPages }) {
  const { plan } = result;
  const places = [...plan.areas.map((name) => `area:${name}`), ...plan.communities.map((name) => `community:${name}`)];
  const area = places.length === 1 && !plan.buildings?.length ? areas.find((item) => item.places.includes(places[0]!)) : undefined;
  const building = result.buildingPage;
  if (!area && !building) return null;
  const language = isArabic() ? "ar" : "en";
  return (
    <a href={building ? buildingPath(building.slug, language) : areaPath(area!.slug, language)} className="card focus-ring flex items-center justify-between gap-3 px-5 py-4 text-sm font-semibold text-gulf-300 hover:border-gulf-400/40 sm:px-7">
      <span>{building ? t("All prices and latest sales in {place}", { place: language === "ar" ? building.arabicName : building.name }) : t("All prices, rents and projects in {place}", { place: nameOf(area!) })}</span>
      <ChevronRight className="size-4 shrink-0 rtl:-scale-x-100" aria-hidden />
    </a>
  );
}
