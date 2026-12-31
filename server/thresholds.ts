export const LOW_SAMPLE_THRESHOLD = 10;
/** From LOW_SAMPLE_THRESHOLD up to here a median is shown, with a note that it is a rough guide. */
export const FEW_SALES = 30;
export const LOW_SAMPLE_WARNING = "Small sample: treat this figure with caution.";
export const VERY_LOW_SAMPLE_WARNING = "Too few sales for a reliable median.";

/** An estimated mortgage share needs this many ready sales. With fewer, chance alone could move it by more than 10 points. */
export const MIN_READY_SALES = 100;
/** Where each price band of the mortgage share starts, in AED. A band ends where the next one starts. */
export const PRICE_BANDS = [0, 1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000];

/** With at least this many villas in no row of the table, a row of all villas joins it. The records leave out the bedrooms of many. */
export const MIN_LEFT_OUT = 10;

/** The first month with a public report. Earlier ones would only be pages for search engines. */
export const FIRST_REPORT = "2026-12";
/** In a monthly report, an area needs this many sales in one of the two months to be listed as a change, and its sales have to move by this share. */
export const MIN_CHANGE_SALES = 100;
export const MIN_CHANGE = 0.2;
export const CHANGE_ROWS = 5;
