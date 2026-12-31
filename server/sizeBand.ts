/** How far from the size given a similar home can be, up or down. On its own so the browser can use it. */
export const SIZE_BAND = 0.15;
/**
 * The smallest and largest similar home, both included. The answer and the page listing its sales use the same two.
 * Rounded to two decimals, as the records are: dividing the sizes left out some homes exactly 15% smaller.
 */
export const similarSizes = (sizeSqft: number): [from: number, to: number] => [1 - SIZE_BAND, 1 + SIZE_BAND].map((share) => Math.round(sizeSqft * share * 100) / 100) as [number, number];
/** Sales this much further from the size given come later in the list under a price check. Within a step, the newest is first. */
export const SIZE_STEP = 0.05;
