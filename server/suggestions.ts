// Every area, building and tower the search can answer about, for the list shown
// while someone types. Made in advance as one file (see data/cfPages.tsx).

import { arabicQuestion, getAreaPages } from "./areaPages";
import { AREAS } from "./areas";
import { arabicPlace, knownNames } from "./arabic/names";
import { areaDisplay, askableBuilding, buildingPageIndex, loadSales } from "./buildingDirectory";
import { buildingName, normalizeName } from "./buildings";
import { COMMUNITIES } from "./communities";
import { demoPlan } from "./demoPlanner";
import { packSuggestions, type PackedSuggestions, type Suggestion } from "./suggestionRows";

/** True when the name is read as this place and nothing else. */
function readsAsArea(text: string, kind: "area" | "community", place: string): boolean {
  const { status, areas, communities, buildings } = demoPlan(text);
  const [own, other] = kind === "area" ? [areas, communities] : [communities, areas];
  return status === "ok" && !buildings?.length && other.length === 0 && own.length === 1 && own[0] === place;
}

export async function findSuggestions(): Promise<Suggestion[]> {
  const pages = await getAreaPages();
  const areas = pages.flatMap((page): Suggestion[] => {
    const ask = [page.name, page.fullName, page.place].find((text) => text && readsAsArea(text, page.kind, page.place));
    if (!ask) return [];
    const others = [page.fullName, page.place, ...((page.kind === "area" ? AREAS : COMMUNITIES).find((item) => item.name === page.place)?.aliases ?? [])]
      .filter((name): name is string => Boolean(name) && name !== page.name);
    return [{ name: page.name, arabicName: page.arabicName, ask, arabicAsk: arabicQuestion(ask), kind: "area", sales: page.sales, ...(others.length ? { others: [...new Set(others)] } : {}) }];
  });
  // A community has an area page with the same sales.
  const listed = new Set(COMMUNITIES.flatMap((item) => [item.name, ...item.aliases]).map(normalizeName));
  const areaNames = new Map(pages.filter((page) => page.kind === "area").map((page) => [page.place, [page.name, page.arabicName] as [string, string]]));
  const projects = await buildingPageIndex();
  const buildings = [...await loadSales()].flatMap(([key, sales]): Suggestion[] => {
    const official = key.slice(key.indexOf("|") + 1);
    const [name, areaName] = [buildingName(key), areaDisplay(official)];
    if (sales.length === 0 || listed.has(normalizeName(name))) return [];
    const ask = askableBuilding(key, name, areaName);
    if (!ask) return [];
    const project = projects[key]?.[1];
    const known = knownNames(name, official);
    return [{
      name, arabicName: arabicPlace(name), ask, arabicAsk: arabicQuestion(ask), kind: "building", sales: sales.length,
      within: areaNames.get(official) ?? [areaName, arabicPlace(areaName)],
      ...(project && project !== name ? { part: [project, arabicPlace(project)] as [string, string] } : {}),
      ...(known ? { known } : {}),
    }];
  });
  return [...areas, ...buildings];
}

let found: Promise<PackedSuggestions> | null = null;
/** Worked out once, then kept. Not for the Cloudflare Worker: it reads every sale. */
export const suggestions = (): Promise<PackedSuggestions> => (found ??= findSuggestions().then(packSuggestions).catch((err: unknown) => {
  found = null;
  throw err;
}));
