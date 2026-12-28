// The parts of server/buildingHomes.ts that the page also uses, so nothing here reads files.

/** Counts by bedrooms: studio, 1, 2, 3, 4, 5 or more, and not given. */
export type BedroomCounts = [studio: number, one: number, two: number, three: number, four: number, more: number, unknown: number];
export interface HomeCounts { apartments: BedroomCounts; villas: BedroomCounts }

/** One sale more or less moves a small building's figure too much. */
export const MIN_HOMES = 50;

export const totalHomes = ({ apartments, villas }: HomeCounts): number => [...apartments, ...villas].reduce((sum, count) => sum + count, 0);

export type HomesFigures = HomeCounts & { asOf: string; /** Null for new, small or unusual buildings. */ per100: number | null; /** The middle of all buildings with the figure. */ usual: { per100: number; buildings: number } | null };
