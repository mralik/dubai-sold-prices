// The filters under an answer: details of a question that can be changed with a tap.
// Used by the page and the server, so it holds no data. See applyFilters.ts.

const VALUES = {
  beds: /^(?:any|studio|[1-4]|5\+)$/,
  type: /^(?:any|apartment|villa|townhouse)$/,
  status: /^(?:any|off-plan|ready)$/,
  /** The latest months, the last 6 or 3, one year, or every year. */
  period: /^(?:latest|6m|3m|all|20\d\d)$/,
  show: /^(?:price|psf|sales|rent|yield)$/,
};

export type FilterKey = keyof typeof VALUES;
export const FILTER_KEYS = Object.keys(VALUES) as FilterKey[];
export type Filters = Partial<Record<FilterKey, string>>;

/** What each filter shows now, and what it can be changed to. `value` is empty for a period of its own. */
export type FilterChoices = Partial<Record<FilterKey, { value: string; options: string[] }>>;

/** The valid filters in anything a visitor sends, always in the same order. */
export function readFilters(input: unknown): Filters {
  if (typeof input !== "object" || input === null) return {};
  const given = input as Record<string, unknown>;
  return Object.fromEntries(FILTER_KEYS.flatMap((key) => (Object.hasOwn(given, key) && typeof given[key] === "string" && VALUES[key].test(given[key]) ? [[key, given[key]]] : [])));
}

export const hasFilters = (filters: Filters): boolean => Object.keys(filters).length > 0;

/** Adds one change. Studios are always apartments, so the newest choice wins. */
export function withFilter(filters: Filters, shown: FilterChoices, key: FilterKey, value: string): Filters {
  const next: Filters = { ...filters, [key]: value };
  if (key === "type" && (value === "villa" || value === "townhouse") && (filters.beds ?? shown.beds?.value) === "studio") next.beds = "any";
  if (key === "beds" && value === "studio") next.type = "apartment";
  return readFilters(next);
}
