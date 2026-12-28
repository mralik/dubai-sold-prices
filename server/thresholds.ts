export const LOW_SAMPLE_THRESHOLD = 10;
export const LOW_SAMPLE_WARNING = "Small sample: treat this figure with caution.";
export const VERY_LOW_SAMPLE_WARNING = "Too few sales for a reliable median.";

/** An estimated mortgage share needs this many ready sales. With fewer, chance alone could move it by more than 10 points. */
export const MIN_READY_SALES = 100;
/** Where each price band of the mortgage share starts, in AED. A band ends where the next one starts. */
export const PRICE_BANDS = [0, 1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000];
