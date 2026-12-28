import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import initSqlJs from "sql.js";
import { describe, expect, it } from "vitest";
import { rentSql } from "../data/d1Rents";
import { rows, withDuckDb } from "../data/duckdb";
import { newestRentGlob } from "../data/rawFiles";
import { computeRentFigures, createTable } from "../data/rentFigures";
import { importRents } from "../data/rentImporter";
import { ask } from "../server/ask";
import "../server/db";
import { demoPlan } from "../server/demoPlanner";
import { validatePlan } from "../server/plan";
import { grossYield } from "../server/rents";
import { generateRents, generateSales } from "../server/sampleData";

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  return Math.round((sorted[Math.floor(middle)]! + sorted[Math.ceil(middle)]!) / 2);
};

describe("grossYield", () => {
  const rent = [50, 70_000, 100, 700];
  const sale = [40, 1_000_000, 700, 1429];
  it("divides the rent by the price", () => expect(grossYield(rent, sale)).toEqual({ value: 7 }));
  it("needs 10 contracts and 10 sales", () => {
    expect(grossYield([9], sale)).toEqual({ gap: "few_contracts" });
    expect(grossYield(rent, [9])).toEqual({ gap: "few_sales" });
    expect(grossYield(undefined, undefined)).toEqual({ gap: "few_contracts" });
  });
  it("refuses homes that aren't alike", () => {
    expect(grossYield([50, 160_000, 100, 1600], sale)).toEqual({ gap: "different_homes" });
    // The sizes are close, but the yield per sq ft is far from the yield.
    expect(grossYield([21, 625_000, 160, 3300], [10, 6_185_000, 3000, 2320])).toEqual({ gap: "different_homes" });
  });
});

describe("the rent importer", () => {
  const base = {
    contract_id: "C1", line_number: "1", no_of_prop: "1", contract_start_date: "2026-03-01", contract_end_date: "2027-02-28", annual_amount: "70000.00", actual_area: "70", area_name_en: "Marsa Dubai",
    master_project_en: "", project_name_en: "PRINCESS TOWER", ejari_bus_property_type_en: "Unit", ejari_property_type_en: "Flat", ejari_property_sub_type_en: "1bed room+Hall", contract_reg_type_en: "New",
    property_usage_en: "Residential", load_timestamp: "2026-12-23T15:12:50.000Z",
  };
  const contracts: Partial<typeof base>[] = [
    {}, { contract_reg_type_en: "Renew", ejari_property_sub_type_en: "10 bed rooms+hall", ejari_property_type_en: "Villa" }, { ejari_property_sub_type_en: "Studio", ejari_property_type_en: "Studio" },
    { property_usage_en: "Commercial" }, { ejari_bus_property_type_en: "Virtual Unit" }, { ejari_property_type_en: "Labor Camps" }, { no_of_prop: "6" }, { contract_end_date: "" },
    { contract_start_date: "2012-03-01", contract_end_date: "2013-02-28" }, { contract_start_date: "2026-12-02", contract_end_date: "2027-12-01" }, { contract_end_date: "2026-05-31" },
    { ejari_property_sub_type_en: "Room in labor Camp" }, { annual_amount: "700" }, { contract_id: "C0" },
  ];

  it("keeps whole homes on one-year contracts and counts every row it drops", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rents-"));
    const list = contracts.map((extra, i) => ({ ...base, contract_id: `C${i}`, ...extra }));
    const csv = [Object.keys(base).join(","), ...list.map((row) => Object.values(row).map((value) => `"${value}"`).join(","))].join("\n");
    await writeFile(join(dir, "in.csv"), csv);
    const result = await importRents(join(dir, "in.csv"), join(dir, "out.parquet"));
    expect(result).toMatchObject({ total: 14, kept: 3, to: "2026-11", exportedOn: "2026-12-23" });
    expect(result.dropped).toMatchObject({ not_residential: 1, shared_space: 1, not_a_home: 1, several_homes: 1, invalid_date: 1, before_range: 1, after_range: 1, not_one_year: 1, unsupported_rooms: 1, unlikely_rent: 1, duplicate: 1 });
    const kept = await withDuckDb((db) => rows(db, `SELECT type, rooms, kind, rent, size FROM read_parquet('${join(dir, "out.parquet")}') ORDER BY rooms`));
    expect(kept.map((row) => [row.type, row.rooms, row.kind])).toEqual([["apartment", "1", "new"], ["villa", "5+", "renewed"], ["apartment", "studio", "new"]]);
    expect(kept[0]).toMatchObject({ rent: 70000, size: 753.47 });
    expect(JSON.parse(await readFile(join(dir, "out.parquet.meta.json"), "utf8"))).toEqual(result);
    expect((await importRents(join(dir, "in.csv"), join(dir, "out.parquet"), "2026-02").catch((error: Error) => error.message))).toContain("No usable rent contracts");
  });

  it("stops when the export's columns change", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rents-"));
    await writeFile(join(dir, "in.csv"), "contract_id,annual\nC1,5\n");
    await expect(importRents(join(dir, "in.csv"), join(dir, "out.parquet"))).rejects.toThrow("Missing columns");
  });

  it("finds the newest export", () => {
    const files = ["rent_contracts_2026-12-23_15-24-09_0001.csv", "rent_contracts_2025-01-01_00-00-00_0001.csv", "transactions_2027-01-01_00-00-00_0001.csv"];
    expect(newestRentGlob("/raw", files)).toBe("/raw/rent_contracts_2026-12-23_15-24-09_*.csv");
    expect(newestRentGlob("/raw", files.slice(2))).toBeNull();
  });
});

describe("computeRentFigures", () => {
  it("files contracts under their area, community and project", async () => {
    const contract = { start_date: "2026-03-01", area: "Al Thanyah Fifth", master: "DMCC Master Community", project: "LAKE VIEW", type: "apartment", rooms: "1", kind: "new", size: 700 };
    const text = { area: "VARCHAR", master: "VARCHAR", project: "VARCHAR", type: "VARCHAR", rooms: "VARCHAR", size: "DOUBLE" };
    const figures = await withDuckDb(async (db) => {
      await createTable(db, "contracts", { ...text, start_date: "VARCHAR", kind: "VARCHAR", rent: "DOUBLE" }, Array.from({ length: 11 }, (_, i) => ({ ...contract, rent: 80_000 + i * 1000, start_date: i < 1 ? "2025-12-05" : contract.start_date })));
      await createTable(db, "ready_sales", { ...text, id: "VARCHAR", date: "VARCHAR", building: "VARCHAR", price: "DOUBLE" }, [{ ...contract, id: "1-11-2026-1", date: "2026-04-01", building: "Lake View", price: 1_000_000 }]);
      return computeRentFigures(db, { from: "2025-12", to: "2026-11" }, () => true);
    });
    expect(Object.keys(figures)).toEqual(["all", "area:Al Thanyah Fifth", "building:lake view|Al Thanyah Fifth", "community:JLT"]);
    const jlt = figures["community:JLT"]!;
    expect(jlt.rents["apartment|1|new"]).toEqual({ "2025": [1], "2026": [10, 85_500, 122, 700], recent: [11, 85_000, 121, 700, 82_500, 87_500] });
    expect(jlt.sales["any|any"]).toEqual({ "2026": [1], recent: [1] });
    expect(figures["building:lake view|Al Thanyah Fifth"]!.sales["apartment|1"]!.recent).toEqual([1]);
  });
});

describe("rent answers (sample data)", () => {
  const sales = generateSales();
  const contracts = generateRents(sales);
  const recent = (date: string) => date >= "2025-11-01";
  const isJvc = (row: { area: string; type: string; rooms: string }) => row.area === "Jumeirah Village Circle" && row.type === "apartment" && row.rooms === "1";

  it("match the contracts", async () => {
    const result = await ask("What's the rent for a 1-bed apartment in JVC?");
    const fresh = contracts.filter((row) => isJvc(row) && row.kind === "new" && recent(row.start_date)).map((row) => row.rent);
    expect(result.rent!.role).toBe("answer");
    expect(result.rent!.rows).toHaveLength(1);
    expect(result.rent!.rows[0]!.new).toMatchObject({ count: fresh.length, rent: median(fresh) });
    expect(result.answer!.headline).toContain(`AED ${median(fresh).toLocaleString("en-US")}, from ${fresh.length} new contracts.`);
    expect(result.history!.lines.map((line) => line.label)).toEqual(["New contracts", "Renewed contracts"]);
    expect(result.summary).toBeNull();
  });

  it("work out a yield from new rents and ready sales only", async () => {
    const result = await ask("Rental yield for 1-bed apartments in JVC");
    const rent = median(contracts.filter((row) => isJvc(row) && row.kind === "new" && recent(row.start_date)).map((row) => row.rent));
    const price = median(sales.filter((row) => row.area_name_en === "Jumeirah Village Circle" && row.property_type === "apartment" && row.rooms === "1" && row.registration === "ready" && recent(row.instance_date)).map((row) => row.price_aed));
    expect(result.rent!.rows[0]!.yield).toBeCloseTo((rent / price) * 100, 1);
    expect(result.answer!.details.at(-1)).toContain("Gross means before service charges");
    expect(result.history!.measure).toBe("yield");
  });

  it("compare places, and follow the years", async () => {
    const compared = await ask("Compare rents in Dubai Marina and JVC for 1-bed apartments");
    expect(compared.answer!.headline).toMatch(/^Rents for 1-bedroom apartments are \d+% higher in Dubai Marina than in /);
    const trend = await ask("How have rents changed in Business Bay since 2024?");
    expect(trend.answer!.headline).toMatch(/went from AED [\d,]+ in 2024 to AED [\d,]+ in 2026 \(Jan–Oct\)/);
    const oneYear = await ask("2-bed rent in Business Bay in 2025");
    expect(oneYear.answer!.headline).toContain("in 2025 was AED");
    expect(oneYear.rent!.period).toBe("2025");
  });

  it("show rents beside a sales answer, but not for off-plan or the whole city", async () => {
    const sale = await ask("What did 1-bed apartments in JVC sell for?");
    expect(sale.summary!.count).toBeGreaterThan(0);
    expect(sale.rent).toMatchObject({ role: "extra" });
    expect(sale.rent!.rows[0]!.yield).toBeGreaterThan(0);
    expect((await ask("Off-plan apartments in JVC")).rent).toBeNull();
    expect((await ask("Median apartment price this year")).rent).toBeNull();
    const both = await ask("1-bed sale price and rent in JVC");
    expect(both.plan.rentals).toBeUndefined();
    expect(both.rent!.rows).toHaveLength(1);
    expect(both.warnings).toEqual([]);
  });

  it("never give a yield for the whole city", async () => {
    expect((await ask("Rental yield in Dubai")).unsupported).toContain("Add a place");
    expect((await ask("Median rent in Dubai")).rent!.rows.every((row) => row.yield === null)).toBe(true);
  });

  it("say when a period or word can't be used", async () => {
    expect((await ask("Rent in JVC last 3 months")).warnings[0]).toContain("Rents are worked out for 12 months or for whole years");
    expect((await ask("Furnished 1-bed rent in JVC")).warnings[0]).toContain("Furnished");
    expect((await ask("Rent in JVC and price in Dubai Marina")).warnings).toContain("This answer is about rents only. Ask about sale prices separately.");
    expect((await ask("Rental yield in JVC since 2024")).suggestions).toHaveLength(3);
    expect((await ask("How much is the rent a month for a studio in JLT?")).answer!.details[0]).toContain("a month");
  });
});

describe("reading rent questions", () => {
  it.each([
    ["Off-plan rent in JVC", "Off-plan homes can't be rented"],
    ["Net rental yield in JVC", "repairs, empty months and other costs"],
    ["Airbnb rental in JVC", "not short stays"],
    ["Bed space for rent in JVC", "whole homes"],
    ["How much can my landlord increase the rent in JVC?", "rental index"],
    ["Rent under AED 1,500 per sq ft in JVC", "yearly or monthly rent for the whole home"],
    ["Office rent in Business Bay", "only covers homes"],
    ["Will rents go up in JVC?", "not predict"],
  ])("%s", (question, reason) => {
    expect(demoPlan(question)).toMatchObject({ status: "unsupported", unsupportedReason: expect.stringContaining(reason) });
  });

  it("keeps a sales question a sales question", () => {
    expect(demoPlan("What did 1-bed apartments in JVC sell for?").rentals).toBeUndefined();
    expect(demoPlan("Prices and rents in JVC").rentals).toBeUndefined();
  });

  it("starts yearly rents where the data starts", () => {
    const { plan, warnings } = validatePlan(demoPlan("JVC rents since 2019"));
    expect(plan).toMatchObject({ dateFrom: "2024-01", dateTo: "2026-10", groupBy: "year" });
    expect(warnings).toEqual(["Yearly rents start in 2024."]);
  });
});

describe("the D1 file", () => {
  it("replaces the table, and is safe to load twice", async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    const data = { rents: { "any|any|new": { recent: [12, 70_000, 100, 700, 60_000, 80_000] } }, sales: {} };
    const sql = rentSql({ "area:Me'Aisem First": data, all: data });
    db.exec(sql);
    db.exec(sql);
    const [result] = db.exec("SELECT place, data FROM rent_figures ORDER BY place");
    expect(result!.values).toEqual([["all", JSON.stringify(data)], ["area:Me'Aisem First", JSON.stringify(data)]]);
  });
});
