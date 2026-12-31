// What a yearly price change needs (see priceChange.ts). The page that ranks areas names these too.

/** Sales a project needs in each of the two years. */
export const MIN_PROJECT_SALES = 5;
/** The months in each of the two periods the page can compare. Over 3 months, most changes of ready homes are smaller than their own possible error. */
export const CHANGE_PERIODS = [6, 12] as const;
/** Sales a place needs in each year, over the projects compared. */
export const MIN_YEAR_SALES = 20;
