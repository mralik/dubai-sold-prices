// Works out how the area map is drawn: colour steps, circle sizes, circles that
// would hide each other, and which names fit.

import type { MapFigure, MapFigures } from "../../server/areaMap";

export type MapMetric = MapFigure;
const STEP: Record<Exclude<MapMetric, "change">, number> = { readyPsf: 50, offPlanPsf: 50, rent: 5_000, yield: 0.5 };
export const BANDS = 5;
/** Price changes in percent. The same for every home, with "about the same" in the middle. */
export const CHANGE_LIMITS = [-5, -2, 2, 5];

/** Up to four round limits that split the values into five groups of about the same size. */
export function limitsFor(values: number[], metric: MapMetric): number[] {
  if (metric === "change") return CHANGE_LIMITS;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length < 2) return [];
  const step = STEP[metric];
  const limits = [1, 2, 3, 4].map((part) => Math.round(sorted[Math.floor((sorted.length * part) / BANDS)]! / step) * step);
  // Rounding can leave a group empty, so a limit stays only if there are values between it and the one before.
  const kept: number[] = [];
  for (const limit of limits) if (limit <= sorted.at(-1)! && sorted.some((value) => value >= (kept.at(-1) ?? -Infinity) && value < limit)) kept.push(limit);
  return kept;
}

/** The colour step, 1 to 5. With fewer groups the steps stay spread from light to dark. */
export function bandOf(value: number, limits: number[]): number {
  const group = limits.filter((limit) => value >= limit).length;
  return limits.length ? 1 + Math.round((group * (BANDS - 1)) / limits.length) : 3;
}

/** The sales behind a figure: a ready price and a yield use ready sales only. */
export const salesBehind = (figures: MapFigures | undefined, metric: MapMetric): number =>
  (metric === "readyPsf" || metric === "yield" ? figures?.readySales : metric === "offPlanPsf" ? figures?.offPlanSales : figures?.sales) ?? 0;

/** Circle area follows the number of sales, down to a size that can still be seen. */
export const radiusFor = (sales: number, most: number, largest: number): number => Math.max(4.5, largest * Math.sqrt(sales / Math.max(most, 1)));

export interface Dot { x: number; y: number; r: number }

/** Moves circles that would cover each other slightly apart, never further than `limit`. All in pixels. */
export function spread<T extends Dot>(dots: T[], limit = 16): T[] {
  const moved = dots.map((dot) => ({ ...dot }));
  for (let round = 0; round < 50; round++) {
    let still = true;
    for (let i = 0; i < moved.length; i++) for (let j = i + 1; j < moved.length; j++) {
      const a = moved[i]!, b = moved[j]!;
      let dx = b.x - a.x, dy = b.y - a.y;
      const apart = Math.hypot(dx, dy), wanted = (a.r + b.r) * 0.85;
      if (apart >= wanted) continue;
      still = false;
      // Two places at the very same point go to either side.
      if (apart < 0.01) { dx = 1; dy = 0.4; }
      const length = Math.hypot(dx, dy), push = (wanted - apart) / 2, share = a.r / (a.r + b.r);
      a.x -= (dx / length) * push * 2 * (1 - share); a.y -= (dy / length) * push * 2 * (1 - share);
      b.x += (dx / length) * push * 2 * share; b.y += (dy / length) * push * 2 * share;
    }
    moved.forEach((dot, i) => {
      const from = dots[i]!, off = Math.hypot(dot.x - from.x, dot.y - from.y);
      if (off > limit) { dot.x = from.x + ((dot.x - from.x) * limit) / off; dot.y = from.y + ((dot.y - from.y) * limit) / off; }
    });
    if (still) break;
  }
  return moved;
}

export interface Label { index: number; x: number; y: number; anchor: "start" | "middle" | "end" }

interface Box { left: number; right: number; top: number; bottom: number }

/** Names that fit without touching a circle, another name or a `taken` box. Well-known names go first. All in pixels. */
export function fitLabels(dots: (Dot & { name: string; known: boolean; skip?: boolean })[], width: number, height: number, fontSize: number, most: number, taken: Box[] = []): Label[] {
  const boxes: Box[] = [...dots.map((dot) => ({ left: dot.x - dot.r, right: dot.x + dot.r, top: dot.y - dot.r, bottom: dot.y + dot.r })), ...taken];
  const labels: Label[] = [];
  const order = [...dots.entries()].sort(([, a], [, b]) => Number(b.known) - Number(a.known));
  for (const [index, dot] of order) {
    if (labels.length >= most) break;
    if (dot.skip) continue;
    const w = dot.name.length * fontSize * 0.58, h = fontSize * 1.15, gap = 4;
    const spots = [
      { x: dot.x + dot.r + gap, y: dot.y, anchor: "start" as const, left: dot.x + dot.r + gap },
      { x: dot.x - dot.r - gap, y: dot.y, anchor: "end" as const, left: dot.x - dot.r - gap - w },
      { x: dot.x, y: dot.y - dot.r - gap - h / 2, anchor: "middle" as const, left: dot.x - w / 2 },
      { x: dot.x, y: dot.y + dot.r + gap + h / 2, anchor: "middle" as const, left: dot.x - w / 2 },
      // Diagonally, when the four sides are taken.
      ...([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([side, down]) => {
        const x = dot.x + side * (dot.r * 0.75 + 3);
        return { x, y: dot.y + down * (dot.r * 0.75 + h / 2), anchor: side < 0 ? "end" as const : "start" as const, left: side < 0 ? x - w : x };
      }),
    ];
    for (const spot of spots) {
      const box = { left: spot.left, right: spot.left + w, top: spot.y - h / 2, bottom: spot.y + h / 2 };
      if (box.left < 2 || box.right > width - 2 || box.top < 2 || box.bottom > height - 2) continue;
      if (boxes.some((other, i) => i !== index && box.left < other.right + 1 && box.right > other.left - 1 && box.top < other.bottom + 1 && box.bottom > other.top - 1)) continue;
      boxes.push(box);
      labels.push({ index, x: spot.x, y: spot.y, anchor: spot.anchor });
      break;
    }
  }
  return labels;
}
