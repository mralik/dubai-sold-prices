import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { buildingSql, splitParts } from "../data/d1Buildings";
import { historySql } from "../data/d1History";
import { ask } from "../server/ask";
import { groupByBuilding, normalizeName, saleBuildings, tidyName, type BuildingIndex } from "../server/buildings";
import { query } from "../server/db";
import type { SaleRecord } from "../server/sampleData";
import initSqlJs from "sql.js";

const sale = (id: string, building: string, project: string, extra: Partial<SaleRecord> = {}): SaleRecord & { building_name: string } => ({
  transaction_id: id, instance_date: "2026-05-01", area_name_en: "Marsa Dubai", master_project: "Dubai Marina", project_name: project, building_name: building,
  property_type: "apartment", rooms: "1", registration: "ready", size_sqft: 800, price_aed: 1_000_000, price_per_sqft: 1250, ...extra,
});

describe("building names", () => {
  it("gives a sale its building and its project", () => {
    const names = (building: string, project: string) => saleBuildings(sale("1", building, project)).map(({ name }) => name);
    expect(names("Forte T1", "FORTE")).toEqual(["FORTE", "Forte T1"]);
    expect(names("PRINCESS TOWER", "Princess Tower")).toEqual(["Princess Tower"]);
    expect(names("The Residence at Marina Gate 2", "THE RESIDENCES AT MARINA GATE 2")).toHaveLength(1);
    expect(names("Building A", "Palm Central")).toEqual(["Palm Central", "Palm Central Building A"]);
    expect(names("U-02", "Unspecified project")).toEqual([]);
    expect(names("", "Lunaya")).toEqual(["Lunaya"]);
  });

  it("tidies and normalises names", () => {
    expect(tidyName("THE RESIDENCES AT MARINA GATE 2")).toBe("The Residences at Marina Gate 2");
    expect(tidyName("MAG 5 BOULEVARD")).toBe("MAG 5 Boulevard");
    expect(tidyName("Azizi Venice 13 ? Building B")).toBe("Azizi Venice 13 – Building B");
    expect(normalizeName("The Address – Dubai Opera")).toBe("address dubai opera");
  });

  it("keeps older sales out of the recent list, but not out of the names", () => {
    const { index, sales, all } = groupByBuilding([sale("1", "A Tower", "A Tower"), sale("2", "Old Tower", "Old Tower", { instance_date: "2019-01-01" })], "2025-12");
    expect(index.map(([name]) => name).sort()).toEqual(["A Tower", "Old Tower"]);
    expect(Object.keys(sales)).toEqual(["a tower|Marsa Dubai"]);
    expect(all.get("old tower|Marsa Dubai")).toHaveLength(1);
  });
});

describe("building answers (sample data)", () => {
  it("match a direct query", async () => {
    const result = await ask("1-bed apartments in Business Sample Tower 3");
    const [direct] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM sales WHERE project_name = ? AND rooms = '1' AND property_type = 'apartment'", ["Business Sample Tower 3"]);
    expect(direct!.n).toBeGreaterThan(0);
    expect(result.summary?.count).toBe(direct!.n);
    expect(result.placeLabels).toEqual(["Business Sample Tower 3 (Business Bay)"]);
    expect(result.warnings).toEqual([]);
    expect(result.history!.lines[0]!.points).toHaveLength(3);
    expect(result.records[0]).not.toHaveProperty("building_keys");
  });

  it("compare a building with its own area without counting a sale twice", async () => {
    const result = await ask("Compare Business Sample Tower 3 with Business Bay");
    const [area] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM sales WHERE area_name_en = 'Business Bay'");
    expect(result.areas.map((a) => a.area)).toEqual(["Business Sample Tower 3 (Business Bay)", "Business Bay"]);
    expect(result.areas[1]!.count).toBe(area!.n);
    expect(result.summary!.count).toBe(area!.n);
    expect(result.areas[0]!.count).toBeLessThan(area!.n);
  });

  it("ask which one when a name is in several areas, and the offered questions work", async () => {
    const result = await ask("studios in Dubai Sample Tower 2");
    expect(result.unsupported).toContain("matches more than one building");
    expect(result.suggestions!.length).toBeGreaterThan(1);
    const next = await ask(result.suggestions![0]!);
    expect(next.unsupported).toBeNull();
    expect(next.plan.buildings).toHaveLength(1);
  });

  it("offer the right name for a misspelled one, in Arabic too, and never guess", async () => {
    const result = await ask("1-bed apartments in Business Smaple Tower 3");
    expect(result).toMatchObject({ unsupported: "I don't recognise 'Business Smaple Tower 3' yet.", suggestions: ["1-bed apartments in Business Sample Tower 3"], summary: null });
    expect(result.suggestionsRelated).toBeUndefined();
    expect((await ask(result.suggestions![0]!)).placeLabels).toEqual(["Business Sample Tower 3 (Business Bay)"]);
    const arabic = await ask("سعر Business Smaple Tower 3", "ar");
    expect(arabic.unsupported).toBe("لا أعرف «Business Smaple Tower 3» بعد.");
    expect(arabic.suggestions).toEqual(["سعر Business Sample Tower 3"]);
  });
});

describe("reading building names", () => {
  const index: BuildingIndex = [
    ["Princess Tower", "Marsa Dubai"], ["Cayan Tower", "Marsa Dubai"], ["Studio One", "Marsa Dubai"], ["Waterfront", "Marsa Dubai"],
    ["The Residences at Marina Gate 1", "Marsa Dubai"], ["The Residences at Marina Gate 2", "Marsa Dubai"],
    ["Forte", "Burj Khalifa"], ["Forte T1", "Burj Khalifa"], ["Forte 1", "Burj Khalifa"], ["Burj Khalifa", "Burj Khalifa"], ["Bloom Heights", "Al Barsha South Fourth"],
    ["Creek Bay", "Marsa Dubai"], ["Creek Bay Tower A", "Marsa Dubai"],
  ];
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATA_MODE", "dld");
    vi.stubGlobal("__BUILDING_INDEX__", index);
    vi.stubGlobal("__DLD_METADATA__", { sourceLabel: "", attribution: "", dateFrom: "2025-12-01", dateTo: "2026-11-30", latestDate: "2026-11-30", areas: ["Marsa Dubai", "Burj Khalifa", "Al Barsha South Fourth"], kept: 1, historyFrom: "2015" });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });
  const read = async (question: string) => (await import("../server/demoPlanner")).demoPlan(question);

  it.each([
    ["2-bed in Princess Tower", ["princess tower|Marsa Dubai"], [], "2"],
    ["Princess Tower in Dubai Marina", ["princess tower|Marsa Dubai"], [], "any"],
    ["Compare Princess Tower with Dubai Marina", ["princess tower|Marsa Dubai"], ["Marsa Dubai"], "any"],
    ["Compare Cayan and Princess Tower", ["cayan tower|Marsa Dubai", "princess tower|Marsa Dubai"], [], "any"],
    ["Marina Gate 1", ["residence at marina gate 1|Marsa Dubai"], [], "any"],
    ["Studio One 1-bed", ["studio one|Marsa Dubai"], [], "1"],
    ["Forte 1 bed", ["forte|Burj Khalifa"], [], "1"],
    ["Creek Bay 2 bed", ["creek bay|Marsa Dubai"], [], "2"],
    ["Burj Khalifa 2 bed", undefined, ["Burj Khalifa"], "2"],
    ["Burj Khalifa tower 2 bed", ["burj khalifa|Burj Khalifa"], [], "2"],
    ["Waterfront apartments in JVC", undefined, ["Al Barsha South Fourth"], "any"],
  ])("%s", async (question, buildings, areas, rooms) => {
    const plan = await read(question);
    expect(plan.status).toBe("ok");
    expect(plan.buildings).toEqual(buildings);
    expect(plan.areas).toEqual(areas);
    expect(plan.rooms).toBe(rooms);
  });

  it("asks instead of guessing", async () => {
    expect((await read("Marina Gate")).unsupportedReason).toContain("more than one building");
    expect((await read("Narnia Heights")).unsupportedReason).toContain("I don't recognise 'Narnia Heights'");
    expect(await read("rent in Princess Tower")).toMatchObject({ status: "ok", rentals: "rent" });
  });

  it.each([
    ["Princes Towr 1 bed", "Princes Towr", ["Princess Tower 1 bed"]],
    ["Princes Towr in Dubai Marina", "Princes Towr", ["Princess Tower in Dubai Marina"]],
    ["Compare Princes Towr and Cayan Tower", "Princes Towr", ["Compare Princess Tower and Cayan Tower"]],
    ["Marina Gtae 1", "Marina Gtae 1", ["The Residences at Marina Gate 1"]],
    ["rent in Princesss", "Princesss", ["rent in Princess Tower"]],
    ["Blom Heights", "Blom Heights", ["Bloom Heights"]],
  ])("finds the name close to %s", async (question, typed, questions) => {
    expect((await import("../server/demoPlanner")).similarBuildings(question)).toEqual({ typed, questions });
  });

  it("offers nothing for ordinary words, other places or names it knows", async () => {
    const { similarBuildings } = await import("../server/demoPlanner");
    // "Marina Gtae 3" has the wrong number, and Princess Tower isn't in JVC.
    for (const question of ["Narnia Heights", "month", "fort", "price report for flats", "Marina Gtae 3", "Princes Towr in JVC", "Princess Tower", "sea view homes in Dubai Marina", "asdfgh"]) {
      expect(similarBuildings(question), question).toBeNull();
    }
  });
});

describe("the D1 file", () => {
  it("splits long lists without losing a sale", () => {
    const list = Array.from({ length: 500 }, (_, i) => `sale ${i}`);
    const parts = splitParts(list, 1000);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.flat()).toEqual(list);
  });

  it("can be loaded in any order, and twice", async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    const { sales } = groupByBuilding([sale("1", "Queen's Tower", "Queen's Tower")], "2025-12");
    const buildings = buildingSql({ sales, history: { "queen s tower|Marsa Dubai": { "any|any|any": { "2026": [1, 2, 3] } } } }).sql;
    const places = historySql({ all: {} });
    for (const sql of [buildings, places, buildings, places]) db.run(sql);
    expect(db.exec("SELECT building, part FROM building_sales")[0]!.values).toEqual([["queen s tower|Marsa Dubai", 0]]);
    expect(db.exec("SELECT place FROM price_history ORDER BY place")[0]!.values).toEqual([["all"], ["building:queen s tower|Marsa Dubai"]]);
  });
});
