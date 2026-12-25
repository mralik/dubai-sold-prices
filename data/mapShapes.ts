// Draws the background of the area map, the coast and main roads, from
// OpenStreetMap, and saves it as server/mapShapes.json. Only needed again when
// the coast or the roads change.
//
//   tsx data/mapShapes.ts                 (downloads from the Overpass service)
//   tsx data/mapShapes.ts <saved.json>    (uses a saved Overpass answer)
//
// © OpenStreetMap contributors, Open Database License: https://www.openstreetmap.org/copyright

import { readFileSync, writeFileSync } from "node:fs";
import { FRAME, MAP_HEIGHT, MAP_WIDTH, toMap, type Point } from "../server/mapFrame";

interface Way { tags: Record<string, string>; geometry: { lat: number; lon: number }[] }

const QUERY = `[out:json][timeout:90][bbox:${FRAME.south - 0.15},${FRAME.west - 0.15},${FRAME.north + 0.05},${FRAME.east + 0.15}];(way["natural"="coastline"];way["highway"~"^(motorway|trunk)$"]["ref"~"E ?(11|311|611|44|66)"];);out geom tags;`;

/** Islands and lakes smaller than this, in square map units, are left out. */
const MIN_RING = 5;
/** How far a simplified line may stray, in map units. One unit is about 57 m. */
const COAST_DETAIL = 0.7;
const ROAD_DETAIL = 1.2;

async function load(file: string | undefined): Promise<Way[]> {
  const text = file ? readFileSync(file, "utf8") : await (await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST", body: new URLSearchParams({ data: QUERY }), headers: { "User-Agent": "dubai-map-build/1.0" },
  })).text();
  if (!text.startsWith("{")) throw new Error("The Overpass service is busy. Try again in a minute.");
  return (JSON.parse(text) as { elements: Way[] }).elements;
}

/** Joins ways that meet end to start. */
function join(ways: Point[][]): Point[][] {
  const key = (point: Point) => point.join();
  const starts = new Map(ways.map((way) => [key(way[0]!), way]));
  const ends = new Set(ways.map((way) => key(way.at(-1)!)));
  const used = new Set<Point[]>();
  const lines: Point[][] = [];
  for (const first of [...ways.filter((way) => !ends.has(key(way[0]!))), ...ways]) {
    let line: Point[] = [];
    for (let way: Point[] | undefined = first; way && !used.has(way); way = starts.get(key(line.at(-1)!))) {
      used.add(way);
      line = line.length ? [...line, ...way.slice(1)] : [...way];
    }
    if (line.length) lines.push(line);
  }
  return lines;
}

const isRing = (line: Point[]) => line[0]!.join() === line.at(-1)!.join();
const area = (ring: Point[]) => Math.abs(ring.reduce((sum, [x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]!; return sum + x * ny - nx * y; }, 0) / 2);

/** Douglas–Peucker: drops the points that barely change the line. */
function simplify(line: Point[], detail: number): Point[] {
  if (line.length < 3) return line;
  // A ring starts and ends at one point, so it is cut in half first.
  if (isRing(line)) {
    const middle = line.length >> 1;
    return [...simplify(line.slice(0, middle + 1), detail), ...simplify(line.slice(middle), detail).slice(1)];
  }
  const keep = new Set([0, line.length - 1]);
  const parts: [number, number][] = [[0, line.length - 1]];
  while (parts.length) {
    const [from, to] = parts.pop()!;
    const [ax, ay] = line[from]!, [bx, by] = line[to]!;
    const length = Math.hypot(bx - ax, by - ay);
    let worst = detail, at = -1;
    for (let i = from + 1; i < to; i++) {
      const [x, y] = line[i]!;
      const off = length ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length : Math.hypot(x - ax, y - ay);
      if (off > worst) { worst = off; at = i; }
    }
    if (at > 0) { keep.add(at); parts.push([from, at], [at, to]); }
  }
  return line.filter((_, i) => keep.has(i));
}

const path = (line: Point[], close: boolean) => `M${line.map(([x, y]) => `${Number(x.toFixed(1))} ${Number(y.toFixed(1))}`).join("L")}${close ? "Z" : ""}`;
const near = ([x, y]: Point, margin: number) => x > -margin && x < MAP_WIDTH + margin && y > -margin && y < MAP_HEIGHT + margin;

const ways = await load(process.argv[2]);
const line = (way: Way) => way.geometry.map(({ lat, lon }) => toMap(lat, lon));
const coast = join(ways.filter((way) => way.tags.natural === "coastline").map(line));
const mainland = coast.filter((item) => !isRing(item)).sort((a, b) => b.length - a.length)[0];
if (!mainland || mainland.length < 1000) throw new Error("The coastline doesn't join up.");
// Land lies to the left of the line, which runs from the north-east to the south-west. It is closed around the inland side, off the map.
const land = [
  path([...simplify(mainland, COAST_DETAIL).filter((point) => near(point, 150)), [-300, MAP_HEIGHT + 300], [MAP_WIDTH + 300, MAP_HEIGHT + 300], [MAP_WIDTH + 300, -300]], true),
  ...coast.filter((item) => isRing(item) && item.some((point) => near(point, 0)) && area(item) >= MIN_RING).map((ring) => path(simplify(ring, COAST_DETAIL), true)),
].join("");
const roads = join(ways.filter((way) => way.tags.highway).map(line)).map((road) => simplify(road.filter((point) => near(point, 40)), ROAD_DETAIL)).filter((road) => road.length > 1 && Math.hypot(road[0]![0] - road.at(-1)![0], road[0]![1] - road.at(-1)![1]) > 8).map((road) => path(road, false)).join("");

writeFileSync(new URL("../server/mapShapes.json", import.meta.url), `${JSON.stringify({ source: "© OpenStreetMap contributors", license: "Open Database License 1.0, https://opendatacommons.org/licenses/odbl/1-0/", land, roads }, null, 1)}\n`);
console.log(`Saved server/mapShapes.json: land ${Math.round(land.length / 1024)} KB, roads ${Math.round(roads.length / 1024)} KB.`);
