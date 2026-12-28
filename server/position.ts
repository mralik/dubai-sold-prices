// Where a price or rent sits among similar ones, in shares and in words.

export interface Position {
  /** Share with a lower figure, 0 to 100. Only 0 or 100 when it's none or all of them. */
  lowerPct: number;
  /** Share with a higher figure, in the same way. */
  higherPct: number;
  /** For the dial and the verdict: the share that's lower, plus half of those at exactly this figure. */
  rank: number;
}

/** A whole percentage that's only 0 or 100 when it's none or all. */
export const wholeShare = (part: number, all: number): number => (part <= 0 ? 0 : part >= all ? 100 : Math.min(99, Math.max(1, Math.round((part / all) * 100))));

export const positionOf = (lower: number, higher: number, all: number): Position =>
  ({ lowerPct: wholeShare(lower, all), higherPct: wholeShare(higher, all), rank: wholeShare(lower + (all - lower - higher) / 2, all) });

/**
 * "higher than 74% of sale prices": the share that's lower, as everywhere else on the page.
 * The share that's higher is only used when none is lower. Figures at exactly this one are neither.
 */
export function positionText({ lowerPct, higherPct, rank }: Position, what: string, about = "", many = `${what}s`): string {
  if (lowerPct === 100 || higherPct === 100) return `${lowerPct === 100 ? "higher" : "lower"} than every ${what}`;
  if (lowerPct === 0 && higherPct === 0) return `the same as every ${what}`;
  return lowerPct > 0 || rank >= 50 ? `higher than ${about}${lowerPct}% of ${many}` : `lower than ${about}${higherPct}% of ${many}`;
}
