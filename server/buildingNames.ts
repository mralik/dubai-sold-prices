// Every building with a sale in the last 12 months but no page of its own, so
// the box on /buildings can find it. Made in advance as one small file, which
// the browser reads only when someone searches (see data/cfPages.tsx).

import { areaDisplay, askableBuilding, buildingPageIndex, getBuildings, loadSales } from "./buildingDirectory";
import { arabicQuestion, getAreaPages, homesFrom } from "./areaPages";
import { arabicHomes } from "./arabic/homes";
import { hasArabic } from "./arabic/letters";
import { arabicPlace, knownNames } from "./arabic/names";
import { buildingName, normalizeName } from "./buildings";
import { packNames, type BuildingNames, type PackedNames } from "./buildingNameRows";
import { COMMUNITIES } from "./communities";
import { salesListings } from "./salesRecords";
import { slugFor } from "./slug";

export async function findNames(): Promise<BuildingNames> {
  const own = new Set((await getBuildings()).map((place) => place.key));
  const index = await buildingPageIndex();
  const pagesInArea = new Map<string, { slug: string; name: string; ids: Set<string> }[]>();
  for (const place of await getBuildings()) pagesInArea.set(place.area, [...(pagesInArea.get(place.area) ?? []), { slug: place.slug, name: place.name, ids: new Set(place.sales.map((sale) => sale.transaction_id)) }]);
  // An area page's own name for its area, such as "JVC".
  const areaNames = new Map((await getAreaPages()).filter((page) => page.kind === "area").map((page) => [page.place, [page.name, page.arabicName] as const]));
  const bySales = new Map<string, [string, string]>();
  const idKey = (ids: string[]) => [...ids].sort().join();
  for (const { area, slug, ids } of await salesListings()) {
    const key = `${slug}:${idKey(ids)}`;
    if (!bySales.has(key)) bySales.set(key, [area, slug]);
  }

  // A well-known community, such as Sobha Central, has an area page with the same sales.
  const communityPages = new Map((await getAreaPages()).filter((page) => page.kind === "community").flatMap(({ slug, name, arabicName, place }) => {
    const known = COMMUNITIES.find((community) => community.name === place);
    return [place, ...(known?.aliases ?? [])].map((text) => [normalizeName(text), { slug, name, arabicName, area: true as const }] as const);
  }));

  const areas = new Map<string, number>();
  const result: BuildingNames = { areas: [], buildings: [] };
  for (const [key, sales] of await loadSales()) {
    if (own.has(key) || sales.length === 0) continue;
    const official = key.slice(key.indexOf("|") + 1);
    const name = buildingName(key);
    const areaName = areaDisplay(official);
    let area = areas.get(official);
    if (area === undefined) {
      const known = areaNames.get(official);
      area = result.areas.push([known?.[0] ?? areaName, known?.[1] ?? arabicPlace(areaName)]) - 1;
      areas.set(official, area);
    }
    const listed = index[key];
    const whole = listed ? { slug: listed[0], name: listed[1] } : pagesInArea.get(official)?.find(({ ids }) => sales.every((sale) => ids.has(sale.transaction_id)));
    const at = bySales.get(`${slugFor(name)}:${idKey(sales.map((sale) => sale.transaction_id))}`);
    const question = at ? null : askableBuilding(key, name, areaName);
    const arabic = question && arabicQuestion(question);
    // Without a page, a list or a question there's nothing to open.
    if (!whole && !at && !question) continue;
    const community = communityPages.get(normalizeName(name));
    const known = knownNames(name, official);
    const [main] = homesFrom(sales, () => null, null).sort((a, b) => b.all.count - a.all.count);
    result.buildings.push({
      name, arabicName: arabicPlace(name), area, sales: sales.length,
      ...(at ? { at } : question ? { ask: [question, arabic && hasArabic(arabic) ? arabic : null] as [string, string | null] } : {}),
      ...(community ? { part: community } : whole ? { part: { slug: whole.slug, name: whole.name, arabicName: arabicPlace(whole.name) } } : {}),
      ...(known ? { known } : {}),
      ...(main && (main.ready.median ?? main.offPlan.median) ? { main: { home: main.home, arabicHome: arabicHomes(main.home, false) ?? main.home, ready: main.ready.median, offPlan: main.offPlan.median } } : {}),
    });
  }
  result.buildings.sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name) || a.area - b.area);
  return result;
}

let found: Promise<PackedNames> | null = null;
/** Worked out once, then kept. Not for the Cloudflare Worker: it reads every sale. */
export const buildingNames = (): Promise<PackedNames> => (found ??= findNames().then(packNames).catch((err: unknown) => {
  found = null;
  throw err;
}));
