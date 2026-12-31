// Offices and shops: what counts as one, which sales are left out, and when an area gets a page.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { emptyMonths, importCommercial } from "../data/commercialImporter";
import { packCommercial, unpackCommercial, type CommercialKind, type CommercialSale } from "../server/commercial";
import { findLeftOut } from "../server/commercialLeftOut";
import { buildCommercial } from "../server/commercialPages";
import { classify } from "../server/propertyClassification";

const root = mkdtempSync(join(tmpdir(), "commercial-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("the official classes", () => {
  it.each([
    ["Residential", "Unit", "Flat", "residential", "apartment"], ["Residential", "Unit", "Stacked Townhouses", "residential", "apartment"], ["Residential", "Villa", "", "residential", "villa"], ["Residential", "Building", "", "residential", "residential-building"],
    ["Commercial", "Unit", "Office", "commercial", "office"], ["Commercial", "Unit", "Shop", "commercial", "shop"], ["Commercial", "Unit", "Show Rooms", "commercial", "showroom"], ["Storage", "Unit", "Warehouse", "commercial", "warehouse"], ["Industrial", "Unit", "Workshop", "commercial", "workshop"],
    ["Commercial", "Building", "", "commercial", "commercial-building"], ["Commercial", "Villa", "", "commercial", "commercial-villa"],
    ["Residential", "Land", "", "land", "residential-land"], ["Commercial", "Land", "", "land", "commercial-land"], ["Residential / Commercial", "Land", "", "land", "mixed-use-land"], ["أخرى", "Land", "", "land", "other-land"],
    ["Hospitality", "Unit", "Hotel Apartment", "hospitality", "hotel-apartment"], ["Hospitality", "Unit", "Hotel Rooms", "hospitality", "hotel-room"],
  ])("%s / %s / %s is %s, %s", (usage, type, subType, category, kind) => {
    expect(classify({ usage, type, subType })).toEqual({ category, kind });
    expect(classify({ usage: ` ${usage.toUpperCase()} `, type: type.toLowerCase(), subType })).toEqual({ category, kind });
  });

  it("never turns an unknown class into a home or an office", () => {
    for (const official of [{ usage: "Residential", type: "Unit", subType: "Igloo" }, { usage: "Commercial", type: "Unit", subType: "Kiosk" }, { usage: "", type: "Unit", subType: "Office" }, { usage: "", type: "", subType: "" }, { usage: "Moon", type: "Land", subType: "" }]) {
      expect(classify(official), JSON.stringify(official)).toEqual({ category: "unknown", kind: "unknown" });
    }
  });
});

let next = 0;
const sale = (over: Partial<CommercialSale> = {}): CommercialSale => {
  const base = { transaction_id: String(++next), instance_date: "2026-05-10", kind: "office" as CommercialKind, area_name_en: "Business Bay", master_project: "", project_name: "Tower A", building_name: "Tower A", registration: "ready" as const, size_sqft: 1000, price_per_sqft: 2000, leftOut: null, ...over };
  return { price_aed: Math.round(base.size_sqft * base.price_per_sqft), ...base };
};
const many = (count: number, over: (i: number) => Partial<CommercialSale>) => Array.from({ length: count }, (_, i) => sale(over(i)));

describe("sales that are listed but not counted", () => {
  const reasons = (sales: CommercialSale[]) => { const found = findLeftOut(sales, "2025-12"); return sales.map((item) => found.get(item.transaction_id) ?? null); };

  it("are small parts and prices that aren't market prices", () => {
    expect(reasons([sale({ size_sqft: 99.9 }), sale({ size_sqft: 100 }), sale({ price_per_sqft: 99 }), sale({ price_per_sqft: 100 })])).toEqual(["part", null, "nominal", null]);
  });

  it("are far below others in the same building, when it has 10 sales", () => {
    const usual = many(9, (i) => ({ price_per_sqft: 2000 + i }));
    expect(reasons([...usual, sale({ price_per_sqft: 500 })]).at(-1)).toBe("low");
    expect(reasons([...usual, sale({ price_per_sqft: 700 })]).at(-1)).toBeNull();
    expect(reasons([...usual.slice(1), sale({ price_per_sqft: 500 })]).at(-1)).toBeNull();
    // Off-plan and ready sales aren't compared with each other.
    expect(reasons([...usual, sale({ price_per_sqft: 500, registration: "off-plan" })]).at(-1)).toBeNull();
  });

  it("are many units registered together at one low price", () => {
    const block = many(12, (i) => ({ price_per_sqft: 732, size_sqft: 800 + i })), others = many(6, (i) => ({ price_per_sqft: 2300 + i * 40 }));
    expect(reasons([...block, ...others])).toEqual([...block.map(() => "block"), ...others.map(() => null)]);
    // One price for a whole new building is normal, and so is a block at the usual price.
    expect(reasons(block).every((reason) => reason === null)).toBe(true);
    expect(reasons([...many(12, () => ({ price_per_sqft: 2200 })), ...others]).every((reason) => reason === null)).toBe(true);
  });

  it("are compared with sales of their own time", () => {
    const old = many(12, (i) => ({ price_per_sqft: 500 + i, instance_date: "2019-03-01" })), recent = many(12, (i) => ({ price_per_sqft: 2000 + i }));
    expect(reasons([...old, ...recent]).every((reason) => reason === null)).toBe(true);
  });
});

const HEADER = "transaction_id,instance_date,trans_group_en,procedure_name_en,property_usage_en,property_type_en,property_sub_type_en,rooms_en,area_name_en,project_name_en,project_name_ar,building_name_en,building_name_ar,reg_type_en,procedure_area,actual_worth,master_project_en";
const line = (id: string, over: Record<string, string> = {}) => {
  const row: Record<string, string> = { transaction_id: id, instance_date: "2026-05-10", trans_group_en: "Sales", procedure_name_en: "Sell", property_usage_en: "Commercial", property_type_en: "Unit", property_sub_type_en: "Office", rooms_en: "Office", area_name_en: "Business Bay", project_name_en: "Tower A", project_name_ar: "برج أ", building_name_en: "Tower A", building_name_ar: "برج أ", reg_type_en: "Existing Properties", procedure_area: "100", actual_worth: "2000000", master_project_en: "", ...over };
  return HEADER.split(",").map((column) => row[column]).join(",");
};
const RANGE = { from: "2025-12", to: "2026-11", historyFrom: "2015" };
const read = (name: string, lines: string[]) => { const file = join(root, name); writeFileSync(file, [HEADER, ...lines].join("\n")); return importCommercial(file, RANGE); };

describe("reading the official export", () => {
  it("keeps office and shop sales, and counts every record it doesn't use", async () => {
    const { sales, arabic, report } = await read("a.csv", [
      line("1"), line("2", { property_sub_type_en: "Shop", reg_type_en: "Off-Plan Properties" }), line("3", { instance_date: "2019-02-01" }),
      line("4", { trans_group_en: "Mortgages" }), line("5", { trans_group_en: "Gifts" }), line("6", { actual_worth: "0" }), line("7", { procedure_area: "" }), line("8", { reg_type_en: "Rumour" }), line("1", { actual_worth: "1" }),
      // Homes, land, hotels and months that aren't complete are never read as offices or shops.
      line("9", { property_usage_en: "Residential", property_sub_type_en: "Flat" }), line("10", { property_type_en: "Land", property_sub_type_en: "" }), line("11", { property_usage_en: "Hospitality", property_sub_type_en: "Hotel Rooms" }), line("12", { instance_date: "2026-12-01" }),
    ]);
    expect(sales.map((item) => [item.transaction_id, item.kind, item.registration])).toEqual([["2", "shop", "off-plan"], ["1", "office", "ready"], ["3", "office", "ready"]]);
    expect(sales[1]).toMatchObject({ size_sqft: 1076.39, price_aed: 2_000_000, price_per_sqft: 1858.06 });
    expect(arabic).toEqual({ "Tower A": "برج أ" });
    expect(report.rejected).toEqual({ not_sale: 2, invalid_price: 1, invalid_size: 1, invalid_status: 1, duplicate: 1 });
    expect(report.read).toBe(report.kept + Object.values(report.rejected).reduce((sum, count) => sum + count, 0));
    expect(report.recent.office).toMatchObject({ counted: 1, ready: 1, offPlan: 0 });
  });

  it("warns about a class it doesn't know, and stops when offices and shops are gone", async () => {
    const { report } = await read("b.csv", [line("1"), line("2", { property_sub_type_en: "Kiosk" })]);
    expect(report.warnings.join("\n")).toContain("Commercial / Unit / Kiosk (1 sales in the 12 months)");
    await expect(read("c.csv", [line("1", { property_sub_type_en: "Bureau" })])).rejects.toThrow("no offices or shops");
  });

  it("notices a month with no sales at all, and one with only offices or only shops", async () => {
    const months = ["2025-12", ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`)];
    const all = (skip: (month: string, kind: string) => boolean) => months.flatMap((month) => ["Office", "Shop"].filter((kind) => !skip(month, kind)).map((kind) => line(`${month}-${kind}`, { instance_date: `${month}-10`, property_sub_type_en: kind })));
    const gaps = (sales: CommercialSale[]) => emptyMonths(sales, "2025-12", "2026-11");
    expect(gaps((await read("full.csv", all(() => false))).sales)).toEqual([]);
    const { report, sales } = await read("gap.csv", all((month, kind) => month === "2026-03" || (month === "2026-07" && kind === "Shop")));
    expect(Object.keys(report.byMonth)).toEqual(months);
    expect(report.byMonth["2026-03"]).toEqual({ office: 0, shop: 0 });
    expect(gaps(sales)).toEqual(["2026-03 (offices and shops)", "2026-07 (shops)"]);
    expect(report.warnings.join("\n")).toContain("2026-03 (0)");
    // The first and the last month count too.
    expect(gaps((await read("ends.csv", all((month) => month === "2025-12" || month === "2026-11"))).sales)).toEqual(["2025-12 (offices and shops)", "2026-11 (offices and shops)"]);
  });

  it("notices a gap in the earlier years too, in either kind", async () => {
    const months = Array.from({ length: 143 }, (_, i) => `${2015 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
    const every = (skip: string[]) => months.flatMap((month) => ["Office", "Shop"].filter((kind) => !skip.includes(`${month} ${kind}`)).map((kind) => line(`${month}-${kind}`, { instance_date: `${month}-10`, property_sub_type_en: kind })));
    const gaps = async (name: string, skip: string[]) => emptyMonths((await read(name, every(skip))).sales, "2015-01", "2026-11");
    expect(await gaps("years.csv", [])).toEqual([]);
    expect(await gaps("years-gap.csv", ["2015-01 Office", "2015-01 Shop", "2020-04 Shop", "2021-08 Office"])).toEqual(["2015-01 (offices and shops)", "2020-04 (shops)", "2021-08 (offices)"]);
  });

  it("packs and unpacks without a change", () => {
    const sales = [sale(), sale({ kind: "shop", registration: "off-plan", leftOut: "part", project_name: "" })];
    expect(unpackCommercial(packCommercial({ ...RANGE, arabic: {}, sales }))).toEqual(sales);
  });
});

describe("the pages", () => {
  const spread = (area: string, count: number, buildings: number, over: Partial<CommercialSale> = {}) => many(count, (i) => ({ area_name_en: area, project_name: `${area} ${i % buildings}`, building_name: `${area} ${i % buildings}`, price_per_sqft: 1000 + i * 10, ...over }));
  const sales = [...spread("Alpha", 24, 4), ...spread("Beta", 19, 4), ...spread("Gamma", 40, 2), ...spread("Alpha", 9, 3, { registration: "off-plan" }), sale({ area_name_en: "Alpha", size_sqft: 50, leftOut: "part" }), ...spread("Alpha", 3, 1, { kind: "shop" })];
  const built = buildCommercial(packCommercial({ ...RANGE, arabic: {}, sales }), new Map([["area:Alpha", { slug: "alpha", name: "Alpha", arabicName: "ألفا", fullName: null }]]));

  it("are only for areas with 20 counted sales in 3 projects", () => {
    expect(built.pages.office.map((page) => page.name)).toEqual(["Alpha"]);
    expect(built.pages.shop).toEqual([]);
    expect(built.overview.office.areas.map((row) => [row.name, Boolean(row.slug)])).toEqual([["Gamma", false], ["Alpha", true], ["Beta", false]]);
  });

  it("show a median from 10 sales, and never a zero", () => {
    const [page] = built.pages.office;
    expect(page).toMatchObject({ slug: "alpha", homes: "alpha", other: null, sales: 33, leftOut: 1 });
    expect(page!.ready).toMatchObject({ count: 24, psf: { median: 1115 } });
    expect(page!.offPlan).toMatchObject({ count: 9, psf: null, price: null });
  });

  it("add up: every sale is in the list of its area, and only counted sales are in a figure", () => {
    const file = built.files.office.get(built.places.office.find((place) => place.name === "Alpha")!.id)!;
    expect(file.sales).toHaveLength(34);
    expect(file.sales.filter((row) => row[10] === 1)).toHaveLength(1);
    expect(built.overview.office.sales).toBe(24 + 19 + 40 + 9);
    expect(built.overview.office.ready.count + built.overview.office.offPlan.count).toBe(built.overview.office.sales);
    expect(built.overview.shop).toMatchObject({ sales: 3, areas: [], otherSales: 3 });
  });
});
