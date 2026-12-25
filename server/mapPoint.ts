// Where a place lies, as a single point from OpenStreetMap (areaPoints.json).

import type { AreaPage } from "./areaPages";
import points from "./areaPoints.json";
import { onMap } from "./mapFrame";

type AreaPoint = { lat: number; lon: number; osm: string; near?: boolean };
const POINTS = points.points as Record<string, AreaPoint>;

/** The sample data uses everyday names where the official data has others. */
const SAMPLE_PLACES: Record<string, string> = {
  "Downtown Dubai": "area:Burj Khalifa", "Dubai Marina": "area:Marsa Dubai", "Jumeirah Village Circle": "area:Al Barsha South Fourth", "Jumeirah Lake Towers": "community:JLT",
  "Dubai Hills Estate": "area:Hadaeq Sheikh Mohammed Bin Rashid", "Dubai Creek Harbour": "area:Al Khairan First", "Arabian Ranches": "area:Wadi Al Safa 6", "DAMAC Hills 2": "community:Damac Hills 2",
  "International City": "area:Al Warsan First", "Al Barsha": "area:Al Barsha First", "Mohammed Bin Rashid City": "area:Al Merkadh", "Dubai South": "area:Madinat Al Mataar",
};

export function pointFor(page: Pick<AreaPage, "kind" | "place">): AreaPoint | null {
  const point = POINTS[`${page.kind}:${page.place}`] ?? POINTS[SAMPLE_PLACES[page.place] ?? ""];
  return point && onMap(point.lat, point.lon) ? point : null;
}
