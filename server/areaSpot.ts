// Where an area lies in Dubai, for the small map at the top of its page.

import type { AreaPage } from "./areaPages";
import { SPOT_VIEW, toMap } from "./mapFrame";
import { pointFor } from "./mapPoint";

export interface AreaSpot { x: number; y: number; /** Places most people know, to find your way by. */ near: { name: string; x: number; y: number }[] }

/** In order of preference. */
const LANDMARKS = ["palm-jumeirah", "downtown-dubai", "dubai-marina", "dubai-south", "mirdif", "dubai-creek-harbour", "jvc", "damac-hills-2"];
const MOST = 3;

export function areaSpot(page: AreaPage, pages: AreaPage[], language: "en" | "ar"): AreaSpot | null {
  const at = (item: AreaPage) => {
    const point = pointFor(item);
    if (!point) return null;
    const [x, y] = toMap(point.lat, point.lon);
    return { x: Math.round(x), y: Math.round(y) };
  };
  const here = at(page);
  if (!here) return null;
  const near: AreaSpot["near"] = [];
  const named = (item: AreaPage) => language === "ar" ? item.arabicName : item.name;
  // About half the width of the area's own name, which is larger than the others.
  const ownHalf = named(page).length * 6.5;
  for (const slug of LANDMARKS) {
    const other = pages.find((item) => item.slug === slug);
    const spot = other && other !== page && near.length < MOST ? at(other) : null;
    if (!spot) continue;
    const inside = Math.abs(spot.x - here.x) < SPOT_VIEW.width / 2 - 95 && Math.abs(spot.y - here.y) < SPOT_VIEW.height / 2 - 80;
    // Two names need this much room between them, side by side or one above the other.
    const clear = [here, ...near].every((item) => Math.abs(item.x - spot.x) > 185 || Math.abs(item.y - spot.y) > 55);
    const clearOfName = Math.abs(here.x - spot.x) > ownHalf + named(other!).length * 5.5 + 12 || Math.abs(here.y - spot.y) > 55;
    if (inside && clear && clearOfName) near.push({ name: named(other!), ...spot });
  }
  return { ...here, near };
}
