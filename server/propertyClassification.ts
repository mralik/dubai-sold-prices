// What kind of property each record is about: homes, commercial property, land, hotels or something else.
//
// The Land Department gives each record a usage, a type and a sub-type. This is the only place that
// turns them into our own names. A combination that isn't listed is "unknown", never a home, and the
// data scripts report it. See docs/property-classification.md.

export const MARKET_CATEGORIES = ["residential", "commercial", "land", "hospitality", "other", "unknown"] as const;
export type MarketCategory = (typeof MARKET_CATEGORIES)[number];

export type PropertyKind =
  | "apartment" | "villa" | "townhouse" | "residential-building"
  | "office" | "shop" | "showroom" | "warehouse" | "workshop" | "commercial-villa" | "commercial-building" | "commercial-other"
  | "residential-land" | "commercial-land" | "mixed-use-land" | "industrial-land" | "hospitality-land" | "agricultural-land" | "other-land"
  | "hotel-apartment" | "hotel-room" | "hotel-building"
  | "other" | "unknown";

export interface Classification { category: MarketCategory; kind: PropertyKind }

/** The names in the records, as they are: property_usage_en, property_type_en and property_sub_type_en. */
export interface OfficialClass { usage: string; type: string; subType: string }

/** "أخرى" is how some records write "Other" in the English column. */
const OTHER = ["other", "أخرى"];

const LAND: Record<string, PropertyKind> = {
  residential: "residential-land", commercial: "commercial-land", industrial: "industrial-land", hospitality: "hospitality-land", agricultural: "agricultural-land",
  "multi-use": "mixed-use-land", "residential / commercial": "mixed-use-land", storage: "industrial-land", "": "other-land",
};
/** "unit" and an empty sub-type of a villa are read as the homes' own import does (data/importer.ts). */
const HOMES: Record<string, PropertyKind> = { flat: "apartment", unit: "apartment", "stacked townhouses": "apartment", villa: "villa", townhouse: "townhouse" };
/** Units people work or trade in, by sub-type. The records file warehouses under Storage, workshops under Industrial and clinics under Other. */
const COMMERCIAL: Record<string, Record<string, PropertyKind>> = {
  commercial: { office: "office", shop: "shop", "show rooms": "showroom", gymnasium: "commercial-other" },
  storage: { warehouse: "warehouse", store: "commercial-other" },
  industrial: { workshop: "workshop" },
  other: { clinic: "commercial-other", nursery: "commercial-other" },
};
const HOTELS: Record<string, PropertyKind> = { "hotel apartment": "hotel-apartment", "hotel rooms": "hotel-room", hotel: "hotel-building" };

const clean = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ").replace(/\s*\/\s*/g, " / ");
const as = (category: MarketCategory, kind: PropertyKind): Classification => ({ category, kind });

/** Each record has one class. Its usage decides the category, then its type and sub-type the kind. */
export function classify(official: OfficialClass): Classification {
  const usage = clean(official.usage), type = clean(official.type), subType = clean(official.subType);
  if (type === "land") {
    const kind = OTHER.includes(usage) ? "other-land" : LAND[usage];
    return kind ? as("land", kind) : as("unknown", "unknown");
  }
  if (usage === "residential") {
    if (type === "building") return as("residential", "residential-building");
    // Many villas have no sub-type.
    const kind = HOMES[subType] ?? (type === "villa" && subType === "" ? "villa" : undefined);
    return kind ? as("residential", kind) : as("unknown", "unknown");
  }
  const unit = type === "unit" ? COMMERCIAL[usage]?.[subType] : undefined;
  if (unit) return as("commercial", unit);
  if (usage === "commercial") return type === "building" ? as("commercial", "commercial-building") : type === "villa" ? as("commercial", "commercial-villa") : as("unknown", "unknown");
  if (usage === "hospitality") {
    if (type === "building") return as("hospitality", "hotel-building");
    const kind = HOTELS[subType];
    return kind ? as("hospitality", kind) : as("unknown", "unknown");
  }
  // Buildings and villas with another usage, a parking space, or part of a unit.
  const known = type === "building" || type === "villa" || (type === "unit" && ["parking", "sized partition", "building"].includes(subType));
  if (known && (OTHER.includes(usage) || ["industrial", "storage", "agricultural", "multi-use", "residential / commercial"].includes(usage))) return as("other", "other");
  return as("unknown", "unknown");
}
