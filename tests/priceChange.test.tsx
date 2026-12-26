import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { areaData } from "../server/areaData";
import { areaMap, type AreaMap } from "../server/areaMap";
import { getAreaPages } from "../server/areaPages";
import { buildPriceChanges, changeOf, type ChangeSale } from "../server/priceChange";
import { AreaMapView } from "../web/src/components/AreaMapView";
import { signedPercent } from "../web/src/format";
import { setLanguage } from "../web/src/language";
import { bandOf, limitsFor } from "../web/src/mapLayout";

afterEach(() => setLanguage("en"));

/** Sales around one price, 1% apart at most. */
const sales = (count: number, psf: number, more: Partial<ChangeSale> = {}): ChangeSale[] => Array.from({ length: count }, (_, i) => ({
  instance_date: "2026-05-10", area_name_en: "Marsa Dubai", master_project: "", project_name: "Tower A", property_type: "apartment", rooms: "1", registration: "ready",
  size_sqft: 700, price_per_sqft: psf * (1 + ((i % 5) - 2) * 0.005), ...more,
}));

describe("a yearly price change", () => {
  it("compares the same project in both years", () => {
    expect(changeOf(sales(30, 1050), sales(25, 1000))).toEqual({ change: 5, sales: 30, before: 25, projects: 1 });
    expect(changeOf(sales(30, 950), sales(25, 1000))!.change).toBe(-5);
    expect(Object.is(changeOf(sales(30, 1000), sales(30, 1000))!.change, 0)).toBe(true);
  });

  it("doesn't move when only the mix of buildings does", () => {
    const dear = { project_name: "Tower B" };
    const now = [...sales(20, 1000), ...sales(80, 3000, dear)], before = [...sales(80, 1000), ...sales(20, 3000, dear)];
    expect(changeOf(now, before)).toMatchObject({ change: 0, projects: 2 });
  });

  it("keeps ready and off-plan apart, and counts their project once", () => {
    const offPlan = { registration: "off-plan" as const };
    const found = changeOf([...sales(40, 1000), ...sales(20, 2000, offPlan)], [...sales(20, 1000), ...sales(40, 2000, offPlan)]);
    expect(found).toMatchObject({ change: 0, projects: 1 });
  });

  it("weights projects by the sales in their smaller year", () => {
    const b = { project_name: "Tower B" };
    expect(changeOf([...sales(30, 1100), ...sales(300, 1000, b)], [...sales(30, 1000), ...sales(10, 1000, b)])!.change).toBe(7.5);
  });

  it("leaves out unnamed projects, new launches and homes of another size", () => {
    const rest = [sales(30, 1000), sales(30, 1000)] as const;
    for (const project_name of ["Unspecified project", "", "-"]) expect(changeOf([...rest[0], ...sales(50, 3000, { project_name })], [...rest[1], ...sales(50, 1000, { project_name })])).toMatchObject({ change: 0, sales: 30 });
    expect(changeOf([...rest[0], ...sales(90, 3000, { project_name: "New Launch" })], rest[1])).toMatchObject({ change: 0, sales: 30 });
    expect(changeOf([...rest[0], ...sales(30, 3000, { project_name: "B", size_sqft: 900 })], [...rest[1], ...sales(30, 1000, { project_name: "B" })])).toMatchObject({ change: 0, sales: 30 });
  });

  it("gives nothing with too few sales, or prices too far apart to be sure", () => {
    expect(changeOf(sales(19, 1100), sales(40, 1000))).toBeNull();
    expect(changeOf(sales(40, 1100), sales(19, 1000))).toBeNull();
    const wild = (psf: number) => sales(20, psf).map((sale, i) => ({ ...sale, price_per_sqft: psf * (0.5 + i / 20) }));
    expect(changeOf(wild(1100), wild(1000))).toBeNull();
  });

  it("is the same in any order", () => {
    const now = [...sales(20, 1100), ...sales(15, 900, { project_name: "B" })], before = [...sales(20, 1000), ...sales(15, 1000, { project_name: "B" })];
    expect(changeOf([...now].reverse(), [...before].reverse())).toEqual(changeOf(now, before));
  });
});

describe("the two years", () => {
  it("are the 12 months from the start, and the 12 before", () => {
    const at = (instance_date: string, psf: number) => sales(20, psf, { instance_date });
    const all = [...at("2025-12-01", 1100), ...at("2026-11-30", 1100), ...at("2024-12-01", 1000), ...at("2025-11-30", 1000), ...at("2024-11-30", 9000), ...at("2026-12-01", 9000)];
    expect(buildPriceChanges(all, "2025-12")["area:Marsa Dubai"]!["apartment:1"]).toEqual({ change: 10, sales: 40, before: 40, projects: 1 });
  });

  it("give a community its own figure as well as its area", () => {
    const jlt = { area_name_en: "Al Thanyah Fifth", master_project: "DMCC Master Community" };
    const found = buildPriceChanges([...sales(20, 1100, jlt), ...sales(20, 1000, { ...jlt, instance_date: "2025-05-10" })], "2025-12");
    expect(Object.keys(found).sort()).toEqual(["area:Al Thanyah Fifth", "community:JLT"]);
  });
});

describe("on the map", () => {
  const change = async (value: number) => ({ [`area:${(await getAreaPages()).find((page) => page.slug === "dubai-marina")!.place}`]: { "apartment:1": { change: value, sales: 1234, before: 987, projects: 12 } } });

  it("has a middle colour for about the same", () => {
    const limits = limitsFor([1, 2, 3], "change");
    expect([-9, -5, -3, -2, 0, 1.9, 2, 4.9, 5, 20].map((value) => bandOf(value, limits))).toEqual([1, 2, 2, 3, 3, 3, 4, 4, 5, 5]);
  });

  it("goes to the right place and home, and nowhere else", async () => {
    const map = areaMap(await getAreaPages(), "en", await change(-2.4));
    const marina = map.places.find((place) => place.slug === "dubai-marina")!;
    expect(marina.homes["apartment:1"]).toMatchObject({ change: -2.4, compared: { sales: 1234, before: 987, projects: 12 } });
    expect(map.places.flatMap((place) => Object.values(place.homes)).filter((home) => home.change !== null)).toHaveLength(1);
  });

  it("is offered only when there are figures", async () => {
    const pages = await getAreaPages();
    const html = (map: AreaMap) => renderToStaticMarkup(<AreaMapView map={map} meta={null} />);
    expect(html(areaMap(pages, "en"))).not.toContain("Price change");
    expect(html(areaMap(pages, "en", await change(3)))).toContain(">Price change</button>");
    const sample = (await areaData("map", "en") as { map: AreaMap }).map;
    expect(html(sample)).not.toMatch(/NaN|undefined/);
  });

  it("puts the line under a name in Arabic too", async () => {
    const [first, ...rest] = await getAreaPages();
    const map = areaMap([{ ...first!, fullName: "Jumeirah Village Circle", subtitle: "mostly Business Bay" }, ...rest], "ar");
    expect(map.places[0]!.subtitle).toMatch(/^معظمها [^A-Za-z]+$/);
  });

  it("writes the sign on the correct side in both languages", () => {
    expect([2.44, -1.2, 0].map((value) => signedPercent(value))).toEqual(["+2.4%", "−1.2%", "0.0%"]);
    setLanguage("ar");
    expect(signedPercent(-1.2)).toBe("\u2066−1.2%\u2069");
  });
});
