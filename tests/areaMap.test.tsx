import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import points from "../server/areaPoints.json";
import shapes from "../server/mapShapes.json";
import { areaData } from "../server/areaData";
import { areaMap, pointFor, type AreaMap } from "../server/areaMap";
import { getAreaPages } from "../server/areaPages";
import { COMMUNITIES } from "../server/communities";
import { MAP_HEIGHT, MAP_WIDTH, onMap, toMap } from "../server/mapFrame";
import { ask } from "../server/ask";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { mapPath, readAreaRoute } from "../web/src/areaRoute";
import { setLanguage } from "../web/src/language";
import { bandOf, fitLabels, limitsFor, radiusFor, salesBehind, spread } from "../web/src/mapLayout";

const POINTS = points.points as Record<string, { lat: number; lon: number; osm: string }>;
const mapOf = async (language: "en" | "ar" = "en") => (await areaData("map", language) as { map: AreaMap }).map;
const away = (a: string, b: string) => { const [p, q] = [POINTS[a]!, POINTS[b]!]; return Math.hypot((p.lat - q.lat) * 110.8, (p.lon - q.lon) * 100.8); };

afterEach(() => setLanguage("en"));

describe("positions", () => {
  it("has one for every page and community, each with its OpenStreetMap source", async () => {
    for (const page of await getAreaPages()) expect(pointFor(page), page.name).not.toBeNull();
    for (const community of COMMUNITIES) expect(POINTS[`community:${community.name}`], community.name).toBeDefined();
    for (const [name, point] of Object.entries(POINTS)) expect(point.osm, name).toMatch(/^(?:node|way|relation)\/\d+$/);
    expect(points.source).toContain("OpenStreetMap");
    expect(shapes.license).toContain("Open Database License");
  });

  it("puts places where they are in the city", () => {
    expect(away("area:Marsa Dubai", "area:Palm Jumeirah")).toBeLessThan(6);
    expect(away("area:Burj Khalifa", "area:Business Bay")).toBeLessThan(3);
    expect(away("area:Al Barsha South Fourth", "area:Al Barsha South Fifth")).toBeLessThan(4);
    expect(away("community:JLT", "area:Al Thanyah Fifth")).toBeLessThan(3);
    expect(away("area:Marsa Dubai", "area:Al Warsan First")).toBeGreaterThan(20);
    expect(POINTS["area:Palm Deira"]!.lat).toBeGreaterThan(POINTS["area:Burj Khalifa"]!.lat);
    expect(POINTS["area:Madinat Al Mataar"]!.lat).toBeLessThan(POINTS["area:Marsa Dubai"]!.lat);
  });

  it("draws north up and west on the left", () => {
    const [x, y] = toMap(25.0786, 55.1353), [ex, ny] = toMap(25.2, 55.3);
    expect(ex).toBeGreaterThan(x);
    expect(ny).toBeLessThan(y);
    expect(x > 0 && x < MAP_WIDTH && y > 0 && y < MAP_HEIGHT).toBe(true);
    expect(onMap(24.45, 54.38)).toBe(false); // Abu Dhabi
  });
});

describe("figures on the map", () => {
  it("are the ones the answers give", async () => {
    const map = await mapOf();
    const jvc = map.places.find((place) => place.slug === "jvc")!.homes["apartment:1"]!;
    const { summary } = await ask("1-bed apartments in JVC");
    expect(jvc.sales).toBe(summary!.count);
    for (const [status, key] of [["ready", "readyPsf"], ["off-plan", "offPlanPsf"]] as const) {
      const only = (await ask(`${status} 1-bed apartments in JVC`)).summary!;
      if (only.count >= 10) expect(jvc[key]).toBe(only.medianPricePerSqft);
      else expect(jvc[key]).toBeNull();
    }
    const rent = (await ask("Rental yield for 1-bed apartments in JVC")).rent!.rows[0]!;
    expect(jvc).toMatchObject({ rent: rent.new.rent, yield: rent.yield });
  });

  it("come with the sales they use: a yield counts ready sales only", async () => {
    const jvc = (await mapOf()).places.find((place) => place.slug === "jvc")!.homes["apartment:1"]!;
    const ready = (await ask("ready 1-bed apartments in JVC")).summary!;
    expect(salesBehind(jvc, "yield")).toBe(ready.count);
    expect(salesBehind(jvc, "yield")).toBeLessThan(jvc.sales);
    expect(salesBehind(jvc, "offPlanPsf")).toBe(jvc.offPlanSales);
    const html = renderToStaticMarkup(<AreaContent data={await areaData("map", "en") as AreaData} />);
    expect(html).toContain("Ready sales: ");
    expect(html).toContain("A larger circle means more ready sales of this home.");
  });

  it("leave out homes with fewer than 10 sales", async () => {
    for (const place of (await mapOf()).places) for (const home of Object.values(place.homes)) {
      expect(home.sales).toBeGreaterThanOrEqual(10);
      for (const psf of [home.readyPsf, home.offPlanPsf]) if (psf !== null) expect(psf).toBeGreaterThan(0);
    }
  });

  it("lists a place without a position instead of dropping it", async () => {
    const [first, ...rest] = await getAreaPages();
    const map = areaMap([{ ...first!, place: "Atlantis" }, ...rest], "en");
    expect(map.missing).toEqual([{ slug: first!.slug, name: first!.name }]);
    expect(map.places).toHaveLength(rest.length);
  });
});

describe("places with the same records", () => {
  it("are ranked once, under the community's name, and keep their circles", async () => {
    const pages = await getAreaPages();
    const jvc = pages.find((page) => page.slug === "jvc")!;
    const key = `${jvc.homes.find((home) => home.ready.psf !== null)!.type}:${jvc.homes.find((home) => home.ready.psf !== null)!.rooms}`;
    const copy = { ...jvc, slug: "jvc-copy", name: "Copy of JVC", kind: "area" as const };
    const map = areaMap([copy, { ...jvc, kind: "community" as const }, ...pages.filter((page) => page !== jvc)], "en");
    const figures = (slug: string) => map.places.find((place) => place.slug === slug)!.homes[key]!;
    expect(figures("jvc-copy").sameAs!.readyPsf).toBe(jvc.name);
    expect(figures("jvc").sameAs).toBeUndefined();
    for (const place of areaMap(pages, "en").places) for (const home of Object.values(place.homes)) expect(home.sameAs).toBeUndefined();
  });
});

describe("how it is drawn", () => {
  it("splits values into round, even groups", () => {
    const values = Array.from({ length: 50 }, (_, i) => 1000 + i * 40);
    const limits = limitsFor(values, "readyPsf");
    expect(limits).toHaveLength(4);
    for (const limit of limits) expect(limit % 50).toBe(0);
    const sizes = [1, 2, 3, 4, 5].map((band) => values.filter((value) => bandOf(value, limits) === band).length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(3);
  });

  it("never offers an empty group", () => {
    for (const values of [[], [5], [5, 5, 5], [5, 5, 5, 5, 9], [5.1, 5.2, 5.4, 6, 6.1, 9.8]]) {
      const limits = limitsFor(values, "yield");
      const used = new Set(values.map((value) => bandOf(value, limits)));
      if (values.length) expect(used.size, values.join()).toBe(limits.length + 1);
    }
  });

  it("sizes circles by area", () => {
    expect(radiusFor(400, 1600, 24)).toBe(12);
    expect(radiusFor(1, 1600, 24)).toBe(4.5);
  });

  it("uncovers hidden circles without moving any far", () => {
    const dots = [{ x: 50, y: 50, r: 10 }, { x: 50, y: 50, r: 6 }, { x: 53, y: 50, r: 5 }, { x: 200, y: 200, r: 8 }];
    const moved = spread(dots);
    expect(Math.hypot(moved[0]!.x - moved[1]!.x, moved[0]!.y - moved[1]!.y)).toBeGreaterThan(10);
    moved.forEach((dot, i) => expect(Math.hypot(dot.x - dots[i]!.x, dot.y - dots[i]!.y)).toBeLessThanOrEqual(16.001));
    expect(moved[3]).toEqual(dots[3]);
  });

  it("labels known names first and never on top of each other", () => {
    const dots = [{ x: 50, y: 50, r: 5, name: "Official Name", known: false }, { x: 60, y: 62, r: 5, name: "JVC", known: true }];
    expect(fitLabels(dots, 300, 300, 11, 1).map((label) => label.index)).toEqual([1]);
    expect(fitLabels(dots, 300, 300, 11, 5, [{ left: 0, right: 300, top: 0, bottom: 300 }])).toEqual([]);
  });
});

describe("the map page", () => {
  it("has its own address and title in both languages", async () => {
    expect(mapPath("ar")).toBe("/ar/areas/map");
    expect(readAreaRoute("/areas/map")).toEqual({ section: "areas", language: "en", slug: "map" });
    const data = await areaData("map", "en") as AreaData;
    expect(metaFor(data).title).toBe("Map of Dubai property prices, rents and yields · Sold in Dubai");
  });

  it("links every place and credits OpenStreetMap", async () => {
    const data = await areaData("map", "en") as AreaData;
    const html = renderToStaticMarkup(<AreaContent data={data} />);
    for (const page of await getAreaPages()) expect(html).toContain(`href="/areas/${page.slug}"`);
    expect(html).toContain('href="https://www.openstreetmap.org/copyright"');
    expect(html).not.toMatch(/NaN|undefined/);
  });

  it("has menus for phones, with names short enough to read", async () => {
    for (const language of ["en", "ar"] as const) {
      setLanguage(language);
      const html = renderToStaticMarkup(<AreaContent data={await areaData("map", language) as AreaData} />);
      const names = [...html.matchAll(/<option[^>]*>([^<]+)<\/option>/g)].map((option) => option[1]!);
      expect(names.length).toBeGreaterThanOrEqual(6);
      for (const name of names) expect(name.length, name).toBeLessThanOrEqual(18);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("leaves no English on the Arabic page", async () => {
    setLanguage("ar");
    const html = renderToStaticMarkup(<AreaContent data={await areaData("map", "ar") as AreaData} />);
    const words = html.replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/(?:p|a)>/g, "").replace(/<bdi>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+>/g, " ").match(/[A-Za-z]{3,}/g) ?? [];
    expect(words.filter((word) => !/^(?:data|dubai|Ali|Kalantari|Burj|Khalifa|Area)$/.test(word))).toEqual([]);
    expect(html).toContain('href="/ar/areas/jvc"');
  });
});
