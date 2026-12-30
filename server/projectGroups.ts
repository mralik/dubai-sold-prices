// Projects whose towers the Land Department lists without a project name.
//
// The rules, for every building in Dubai:
//  1. The official name comes first and is never changed.
//  2. A project the records name is used as it is. Nothing here overrides it.
//  3. Towers without a project are grouped only when they're in projectGroups.json:
//     numbered towers of one name ("Sadaf 1", "Sadaf 2"), or a project people know
//     by a name the records leave out ("Shoreline Apartments"), found in two sources.
//     The project's page says that the grouping is ours.
//  4. A name people use for a tower ("Shoreline 5") is added beside the official one
//     when the records or two sources agree. One source isn't enough.
//  5. A building with only a code gets its community's name: "S-11 International City".
//
// data/buildingGroups.ts looks for new ones at every update.

import groups from "./projectGroups.json";

export interface ProjectGroup {
  name: string;
  arabic: string;
  /** The official area. */
  area: string;
  /** Official building names, in lower case. */
  buildings: string[];
  /** Other names people use for the project. */
  aliases?: string[];
  /** Official building name, in lower case -> a name people use for it. */
  known?: Record<string, string>;
  /** The start of those names in Arabic: "Shoreline 5" -> "شورلاين 5". */
  arabicShort?: string;
}

export const PROJECT_GROUPS: ProjectGroup[] = groups as ProjectGroup[];

/** Looks like a group, but isn't one, or has a name that means something else. */
export const NOT_GROUPS: [series: string, area: string][] = [
  // The records name a project for some of its buildings, so a group of the rest would look like all of it.
  ["kappa acca", "Madinat Al Mataar"], ["citywalk residential", "Al Wasl"], ["al andalus", "Me'Aisem First"],
  // Shops with a few homes.
  ["plaza boutique", "Business Bay"],
  // Too general to be a project's name.
  ["residence", "Burj Khalifa"], ["residence ii", "Burj Khalifa"], ["three", "Al Barshaa South Second"], ["views", "Madinat Al Mataar"], ["views", "Al Thanyah Third"],
  ["north west apartment", "Dubai Investment Park First"], ["south west apartment", "Dubai Investment Park First"],
  ["garden apartment west", "Dubai Investment Park First"], ["garden apartment east", "Dubai Investment Park First"],
  // Marina Residences is a project on Palm Jumeirah.
  ["marina residence", "Marsa Dubai"],
];

/** Official area -> what people call the place its coded buildings are in. */
export const CODE_PLACES: Record<string, string> = {
  "Al Warsan First": "International City",
  "Nadd Hessa": "Dubai Silicon Oasis",
  "Al Barsha South Fourth": "JVC",
  "Al Barshaa South Third": "Arjan",
  "Al Hebiah First": "Motor City",
  "Dubai Investment Park First": "Dubai Investment Park",
};
/** Here a code such as "C70" is one villa, not a building with several homes, so it gets no name. */
export const SINGLE_HOMES = ["Wadi Al Safa 7"];

export const isProjectGroup = (name: string, area: string): boolean => PROJECT_GROUPS.some((group) => group.area === area && group.name === name);

const known = new Map(PROJECT_GROUPS.flatMap((group) => Object.entries(group.known ?? {}).map(([name, label]): [string, { label: string; group: ProjectGroup }] => [`${name}|${group.area}`, { label, group }])));
/** The name people use for a tower, beside its official one. */
export const knownAs = (name: string, area: string): { label: string; group: ProjectGroup } | null => known.get(`${name.trim().toLowerCase()}|${area}`) ?? null;
