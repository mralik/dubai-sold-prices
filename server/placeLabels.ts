import { AREAS, EVERYDAY_NAMES, isRentOnlyArea } from "./areas";
import { COMMUNITIES } from "./communities";
import type { QueryPlan } from "./plan";
import { buildingLabel, normalizeName, tidyName } from "./buildings";
import { communityProjects, communityValues } from "./communities";
import type { SaleRecord } from "./sampleData";
import { displayName } from "./displayName";
import { sideLabel } from "./limits";

export interface ResolvedPlace {
  kind: "area" | "community" | "building";
  name: string;
  label: string;
  index: number;
  values: string[];
  projects?: string[];
  /** Set when bedroom counts are compared. `label` then names both, such as "1-bed in JVC", and `place` only the place. */
  rooms?: string;
  place?: string;
}

const escapePattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const findText = (question: string, value: string) => {
  const match = new RegExp(`(^|[^a-z0-9])(${escapePattern(value)})(?=[^a-z0-9]|$)`, "i").exec(question);
  return match ? { text: match[2]!, index: match.index + match[1]!.length } : null;
};

function canonicalAlias(alias: string): string {
  if (/^[a-z0-9]{2,4}$/.test(alias)) return alias.toUpperCase();
  // Short codes with a number, such as "dip 2", read as "DIP 2".
  if (/^[a-z]{2,4} \d+$/.test(alias)) return alias.toUpperCase();
  return alias.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function areaLabel(question: string, officialName: string): { label: string; index: number } {
  if (isRentOnlyArea(officialName)) return { label: tidyName(officialName), index: Math.max(0, question.toLowerCase().indexOf(officialName.toLowerCase().replace(/^al /, "").split(" ")[0]!)) };
  const official = findText(question, officialName);
  if (official) return { label: officialName, index: official.index };
  const area = AREAS.find((candidate) => candidate.name === officialName);
  for (const alias of [...(area?.aliases ?? []), ...(EVERYDAY_NAMES[officialName] ?? [])]) {
    const matched = findText(question, alias);
    if (matched) {
      const friendly = officialName === "Marsa Dubai" ? displayName(officialName, area?.aliases ?? []) : canonicalAlias(alias);
      return { label: `${friendly} (${officialName})`, index: matched.index };
    }
  }
  return { label: officialName, index: Number.MAX_SAFE_INTEGER };
}

function communityLabel(question: string, name: string): { label: string; index: number } {
  const community = COMMUNITIES.find((candidate) => candidate.name === name);
  const candidates = [name, ...(community?.aliases ?? [])];
  for (const candidate of candidates) {
    const matched = findText(question, candidate);
    if (matched) return { label: name, index: matched.index };
  }
  return { label: name, index: Number.MAX_SAFE_INTEGER };
}

export function resolvedPlacesForQuestion(question: string, plan: QueryPlan): ResolvedPlace[] {
  const words = normalizeName(question);
  const places: ResolvedPlace[] = [
    // Buildings are already in question order. The first word places them among areas.
    ...(plan.buildings ?? []).map((key, i) => ({ kind: "building" as const, name: key, label: buildingLabel(key), index: Math.max(0, words.indexOf(key.split(/[ |]/)[0]!)) + i / 10, values: [key] })),
    ...plan.communities.map((community) => ({ kind: "community" as const, name: community, ...communityLabel(question, community), values: communityValues([community]), projects: communityProjects([community]) })),
    ...plan.areas.map((area) => ({ kind: "area" as const, name: area, ...areaLabel(question, area), values: [area] })),
  ].sort((a, b) => a.index - b.index);
  if (!plan.compareRooms) return places;
  // "1-bed in JVC" is enough, unless two buildings share the short name.
  const short = places.map((place) => place.label.replace(/ \([^()]+\)$/, ""));
  const names = new Set(short).size === short.length ? short : places.map((place) => place.label);
  return places.flatMap((place, i) => plan.compareRooms!.map((rooms) => ({ ...place, rooms, place: names[i]!, label: sideLabel(rooms, names[i]!) })));
}

export function placeLabelsForQuestion(question: string, plan: QueryPlan): string[] {
  return resolvedPlacesForQuestion(question, plan).map((place) => place.label);
}

export function saleMatchesPlace(sale: SaleRecord, place: ResolvedPlace): boolean {
  if (place.rooms && sale.rooms !== place.rooms) return false;
  if (place.kind === "building") return sale.building_keys?.includes(place.name) ?? false;
  if (place.kind === "area") return place.values.includes(sale.area_name_en);
  return place.values.includes(sale.master_project ?? "") || (place.projects ?? []).includes(sale.project_name);
}

