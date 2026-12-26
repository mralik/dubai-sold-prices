import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { buildOffPlanHistory, readyIndex, type HistorySale, type OffPlanHistory } from "../server/offPlanHistory";
import { OffPlanCard, offPlanLines } from "../web/src/components/OffPlanCard";
import { FindView } from "../web/src/components/FindView";
import { setLanguage } from "../web/src/language";

afterEach(() => { setLanguage("en"); });

const sales = (count: number, date: string, project: string, registration: "ready" | "off-plan", psf: number, more: Partial<HistorySale> = {}): HistorySale[] =>
  Array.from({ length: count }, () => ({ instance_date: date, project_name: project, property_type: "apartment", rooms: "1", registration, size_sqft: 700, price_per_sqft: psf, ...more }));

/** Ready prices double in the first half of 2018 and then stay level. */
const market = [2016, 2017, 2018, 2019, 2020, 2021].flatMap((year) => ["03-01", "09-01"].flatMap((day) => sales(5, `${year}-${day}`, "Old Tower", "ready", year < 2018 ? 1000 : 2000)));
/** Projects sold off-plan in 2016 and handed over in the given year. */
const handed = (year: number, psf: number, count = 10, more: Partial<HistorySale> = {}) => Array.from({ length: count }, (_, i) => [
  ...sales(20, "2016-05-10", `New ${year} ${i}`, "off-plan", 1000),
  ...sales(5, `${year}-02-10`, `New ${year} ${i}`, "ready", psf, more),
]).flat();
const three = [...handed(2019, 1500), ...handed(2020, 900), ...handed(2021, 2100)];

describe("the off-plan history", () => {
  it("compares a project with itself, and with ready homes over the same time", () => {
    expect(readyIndex(market).get(2016 * 2)).toBe(1);
    expect(readyIndex(market).get(2021 * 2)).toBe(2);
    const history = buildOffPlanHistory([...market, ...three], "2015-01")!;
    expect(history.years.map(({ year, projects, change, ready, lower }) => [year, projects, change, ready, lower])).toEqual([[2019, 10, 50, 100, 0], [2020, 10, -10, 100, 100], [2021, 10, 110, 100, 0]]);
    expect(history).toMatchObject({ projects: 30, wait: 3.8 });
  });

  it("doesn't depend on the order of the sales", () => {
    const all = [...market, ...three];
    expect(buildOffPlanHistory([...all].reverse(), "2015-01")).toEqual(buildOffPlanHistory(all, "2015-01"));
  });

  it("leaves out what can't be compared", () => {
    const years = (more: HistorySale[]) => buildOffPlanHistory([...market, ...three, ...more], "2015-01")!.years.map((year) => year.year);
    expect(years(handed(2018, 1500, 9))).toEqual([2019, 2020, 2021]); // too few projects
    expect(years(handed(2018, 1500, 10, { size_sqft: 1400 }))).toEqual([2019, 2020, 2021]); // different homes
    expect(years(handed(2018, 1500))).toEqual([2018, 2019, 2020, 2021]);
    // Already on sale when the records start, so the launch price isn't known.
    expect(buildOffPlanHistory([...market, ...three], "2016-05")).toBeNull();
    expect(buildOffPlanHistory([], "2015-01")).toBeNull();
  });
});

describe("the card", () => {
  const year = (at: number, change: number, ready: number) => ({ year: at, projects: 20, cases: 40, change, ready, lower: change < 0 ? 80 : 10 });
  const history: OffPlanHistory = { years: [year(2020, -10, -33), year(2024, 30, 32), year(2025, 32, 31), year(2026, 15, 18)], projects: 437, wait: 3.3 };

  it("says what the years show, and only that", () => {
    expect(offPlanLines(history)).toEqual([
      "In 1 of 4 handover years, the usual price was lower after handover than off-plan.",
      "In the last 3 handover years, off-plan and ready homes moved within 3 points of each other. Most of the change came from the market, not from buying early.",
      "From the first sale to handover took about 3.3 years in the middle case.",
    ]);
    const apart = offPlanLines({ ...history, years: [year(2024, 30, 5), year(2025, 32, 1), year(2026, 15, 18)] });
    expect(apart[0]).toContain("In none of these 3");
    expect(apart.join(" ")).not.toContain("market");
  });

  it("shows every figure, and marks an unfinished year", () => {
    const html = renderToStaticMarkup(<OffPlanCard history={history} dataTo="2026-11" />);
    for (const text of ["−10%", "−33%", "+15%", "+18%", ">80%<", "2026 so far", "437 finished projects"]) expect(html).toContain(text);
    expect(renderToStaticMarkup(<OffPlanCard history={history} dataTo="2026-12" />)).not.toContain("so far");
  });

  it("is in Arabic, with losses still on the left", () => {
    setLanguage("ar");
    const html = renderToStaticMarkup(<OffPlanCard history={history} dataTo="2026-11" />);
    expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
    expect(html).toContain('dir="ltr"');
  });

  it("stays off the page until someone asks for off-plan", () => {
    expect(renderToStaticMarkup(<FindView places={[]} history={history} meta={null} />)).not.toContain("off-plan-history");
  });
});
