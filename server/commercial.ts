// Office and shop sales: the shapes and the rules that the data scripts, the pages and the tests share.
// It loads nothing heavy, so the browser can use it too. The method is in docs/commercial-methodology.md.

export const COMMERCIAL_KINDS = ["office", "shop"] as const;
export type CommercialKind = (typeof COMMERCIAL_KINDS)[number];
/** The part of an address: /commercial/offices. */
export const KIND_SLUGS = { office: "offices", shop: "shops" } as const satisfies Record<CommercialKind, string>;
export type KindSlug = (typeof KIND_SLUGS)[CommercialKind];
export const kindOf = (slug: string): CommercialKind | null => COMMERCIAL_KINDS.find((kind) => KIND_SLUGS[kind] === slug) ?? null;

/** When a sale isn't counted. These were set from the office and shop records, not taken from the rules for homes. */
export const COMMERCIAL_RULES = {
  /** Smaller than this is almost always a part of a unit: a tower's offices start at several hundred sq ft. */
  minSqft: 100,
  /** Below this many dirhams per sq ft, the price isn't a market price in any year since 2015. */
  minPsf: 100,
  /** Less than this share of its building's median per sq ft, for the same kind and status... */
  lowShare: 0.3,
  /** ...when the building has at least this many sales. */
  lowSales: 10,
  /** At least this many sales in one building at one and the same price per sq ft... */
  blockSales: 10,
  /** ...below this share of the median of its other sales... */
  blockShare: 0.5,
  /** ...of which there are at least this many. */
  blockOthers: 5,
} as const;

/** When an area gets a page of its own. Medians need LOW_SAMPLE_THRESHOLD sales on top. */
export const COMMERCIAL_PAGE = { /** Counted sales in the period. */ sales: 20, /** Buildings or projects they're in. One building isn't an area. */ buildings: 3, /** An area with this share of its sales in one community gets that community's page, not a copy of it. */ sameShare: 0.8 } as const;

/** Where each size band starts, in sq ft. It ends where the next one starts. */
export const SIZE_BANDS: Record<CommercialKind, number[]> = { office: [0, 500, 1000, 2000, 5000], shop: [0, 500, 1000, 2000] };

export const LEFT_OUT_REASONS = ["part", "nominal", "low", "block"] as const;
export type LeftOutReason = (typeof LEFT_OUT_REASONS)[number];

export interface CommercialSale {
  transaction_id: string;
  instance_date: string;
  kind: CommercialKind;
  area_name_en: string;
  master_project: string;
  /** Empty when the records name none. */
  project_name: string;
  building_name: string;
  registration: "ready" | "off-plan";
  size_sqft: number;
  price_aed: number;
  price_per_sqft: number;
  /** Set when the sale is listed but not counted. */
  leftOut: LeftOutReason | null;
}

/** data/processed/commercial.json. Names are stored once, and each sale is a short list, so the file stays small. */
export interface CommercialFile {
  /** The 12 months of the figures, YYYY-MM. The same as for homes. */
  from: string;
  to: string;
  /** First year of the yearly prices. */
  historyFrom: string;
  names: string[];
  /** Official English name -> Arabic name, for buildings and projects. */
  arabic: Record<string, string>;
  sales: [id: string, date: string, kind: number, area: number, master: number, project: number, building: number, offPlan: 0 | 1, size: number, price: number, psf: number, /** Place in LEFT_OUT_REASONS plus 1, or 0. */ leftOut: number][];
}

export function packCommercial({ sales, ...rest }: Omit<CommercialFile, "names" | "sales"> & { sales: CommercialSale[] }): CommercialFile {
  const names: string[] = [];
  const at = new Map<string, number>();
  const place = (name: string) => {
    let index = at.get(name);
    if (index === undefined) at.set(name, (index = names.push(name) - 1));
    return index;
  };
  return {
    ...rest, names,
    sales: sales.map((sale) => [
      sale.transaction_id, sale.instance_date, COMMERCIAL_KINDS.indexOf(sale.kind), place(sale.area_name_en), place(sale.master_project), place(sale.project_name), place(sale.building_name),
      sale.registration === "off-plan" ? 1 : 0, sale.size_sqft, sale.price_aed, sale.price_per_sqft, sale.leftOut ? LEFT_OUT_REASONS.indexOf(sale.leftOut) + 1 : 0,
    ]),
  };
}

export const unpackCommercial = (file: CommercialFile): CommercialSale[] => file.sales.map(([id, date, kind, area, master, project, building, offPlan, size, price, psf, leftOut]) => ({
  transaction_id: id, instance_date: date, kind: COMMERCIAL_KINDS[kind]!, area_name_en: file.names[area]!, master_project: file.names[master]!, project_name: file.names[project]!, building_name: file.names[building]!,
  registration: offPlan ? "off-plan" : "ready", size_sqft: size, price_aed: price, price_per_sqft: psf, leftOut: leftOut ? LEFT_OUT_REASONS[leftOut - 1]! : null,
}));
