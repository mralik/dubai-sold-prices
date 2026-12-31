import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { getBuildingPages } from "../server/buildingPages";
import { getBuildings } from "../server/buildingDirectory";
import { medianOf } from "../server/areaPages";
import { compareData, type ComparePlace } from "../server/compareAreas";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { compareBuildingsPath, readAreaRoute } from "../web/src/areaRoute";
import { completion, CompareView, findings, leadingStatus, readCompareAddress } from "../web/src/components/CompareView";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

describe("comparing buildings", () => {
  it("uses the figures on each building's page", async () => {
    const { compare } = await compareData("en", "buildings");
    const pages = await getBuildingPages();
    expect(pages.length).toBeGreaterThan(1);
    expect(compare.places.map((item) => item.slug)).toEqual(pages.map((page) => page.slug));
    for (const [i, page] of pages.entries()) {
      expect(compare.places[i]).toMatchObject({ name: page.name, detail: page.areaName, sales: page.sales, offPlan: page.offPlan });
      for (const home of page.homes) {
        const row = page.rent?.rows.find((item) => item.type === home.type && item.rooms === home.rooms);
        expect(compare.places[i]!.homes.find((item) => item.id === `${home.type}-${home.rooms}`)).toMatchObject({ sales: home.all.count, ready: home.ready, offPlan: home.offPlan, yield: row?.yield ?? null, rent: row?.new.rent ? { median: row.new.rent } : null });
      }
    }
  });

  it("has the same yearly prices as the building's own chart", async () => {
    const { compare } = await compareData("en", "buildings");
    let compared = 0;
    for (const page of await getBuildingPages()) for (const trend of page.trends) {
      const home = compare.places.find((item) => item.slug === page.slug)!.homes.find((item) => item.home === trend.home)!;
      for (const [key, label] of [["ready", "Ready"], ["offPlan", "Off-plan"]] as const) {
        const line = trend.history.lines.find((item) => item.label === label);
        if (!line || !home.years[key]) continue;
        expect(home.years[key]).toEqual(line.points.map((point) => [point.count, point.value]));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(0);
  });

  it("has its own address in each language, and keeps the choice in it", async () => {
    expect(readAreaRoute("/compare/buildings")).toEqual({ section: "compare", language: "en", slug: "buildings" });
    expect(readAreaRoute("/ar/compare/buildings/")).toEqual({ section: "compare", language: "ar", slug: "buildings" });
    expect(readAreaRoute("/compare/castles")).toBeNull();
    const { places } = (await compareData("en", "buildings")).compare;
    const two = places.slice(0, 2);
    const hash = compareBuildingsPath("en", two.map((item) => item.slug), two[0]!.homes[0]!.id).split("/buildings")[1]!;
    expect(readCompareAddress(hash, places, "buildings")).toMatchObject({ places: two, home: two[0]!.homes[0]!.id });
  });

  it("shows the buildings, each with its area and page", async () => {
    const data = await compareData("en", "buildings") as unknown as AreaData;
    const html = renderToStaticMarkup(<AreaContent data={data} />);
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
    expect(html).toContain("Compare buildings</h1>");
    expect(html).toContain('href="/buildings/');
    expect(html).not.toContain("Not sure which areas?");
    expect(metaFor(data).title).toContain("Compare Dubai buildings");
  });

  it("leaves no English in Arabic apart from names", async () => {
    setLanguage("ar");
    const data = await compareData("ar", "buildings");
    const html = renderToStaticMarkup(<AreaContent data={data as unknown as AreaData} />);
    const names = data.compare.places.flatMap((item) => [item.name, item.detail ?? ""]).filter((name) => /[A-Za-z]/.test(name));
    const text = names.reduce((left, name) => left.replaceAll(name, ""), html.replace(/<bdi[^>]*>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/(?:p|a)>/g, "").replace(/<[^>]+>/g, " "));
    expect((text.match(/[A-Za-z]{3,}/g) ?? []).filter((word) => !["data", "dubai"].includes(word))).toEqual([]);
  });
});

describe("what helps to compare buildings", () => {
  const id = "apartment-1";
  const none = { count: 3, median: null, psf: null };
  const priced = (median: number) => ({ count: 20, median, psf: 1000, range: [median - 50_000, median + 50_000] as [number, number], size: 904 });
  const building = (name: string, home: Partial<ComparePlace["homes"][number]>, more: Partial<ComparePlace> = {}): ComparePlace => ({
    slug: name.toLowerCase(), name, detail: null, sales: 100, offPlan: 40, stock: null,
    homes: [{ id, home: "1-bed apartments", sales: 20, ready: none, offPlan: none, rent: null, yield: null, years: {}, ...home }], ...more,
  });
  const page = (places: ComparePlace[]) => renderToStaticMarkup(<CompareView compare={{ kind: "buildings", years: [], partial: null, places, listed: { charges: "2026-09-22", projects: "2026-12-01" } }} meta={null} />);
  const words = (html: string) => html.replace(/<[^>]+>/g, " ");
  const apex = building("Apex", { ready: priced(1_150_000), yield: 6.5, afterCharges: 5.23 }, { service: { rate: 17.5, year: 2026, type: "apartment" }, project: { state: "finished", finished: "2026-04" } });
  const bell = building("Bell", { ready: priced(860_000) });

  it("has the same range and size as the building's own sales", async () => {
    const { places } = (await compareData("en", "buildings")).compare;
    const own = await getBuildings();
    let ranges = 0, sizes = 0;
    for (const page of await getBuildingPages()) for (const home of page.homes) for (const [side, registration] of [["ready", "ready"], ["offPlan", "off-plan"]] as const) {
      const shown = places.find((item) => item.slug === page.slug)!.homes.find((item) => item.id === `${home.type}-${home.rooms}`)![side];
      expect(shown.range).toEqual(home.ranges[side]?.price);
      if (shown.range) ranges++;
      const alike = own.find((item) => item.slug === page.slug)!.sales.filter((sale) => sale.property_type === home.type && sale.rooms === home.rooms && sale.registration === registration);
      expect(shown.size).toBe(home.type === "apartment" && alike.length >= 10 ? medianOf(alike.map((sale) => sale.size_sqft)) : undefined);
      if (shown.size) sizes++;
    }
    expect(ranges).toBeGreaterThan(0);
    expect(sizes).toBeGreaterThan(0);
  });

  it("shows them, with the charge, the yield after it and the completion date", () => {
    const text = words(page([apex, bell]));
    for (const part of ["Usual range: AED\u00a01.1M – AED\u00a01.2M", "Usual size: 904 sq ft", "AED 17.5", "Per sq ft a year, 2026", "5.2% after service charges", "April 2026", "No clear official figure", "No clear official record", "list of 22 Sept 2026", "project register of 1 Dec 2026"]) expect(text).toContain(part);
  });

  it("leaves out the cards no building has a figure for, and a charge for another kind of home", () => {
    const villas = { ...bell, service: { rate: 4, year: 2026, type: "villa" } };
    for (const places of [[bell, building("Third", {})], [bell, villas]]) for (const part of ["Service charge", "Completion", "after service charges"]) expect(words(page(places))).not.toContain(part);
  });

  it("says when a building is planned to be finished, and never that it's late", () => {
    expect(completion({ state: "building", progress: 45, planned: "2028-03", past: false })).toMatchObject({ text: "March 2028", hint: "Planned date", more: ["45% complete"] });
    expect(completion({ state: "building", progress: 0, planned: "2026-03", past: true })).toMatchObject({ hint: "Planned date, which has passed", more: ["Less than 1% complete"] });
    expect(completion({ state: "building", progress: null, planned: null, past: false })).toMatchObject({ text: "Not finished", hint: "No date given" });
    expect(completion({ state: "finished", finished: null })).toMatchObject({ text: "Finished", hint: "No date given" });
  });

  it("starts with off-plan when it's asked for, or when only off-plan has prices", () => {
    const both = [building("A", { ready: priced(900_000), offPlan: priced(1_200_000) }), building("B", { ready: priced(800_000), offPlan: priced(1_300_000) })];
    expect(leadingStatus(both, id, "ready")).toBe("ready");
    expect(leadingStatus(both, id, "offPlan")).toBe("offPlan");
    expect(leadingStatus([bell], id, "offPlan")).toBe("ready");
    expect(findings(both, id, "offPlan")[0]).toMatch(/^Off-plan homes cost least in A/);
    const order = (html: string) => ["Ready price", "Off-plan price"].sort((a, b) => html.indexOf(`aria-label="${a}"`) - html.indexOf(`aria-label="${b}"`));
    expect(order(page(both))).toEqual(["Ready price", "Off-plan price"]);
    expect(order(page([building("C", { offPlan: priced(1_000_000) }), building("D", { offPlan: priced(1_100_000) })]))).toEqual(["Off-plan price", "Ready price"]);
  });

  it("is in Arabic too", () => {
    setLanguage("ar");
    const html = page([{ ...apex, name: "أ" }, { ...bell, name: "ب", project: { state: "building", progress: 45, planned: "2026-03", past: true } }]);
    const figures = html.slice(html.indexOf('id="figures-heading"'), html.indexOf('id="pages-heading"')).replace(/^[^>]*>/, "").replace(/<[^>]*(>|$)/g, " ").replaceAll("1-bed apartments", "");
    expect(figures).toContain("النطاق المعتاد");
    expect(figures).not.toMatch(/[A-Za-z]/);
  });
});
