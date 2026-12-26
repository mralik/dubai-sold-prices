// The areas of the data in use, sample or DLD, with the nicknames people actually type.
//
// The price levels in SAMPLE_AREAS are rough, made-up values used only to generate
// realistic-looking sample data. They are NOT real Dubai Land Department figures.

export type PropertyType = "apartment" | "villa" | "townhouse";

export interface AreaDefinition {
  name: string;
  aliases: string[];
}

export interface AreaConfig extends AreaDefinition {
  name: string;
  aliases: string[];
  /** Relative number of sales per month. */
  volume: number;
  /** Sample price per sq ft (AED) by property type, at the start of 2024. */
  pricePerSqft: Partial<Record<PropertyType, number>>;
  /** Share of sales that are off-plan, from 0 to 1. */
  offPlanShare: number;
}

export const SAMPLE_AREAS: AreaConfig[] = [
  { name: "Downtown Dubai", aliases: ["downtown", "burj khalifa area"], volume: 6, pricePerSqft: { apartment: 2700 }, offPlanShare: 0.35 },
  { name: "Business Bay", aliases: ["business bay", "bb"], volume: 8, pricePerSqft: { apartment: 2000 }, offPlanShare: 0.55 },
  { name: "Dubai Marina", aliases: ["marina"], volume: 8, pricePerSqft: { apartment: 2050 }, offPlanShare: 0.25 },
  { name: "Jumeirah Village Circle", aliases: ["jvc"], volume: 14, pricePerSqft: { apartment: 1150, townhouse: 1050 }, offPlanShare: 0.6 },
  { name: "Jumeirah Lake Towers", aliases: ["jlt"], volume: 6, pricePerSqft: { apartment: 1450 }, offPlanShare: 0.2 },
  { name: "Palm Jumeirah", aliases: ["palm", "the palm"], volume: 4, pricePerSqft: { apartment: 3600, villa: 5200 }, offPlanShare: 0.4 },
  { name: "Dubai Hills Estate", aliases: ["dubai hills"], volume: 7, pricePerSqft: { apartment: 2100, villa: 2600, townhouse: 1900 }, offPlanShare: 0.45 },
  { name: "Dubai Creek Harbour", aliases: ["creek harbour", "creek harbor", "dubai creek"], volume: 5, pricePerSqft: { apartment: 2150 }, offPlanShare: 0.65 },
  { name: "Arabian Ranches", aliases: ["ranches"], volume: 3, pricePerSqft: { villa: 1550, townhouse: 1450 }, offPlanShare: 0.3 },
  { name: "DAMAC Hills 2", aliases: ["damac hills 2", "dh2", "akoya"], volume: 5, pricePerSqft: { villa: 950, townhouse: 900 }, offPlanShare: 0.5 },
  { name: "International City", aliases: ["intl city", "international city"], volume: 5, pricePerSqft: { apartment: 780 }, offPlanShare: 0.15 },
  { name: "Al Barsha", aliases: ["barsha"], volume: 3, pricePerSqft: { apartment: 1300 }, offPlanShare: 0.2 },
  { name: "Mohammed Bin Rashid City", aliases: ["mbr city", "mbr", "meydan"], volume: 5, pricePerSqft: { apartment: 2000, villa: 2400 }, offPlanShare: 0.6 },
  { name: "Dubai South", aliases: ["dubai south", "expo city area"], volume: 5, pricePerSqft: { apartment: 1050, townhouse: 1100 }, offPlanShare: 0.65 },
];

import aliasFile from "./areaAliases.json";
import { DATA_INFO, DATA_MODE, DLD_METADATA } from "./dataMode";

const dldAliases = aliasFile as Record<string, string[]>;
export const AREAS: AreaDefinition[] = DATA_MODE === "dld" && DLD_METADATA
  ? DLD_METADATA.areas.map((name) => ({ name, aliases: dldAliases[name] ?? [] }))
  : SAMPLE_AREAS;

const ORDINALS: Record<string, string> = { first: "1", second: "2", third: "3", fourth: "4", fifth: "5" };
/** "Al Nahda Second" is also called "Al Nahda 2" and "Nahda 2". */
function plainNames(name: string): string[] {
  const lower = name.toLowerCase();
  const numbered = lower.replace(/\b(first|second|third|fourth|fifth)$/, (word) => ORDINALS[word]!);
  const short = [lower, numbered].map((text) => text.replace(/^al /, "")).filter((text) => text.length >= 6);
  return [...new Set([numbered, ...short])].filter((text) => text !== lower);
}

const salesNames = new Set(AREAS.flatMap((area) => [area.name.toLowerCase(), ...area.aliases]));
/** Areas with rent contracts but no home sales in the data, such as Al Karama. They only answer rent questions. */
export const RENT_ONLY_AREAS: AreaDefinition[] = (DATA_INFO.rents?.rentOnlyAreas ?? []).map((name) => ({ name, aliases: plainNames(name).filter((alias) => !salesNames.has(alias)) }));
const rentOnly = new Set(RENT_ONLY_AREAS.map((area) => area.name));
export const isRentOnlyArea = (name: string): boolean => rentOnly.has(name);
const ALL_AREAS = [...AREAS, ...RENT_ONLY_AREAS];

export const AREA_NAMES = ALL_AREAS.map((a) => a.name) as [string, ...string[]];

const byLowerName = new Map(ALL_AREAS.map((a) => [a.name.toLowerCase(), a.name]));

/** Returns the official area name for a name or nickname, or null if unknown. */
export function canonicalArea(input: string): string | null {
  const key = input.trim().toLowerCase();
  if (byLowerName.has(key)) return byLowerName.get(key)!;
  for (const area of ALL_AREAS) {
    if (area.aliases.includes(key)) return area.name;
  }
  return null;
}

/**
 * Everyday names for areas the land register files under another name. They're kept out of
 * areaAliases.json, because those also name the area pages and their addresses.
 */
export const EVERYDAY_NAMES: Record<string, string[]> = {
  "Hadaeq Sheikh Mohammed Bin Rashid": ["dubai hill"],
  "Nadd Hessa": ["dubai silicon oasis", "silicon oasis", "dso"],
  "Al Barshaa South Second": ["dubai science park", "science park"],
  "Palm Deira": ["dubai islands", "dubai island"],
  "Al Thanayah Fourth": ["emirates living"],
  "Al Thanyah Third": ["the greens"],
  "Al Thanyah First": ["barsha heights", "tecom"],
  "Al Kheeran": ["dubai festival city", "festival city"],
  "Jumeirah First": ["la mer", "port de la mer"],
  "Me'Aisem First": ["production city"],
  "Nad Al Shiba First": ["nad al sheba 1", "nad al sheba first"],
  "Al Safouh First": ["al sufouh 1", "al sufouh first"], "Al Safouh Second": ["al sufouh 2", "al sufouh second"],
  "Al Goze First": ["al quoz 1", "al quoz first"], "Al Goze Third": ["al quoz 3", "al quoz third"], "Al Goze Fourth": ["al quoz 4", "al quoz fourth"],
  "Um Suqaim First": ["umm suqeim 1", "umm suqeim first"], "Um Suqaim Second": ["umm suqeim 2", "umm suqeim second"], "Um Suqaim Third": ["umm suqeim 3", "umm suqeim third"],
};

/** Every name and nickname, longest first, for matching inside free text. */
export const AREA_PATTERNS: { pattern: string; name: string }[] = ALL_AREAS.flatMap((a) =>
  [a.name, ...a.aliases, ...(EVERYDAY_NAMES[a.name] ?? [])].map((p) => ({ pattern: p.toLowerCase(), name: a.name })),
).sort((x, y) => y.pattern.length - x.pattern.length);
