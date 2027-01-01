// The shape of the files behind the sales page. Used by the browser too, so it loads nothing else.

export const SALE_TYPES = ["apartment", "villa", "townhouse"] as const;
export const SALE_ROOMS = ["studio", "1", "2", "3", "4", "5+", "unknown"] as const;

/** One sale. Lists of numbers keep the file small: the busiest place has over 15,000 sales. */
export type SaleRow = [
  id: string, /** Days after the first of the period. */ day: number, /** Place in `areas`. */ area: number, /** Place in `projects`, or -1. */ project: number,
  /** Place in SALE_TYPES. */ type: number, /** Place in SALE_ROOMS. */ rooms: number, offPlan: 0 | 1, sizeSqft: number, price: number, /** To two decimals, so medians match the rest of the site. */ perSqft: number, /** Registered far below similar homes. */ unusual: 0 | 1,
];

export interface SalesFile {
  slug: string;
  /** First day of the period, YYYY-MM-DD. */
  from: string;
  /** `places`: the places to choose that hold these sales, in the file of every office or shop. An area is there twice when only some of its sales are in one. */
  areas: { name: string; arabicName: string; places?: string[] }[];
  /** `slug` is the name in this page's address, `page` the building's own page. */
  projects: { slug: string; name: string; arabicName: string; page?: string }[];
  /** Only in the file of every office or shop: what the places are called, so a page can name them without a list of its own. */
  places?: (SalesPlace & { arabicName: string })[];
  /** Newest first. */
  sales: SaleRow[];
}

export interface SalesPlace { /** Its name in the address. */ id: string; name: string; within: string | null; /** `within` in Arabic, for Arabic pages. `within` itself stays English there, so both can be searched. */ arabicWithin?: string | null; /** Without the unusually low ones. */ sales: number; /** Whether the place has a page of its own. */ page: boolean }

/** An area with sales of another kind, such as homes but no offices. */
export interface AreaName { id: string; name: string }
