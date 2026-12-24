import initSqlJs from "sql.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { historySql } from "../data/d1History";
import { ask } from "../server/ask";
import { demoPlan } from "../server/demoPlanner";
import { buildHistory, partialYear, writeHistoryAnswer, type History, type HistorySale } from "../server/history";
import { query } from "../server/db";
import type { QueryPlan } from "../server/plan";

const sale = (date: string, price: number, extra: Partial<HistorySale> = {}): HistorySale => ({
  instance_date: date, area_name_en: "Business Bay", master_project: "Business Bay", project_name: "Tower", property_type: "apartment",
  rooms: "1", registration: "ready", price_aed: price, price_per_sqft: price / 1000, ...extra,
});

const plan = (extra: Partial<QueryPlan> = {}): QueryPlan => ({
  status: "ok", unsupportedReason: "", areas: ["Business Bay"], communities: [], propertyType: "any", rooms: "any", registration: "any",
  dateFrom: "2020-01", dateTo: "2026-11", metric: "median_price", groupBy: "year", ...extra,
});

describe("buildHistory", () => {
  it("works out medians for each place, filter and year", () => {
    const history = buildHistory([
      sale("2020-02-01", 1_000_000), sale("2020-05-01", 3_000_000), sale("2020-09-01", 1_200_000, { registration: "off-plan" }),
      sale("2021-01-01", 2_000_000, { area_name_en: "Marsa Dubai", rooms: "2" }),
    ]);
    expect(history["area:Business Bay"]!["any|any|any"]).toEqual({ "2020": [3, 1_200_000, 1200] });
    expect(history["area:Business Bay"]!["apartment|1|ready"]).toEqual({ "2020": [2, 2_000_000, 2000] });
    expect(history["area:Business Bay"]!["any|2|any"]).toBeUndefined();
    expect(history.all!["any|any|any"]!["2021"]).toEqual([1, 2_000_000, 2000]);
  });

  it("counts a community by master project, or by project name", () => {
    const history = buildHistory([sale("2020-02-01", 1_000_000, { master_project: "DMCC Master Community" })]);
    expect(history["community:JLT"]!["any|any|any"]).toEqual({ "2020": [1, 1_000_000, 1000] });
  });
});

describe("writeHistoryAnswer", () => {
  const point = (year: string, count: number, value: number | null) => ({ year, count, value });
  const history = (extra: Partial<History>): History => ({ measure: "sales", metric: "median_price", lines: [], partial: partialYear("2026-11"), readyOnly: false, ...extra });

  it("keeps ready and off-plan apart and names the part year", () => {
    const { headline, details } = writeHistoryAnswer(plan(), history({ lines: [
      { label: "Ready", points: [point("2020", 50, 1_000_000), point("2026", 60, 1_500_000)] },
      { label: "Off-plan", points: [point("2020", 4, null), point("2026", 3, null)] },
    ] }), ["Business Bay"]);
    expect(headline).toBe("The median price for ready properties in Business Bay went from AED 1M in 2020 to AED 1.5M in 2026 (Jan–Nov), up 50%.");
    expect(details[0]).toContain("too few sales of off-plan properties in Business Bay");
  });

  it("doesn't lead with an empty line", () => {
    const { headline } = writeHistoryAnswer(plan(), history({ lines: [
      { label: "Ready", points: [point("2020", 2, null)] },
      { label: "Off-plan", points: [point("2020", 40, 900_000)] },
    ] }), ["Business Bay"]);
    expect(headline).toContain("off-plan properties in Business Bay in 2020 was AED 900K");
  });

  it("never compares a part year of sales with a full year", () => {
    const { headline } = writeHistoryAnswer(plan({ metric: "count" }), history({ metric: "count", lines: [
      { label: "Sales", points: [point("2024", 100, 100), point("2025", 150, 150), point("2026", 90, 90)] },
    ] }), ["Business Bay"]);
    expect(headline).toBe("Sales of properties in Business Bay went from 100 in 2024 to 150 in 2025, up 50%. There were 90 in 2026 (Jan–Nov).");
  });
});

describe("yearly answers (sample data)", () => {
  it("matches a direct query", async () => {
    const result = await ask("Dubai Marina 1-bed ready apartments year by year");
    expect(result.plan.groupBy).toBe("year");
    const direct = await query<{ price: number }>(
      "SELECT price_aed AS price FROM sales WHERE area_name_en = ? AND property_type = 'apartment' AND rooms = '1' AND registration = 'ready' AND instance_date LIKE '2025%' ORDER BY price_aed",
      ["Dubai Marina"],
    );
    const middle = (direct.length - 1) / 2;
    const median = Math.round((direct[Math.floor(middle)]!.price + direct[Math.ceil(middle)]!.price) / 2);
    expect(result.history!.lines[0]!.points.find((p) => p.year === "2025")).toEqual({ year: "2025", count: direct.length, value: median });
  });

  it("adds the yearly figures to a normal answer", async () => {
    const result = await ask("2-bed apartments in JVC");
    expect(result.summary!.count).toBeGreaterThan(0);
    expect(result.history!.lines.map((line) => line.label)).toEqual(["Ready", "Off-plan"]);
    expect(result.history!.lines[0]!.points.map((p) => p.year)).toEqual(["2024", "2025", "2026"]);
  });

  it("reads yearly wording without taking 'annual rent' for a sales question", () => {
    expect(demoPlan("Business Bay prices over the years").groupBy).toBe("year");
    expect(demoPlan("annual rent in JVC")).toMatchObject({ rentals: "rent", groupBy: "none" });
  });
});

describe("the D1 file", () => {
  it("replaces the table, and is safe to load twice", async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    const sql = historySql({ "area:Me'Aisem First": { "any|any|any": { "2020": [1, 2, 3] } } });
    db.run(sql);
    db.run(sql);
    expect(db.exec("SELECT place, data FROM price_history")[0]!.values).toEqual([["area:Me'Aisem First", '{"any|any|any":{"2020":[1,2,3]}}']]);
  });
});

describe("periods, with 12 months of sales and history from 2015", () => {
  const metadata = {
    sourceLabel: "DLD data", attribution: "", dateFrom: "2025-12-01", dateTo: "2026-11-30", latestDate: "2026-11-30",
    areas: ["Business Bay"], kept: 1, historyFrom: "2015" as string | undefined,
  };
  const load = async (question: string, historyFrom: string | undefined = "2015") => {
    vi.resetModules();
    vi.stubGlobal("__DLD_METADATA__", { ...metadata, historyFrom });
    const { validatePlan } = await import("../server/plan");
    const planner = await import("../server/demoPlanner");
    return validatePlan(planner.demoPlan(question));
  };
  beforeEach(() => { vi.stubEnv("DATA_MODE", "dld"); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

  it.each([
    ["How have Business Bay prices changed since 2020?", "year", "2020-01", "2026-11"],
    ["Business Bay prices in 2022", "year", "2022-01", "2022-12"],
    ["Business Bay prices last year", "year", "2025-01", "2025-12"],
    ["Business Bay prices over the last five years", "year", "2021-01", "2026-11"],
    ["Business Bay prices year by year", "year", "2015-01", "2026-11"],
    ["Business Bay prices since 2010", "year", "2015-01", "2026-11"],
    ["Business Bay prices", "none", "2025-12", "2026-11"],
    ["Business Bay prices month by month", "month", "2025-12", "2026-11"],
    ["Business Bay prices this year", "none", "2026-01", "2026-11"],
    ["Business Bay prices in March 2022", "none", "2025-12", "2026-11"],
  ])("%s", async (question, groupBy, dateFrom, dateTo) => {
    expect((await load(question)).plan).toMatchObject({ groupBy, dateFrom, dateTo });
  });

  it("falls back to the monthly data when there is no history", async () => {
    const { plan: checked } = await load("Business Bay prices since 2020", "");
    expect(checked).toMatchObject({ dateFrom: "2025-12", dateTo: "2026-11", groupBy: "none" });
  });
});
