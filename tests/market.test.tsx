import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { withDuckDb } from "../data/duckdb";
import { countMarket } from "../data/market";
import { renderPage } from "../data/renderPage";
import type { MarketFigures, MarketMonth } from "../server/market";
import { readAreaRoute } from "../web/src/areaRoute";
import { MarketView } from "../web/src/components/MarketView";
import { setLanguage } from "../web/src/language";
import { against, billions, byYear, monthsFor, mortgageShare, offPlanShare, readHomes, yearLine } from "../web/src/market";

afterEach(() => setLanguage("en"));

/** 1,000 sales a month in 2025 and 600 in 2026, to November. */
const market: MarketMonth[] = [2025, 2026].flatMap((year) => Array.from({ length: year === 2025 ? 12 : 11 }, (_, i) => {
  const sales = year === 2025 ? 1000 : 600;
  return { month: `${year}-${String(i + 1).padStart(2, "0")}`, sales, offPlan: sales / 2, value: sales * 2_000_000, mortgaged: year === 2025 ? 100 : 120 };
}));

/** Villas are a tenth of the sales, and all of those that are ready have a mortgage. */
const villas = market.map((month) => ({ ...month, sales: month.sales / 10, offPlan: month.offPlan / 10, value: month.value / 10, mortgaged: month.offPlan / 10 }));
const figures: MarketFigures = { apartments: market.map((month, i) => ({ month: month.month, sales: month.sales - villas[i]!.sales, offPlan: month.offPlan - villas[i]!.offPlan, value: month.value - villas[i]!.value, mortgaged: month.mortgaged - villas[i]!.mortgaged })), villas };

describe("counting the market", () => {
  it("matches a mortgage to a sale of the same home on the same day, once", async () => {
    const dir = mkdtempSync(join(tmpdir(), "market-"));
    try {
      const columns = ["transaction_id", "trans_group_en", "procedure_name_en", "instance_date", "area_name_en", "procedure_area", "project_name_en", "building_name_en"];
      const row = (id: string, kind: string, procedure: string, day: string, size: string, building = "Tower A") => [id, kind, procedure, day, "Marsa Dubai", size, "", building].map((cell) => `"${cell}"`).join(",");
      const raw = join(dir, "raw.csv"), history = join(dir, "history.parquet");
      writeFileSync(raw, [columns.join(","),
        row("s1", "Sales", "Sell", "2026-10-05", "70.10"), row("m1", "Mortgages", "Mortgage Registration", "2026-10-05", "70.10"),
        // Two equal homes on one day, but only one loan.
        row("s2", "Sales", "Sell", "2026-10-06", "50.00"), row("s3", "Sales", "Sell", "2026-10-06", "50.00"), row("m2", "Mortgages", "Delayed Mortgage", "2026-10-06", "50.00"),
        // Another day, another building, and a change to an old loan.
        row("s4", "Sales", "Sell", "2026-10-07", "60.00"), row("m3", "Mortgages", "Mortgage Registration", "2026-10-08", "60.00"), row("m4", "Mortgages", "Mortgage Registration", "2026-10-07", "60.00", "Tower B"), row("m5", "Mortgages", "Modify Mortgage", "2026-10-07", "60.00"),
        // Off-plan, and a sale at an unusually low price.
        row("s5", "Sales", "Sell - Pre registration", "2026-11-01", "80.00"), row("m6", "Mortgages", "Mortgage Registration", "2026-11-01", "80.00"),
        row("s6", "Sales", "Sell", "2026-11-02", "90.00"), row("m7", "Mortgages", "Mortgage Registration", "2026-11-02", "90.00"),
      ].join("\n"));
      await withDuckDb(async (db) => {
        const sale = (id: string, day: string, registration = "ready", type = "apartment") => `('${id}', '${day}', '${registration}', 1000000, '${type}')`;
        await db.run(`COPY (SELECT * FROM (VALUES ${[sale("s1", "2026-10-05"), sale("s2", "2026-10-06"), sale("s3", "2026-10-06", "ready", "villa"), sale("s4", "2026-10-07"), sale("s5", "2026-11-01", "off-plan"), sale("s6", "2026-11-02")].join(", ")}) t(transaction_id, instance_date, registration, price_aed, property_type)) TO '${history}' (FORMAT PARQUET)`);
      });
      expect(await countMarket(raw, history, ["s6"])).toEqual({
        apartments: [{ month: "2026-10", sales: 3, offPlan: 0, value: 3_000_000, mortgaged: 2 }, { month: "2026-11", sales: 1, offPlan: 1, value: 1_000_000, mortgaged: 0 }],
        // A month without any still has its row, so the two lists line up.
        villas: [{ month: "2026-10", sales: 1, offPlan: 0, value: 1_000_000, mortgaged: 0 }, { month: "2026-11", sales: 0, offPlan: 0, value: 0, mortgaged: 0 }],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the sums on the market page", () => {
  it("adds up years, and takes mortgages as a share of ready homes", () => {
    const [first, second] = byYear(market);
    expect(first).toMatchObject({ key: "2025", sales: 12_000 });
    expect(second).toMatchObject({ key: "2026", sales: 6_600 });
    expect(offPlanShare(second!)).toBe(50);
    expect(mortgageShare(second!)).toBe(40);
    expect(mortgageShare({ sales: 5, offPlan: 5, value: 1, mortgaged: 0 })).toBe(0);
  });

  it("adds apartments and villas up to all homes", () => {
    expect(monthsFor(figures, "all")).toEqual(market.map((month) => expect.objectContaining(month)));
    expect(monthsFor(figures, "villas").at(-1)).toMatchObject({ month: "2026-11", sales: 60, mortgaged: 30 });
  });

  it("reads the kind of home from the address", () => {
    expect(["", "#homes=villas", "#homes=apartments", "#homes=castles"].map(readHomes)).toEqual(["all", "villas", "apartments", "all"]);
  });

  it("names the homes in the sentence", () => {
    expect(yearLine(villas, "villas")).toContain("660 villas and townhouses were sold: 40% fewer");
    setLanguage("ar");
    expect(yearLine(villas, "villas")).toContain("عدد الفلل ومنازل التاون هاوس المبيعة 660");
  });

  it("compares a part year with the same months only", () => {
    expect(yearLine(market)).toBe("From January 2026 to November 2026, 6,600 homes were sold: 40% fewer than in the same months a year earlier.");
    expect(yearLine(market.slice(0, 13))).toBeNull(); // January
    expect(yearLine(market.slice(0, 12))).toBeNull(); // nothing before it
  });

  it("says fewer, more or about the same", () => {
    expect(against(600, 1000, "2025-11", "count")).toBe("40% fewer than in November 2025");
    expect(against(600, 1000, "2025-11", "value")).toBe("40% less than in November 2025");
    expect(against(1100, 1000, "2025-11", "count")).toBe("10% more than in November 2025");
    expect(against(1001, 1000, "2025-11", "count")).toBe("About the same as in November 2025");
    expect(billions(18_000_000_000)).toBe("AED 18B");
  });
});

describe("the market page", () => {
  it("has an address in each language", () => {
    expect(readAreaRoute("/market")).toEqual({ section: "market", language: "en", slug: null });
    expect(readAreaRoute("/ar/market")).toEqual({ section: "market", language: "ar", slug: null });
    expect(readAreaRoute("/marketing")).toBeNull();
  });

  it("shows the newest month beside the same month a year earlier", async () => {
    const html = await renderPage(<MarketView market={figures} meta={null} />);
    for (const text of ["November 2026", ">600<", "40% fewer than in November 2025", "AED 1.2B", ">50%<", ">40%<", "20% in November 2025", "an estimate", "not a forecast", "All homes", "Villas and townhouses"]) expect(html).toContain(text);
  });

  it("is in Arabic too", async () => {
    setLanguage("ar");
    const html = await renderPage(<MarketView market={figures} meta={null} />);
    const main = html.slice(html.indexOf('id="main"'), html.indexOf("</main>")).replace(/<[^>]+>/g, " ");
    expect(main.slice(main.indexOf(">") + 1)).not.toMatch(/[A-Za-z]{2,}/);
    expect(html).toContain("1.2 مليار درهم");
  });

  it("says so when there are no figures", () => {
    expect(renderToStaticMarkup(<MarketView market={null} meta={null} />)).toContain("sample data");
  });
});
