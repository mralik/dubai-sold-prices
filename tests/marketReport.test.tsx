import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { buildReport, type ReportSale } from "../data/reports";
import type { MarketMonth } from "../server/market";
import { reportMonths, reportSlug, reportsData, type Report } from "../server/reports";
import { metaFor } from "../web/src/areaMeta";
import { readAreaRoute, reportsPath } from "../web/src/areaRoute";
import { MarketReportListView, MarketReportView } from "../web/src/components/MarketReportView";
import { MarketView } from "../web/src/components/MarketView";
import { setLanguage } from "../web/src/language";
import { headline, reportCard, yearTotals } from "../web/src/marketReport";

afterEach(() => setLanguage("en"));

const sales = (count: number, month: string, area_name_en: string, project_name: string, more: Partial<ReportSale> = {}): ReportSale[] =>
  Array.from({ length: count }, (_, i) => ({ instance_date: `${month}-${String((i % 28) + 1).padStart(2, "0")}`, area_name_en, project_name, property_type: "apartment", rooms: "1", registration: "off-plan", price_per_sqft: 1000, ...more }));

describe("working out a month", () => {
  const all = [
    ...sales(50, "2026-10", "Rising", "Old Tower"), ...sales(50, "2026-11", "Rising", "Old Tower"), ...sales(100, "2026-11", "Rising", "NEW TOWER"), ...sales(20, "2026-11", "Rising", "New Tower", { registration: "ready" }),
    ...sales(200, "2026-10", "Falling", "One"), ...sales(60, "2026-11", "Falling", "One"),
    ...sales(110, "2026-10", "Steady", "Unspecified project"), ...sales(120, "2026-11", "Steady", "Unspecified project"),
    // Doubled, but with too few sales to mean much.
    ...sales(10, "2026-10", "Small", "Two"), ...sales(40, "2026-11", "Small", "Two"),
  ];
  const report = buildReport(all, "2026-11");

  it("ranks the areas and compares them with the month before", () => {
    expect(report.busiest.map(({ area, sales: now, before }) => [area, now, before])).toEqual([["Rising", 170, 50], ["Steady", 120, 110], ["Falling", 60, 200], ["Small", 40, 10]]);
    expect(report.areas).toBe(4);
  });
  it("lists only big changes, with the project behind them", () => {
    expect(report.more).toEqual([{ area: "Rising", sales: 170, before: 50, cause: { project: "New Tower", sales: 120, before: 0 } }]);
    expect(report.fewer).toEqual([{ area: "Falling", sales: 60, before: 200, cause: { project: "One", sales: 60, before: 200 } }]);
  });
  it("counts one project under different capitals, and none without a name", () => {
    expect(report.projects.map((row) => [row.project, row.sales, row.offPlan])).toEqual([["New Tower", 120, 100], ["One", 60, 60], ["Old Tower", 50, 50], ["Two", 40, 40]]);
  });
  it("doesn't change when later months arrive", () => {
    expect(buildReport([...all, ...sales(500, "2026-12", "Rising", "NEW TOWER", { registration: "ready", price_per_sqft: 3000 })], "2026-11")).toEqual(report);
  });
  it("adds up the year in December only", () => {
    expect(report.year).toBeNull();
    expect(buildReport([...all, ...sales(5, "2025-03", "Steady", "Three"), ...sales(1, "2026-12", "Steady", "Three")], "2026-12").year![0]).toEqual({ area: "Falling", sales: 260, before: 0 });
  });
});

/** 1,000 sales a month in 2025 and 600 in 2026. */
const months = (to: number): MarketMonth[] => [2025, 2026].flatMap((year) => Array.from({ length: year === 2025 ? 12 : to }, (_, i) => {
  const count = year === 2025 ? 1000 : 600;
  return { month: `${year}-${String(i + 1).padStart(2, "0")}`, sales: count, offPlan: count / 2, value: count * 2_000_000, mortgaged: 120 };
}));
const none = (list: MarketMonth[]) => list.map(({ month }) => ({ month, sales: 0, offPlan: 0, value: 0, mortgaged: 0 }));
const trend = [["2020-1", 0], ["2025-4", 50], ["2026-3", 45], ["2026-4", 41]].map(([quarter, change]) => ({ quarter: String(quarter), change: Number(change), sales: 500 }));
const place = (name: string, page: string | null = null) => ({ name, subtitle: null, page });
const reportFor = (month: string, words: { area: string; other: string; project: string }): Report => {
  const list = months(Number(month.slice(5)));
  return {
    month, slug: reportSlug(month), asOf: "2027-01-04", areas: 80, market: { apartments: list, villas: none(list) }, prices: { apartments: trend, villas: [] },
    busiest: [{ ...place(words.area, "jvc"), sales: 300, before: 200, cause: null }],
    more: [{ ...place(words.area, "jvc"), sales: 300, before: 200, cause: { ...place(words.project), sales: 90, before: 10 } }],
    fewer: [{ ...place(words.other), sales: 60, before: 200, cause: null }],
    projects: [{ ...place(words.project, "tower"), subtitle: words.area, sales: 90, offPlan: 90 }, { ...place(words.other), subtitle: words.area, sales: 80, offPlan: 60 }],
    year: month.endsWith("-12") ? [{ ...place(words.area, "jvc"), sales: 3000, before: 2000, cause: null }] : null,
    previous: null, next: { month: "2027-01", slug: "january-2027" }, picture: "/cards/en/reports/x.jpg",
  };
};
const ENGLISH = { area: "JVC", other: "Majan", project: "Sample Tower" };
const text = (html: string) => html.replace(/<style.*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("the report page", () => {
  it("writes its sentences from the figures", () => {
    const report = reportFor("2026-11", ENGLISH);
    expect(headline(report.market)).toBe("600 homes were sold in November 2026, for AED 1.2B in total. That's 40% fewer than in November 2025, and about the same as in October 2026.");
    const page = text(renderToStaticMarkup(<MarketReportView report={report} meta={null} />));
    expect(page).toContain("Figures from the official records of 4 Jan 2027.");
    expect(page).toContain("From January 2026 to November 2026, 6,600 homes were sold: 40% fewer");
    expect(page).toContain("Mostly Sample Tower , from 10 to 90".replace(" ,", ","));
    expect(page).toContain("75% off-plan");
    expect(page).toContain("Q4 2026 is not a full quarter yet at the end of November 2026.");
    expect(page).toContain("not a forecast");
    expect(page).not.toContain("The whole of");
  });
  it("adds the full year in December, when the quarter is complete", () => {
    const report = reportFor("2026-12", ENGLISH);
    expect(yearTotals(report.market)).toMatchObject({ now: { sales: 7200 }, before: { sales: 12000 } });
    const page = text(renderToStaticMarkup(<MarketReportView report={report} meta={null} />));
    expect(page).toContain("The whole of 2026");
    expect(page).not.toContain("not a full quarter");
  });
  it("is all in Arabic on the Arabic page", () => {
    setLanguage("ar");
    const report = reportFor("2026-12", { area: "مجان", other: "ليوان", project: "برج" });
    for (const page of [<MarketReportView report={report} meta={null} />, <MarketReportListView reports={[{ month: report.month, slug: report.slug, market: report.market }]} meta={null} />]) {
      const main = /<main.*<\/main>/s.exec(renderToStaticMarkup(page))?.[0] ?? "";
      expect(main).toContain("ديسمبر 2026");
      expect(text(main).match(/[A-Za-z]{2,}/g)).toBeNull();
    }
    expect(reportCard(report).alt).not.toMatch(/[A-Za-z]/);
    expect(metaFor({ report, meta: {} as never }).title).toContain("تقرير سوق العقارات في دبي");
  });
  it("has an address and a title for each month", () => {
    expect(reportSlug("2026-12")).toBe("december-2026");
    expect(reportsPath("december-2026", "ar")).toBe("/ar/reports/december-2026");
    expect(readAreaRoute("/ar/reports/december-2026")).toEqual({ section: "reports", language: "ar", slug: "december-2026" });
    expect(readAreaRoute("/reports")).toEqual({ section: "reports", language: "en", slug: null });
    expect(metaFor({ report: reportFor("2026-12", ENGLISH), meta: {} as never }).title).toBe("Dubai property market report, December 2026 · Sold in Dubai");
  });
});

describe("before the first report", () => {
  it("has no report and no link to one", async () => {
    // The sample data covers no full market.
    expect(reportMonths()).toEqual([]);
    expect(await reportsData("november-2026", "en")).toBeNull();
    expect(renderToStaticMarkup(<MarketView market={null} meta={null} />)).not.toContain("/reports");
  });
});
