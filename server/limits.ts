// Limits in a question, such as a price range or a smallest size, and the words for them.
// Used by the page and the server, so it holds no data.

/** Both ends are included. Null means there's no limit on that side. */
export interface Limits { from: number | null; to: number | null }

/** How many places, or places and bedroom counts together, one answer can compare. */
export const MAX_SIDES = 4;

const whole = (value: number) => value.toLocaleString("en-US");
const money = (value: number) => `AED ${whole(value)}`;

/** "AED 1M or less", "AED 1M or more", "AED 1M to AED 2M". */
export function limitWords({ from, to }: Limits, format: (value: number) => string): string {
  if (from !== null && to !== null) return `${format(from)} to ${format(to)}`;
  return from !== null ? `${format(from)} or more` : `${format(to!)} or less`;
}

/** "800 to 1,000 sq ft", "1,000 sq ft or more". */
export const sizeWords = ({ from, to }: Limits): string => (from !== null && to !== null ? `${whole(from)} to ${whole(to)} sq ft` : limitWords({ from, to }, (value) => `${whole(value)} sq ft`));

/** Short labels for how a question was read. */
export const priceLabel = (limits: Limits): string => (limits.from === null ? `Up to ${money(limits.to!)}` : limitWords(limits, money));
export const rentLabel = (limits: Limits): string => `Rent of ${limitWords(limits, money)} a year`;

export const isWithin = (value: number, { from, to }: Limits): boolean => (from === null || value >= from) && (to === null || value <= to);

const ROOM_SIDE: Record<string, string> = { studio: "Studio", "1": "1-bed", "2": "2-bed", "3": "3-bed", "4": "4-bed", "5+": "5+ bed" };
const SIDE = /^(Studio|[1-4]-bed|5\+ bed) in (.+)$/;

/** The name of one side of a comparison between bedroom counts: "1-bed in JVC". */
export const sideLabel = (rooms: string, place: string): string => `${ROOM_SIDE[rooms]!} in ${place}`;

export function readSide(label: string): { rooms: string; place: string } | null {
  const match = SIDE.exec(label);
  return match ? { rooms: Object.keys(ROOM_SIDE).find((rooms) => ROOM_SIDE[rooms] === match[1])!, place: match[2]! } : null;
}
