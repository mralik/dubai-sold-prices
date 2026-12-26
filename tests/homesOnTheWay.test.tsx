import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { buildHomesOnTheWay, type OnTheWayFigures, type WaitingSale } from "../server/homesOnTheWay";
import { launchRows, OnTheWayCard } from "../web/src/components/OnTheWayCard";
import { setLanguage } from "../web/src/language";

afterEach(() => { setLanguage("en"); });

const sales = (count: number, date: string, project: string, registration: "ready" | "off-plan" = "off-plan", more: Partial<WaitingSale> = {}): WaitingSale[] =>
  Array.from({ length: count }, () => ({ instance_date: date, area_name_en: "Marsa Dubai", master_project: "", project_name: project, registration, ...more }));
const build = (all: WaitingSale[], rents: [string, string[]][] = []) => buildHomesOnTheWay(all, new Map(rents), "2026-11", () => 500);
const five = (date: string) => Array.from({ length: 5 }, () => date);

describe("homes on the way", () => {
  it("counts off-plan sales until the project is sold or rented as finished", () => {
    const waiting = [...sales(30, "2024-05-01", "Tower A"), ...sales(10, "2026-01-01", "Tower A"), ...sales(25, "2025-03-01", "Tower B")];
    expect(build(waiting)["area:Marsa Dubai"]).toMatchObject({ sales: 65, projects: 2, rented: 500, launches: [{ year: 2024, sales: 40 }, { year: 2025, sales: 25 }] });
    expect(build([...waiting, ...sales(5, "2026-02-01", "tower a ", "ready")])["area:Marsa Dubai"]!.sales).toBe(25);
    expect(build([...waiting, ...sales(4, "2026-02-01", "Tower A", "ready")])["area:Marsa Dubai"]!.sales).toBe(65);
    expect(build(waiting, [["tower a", five("2026-06-01")]])["area:Marsa Dubai"]!.sales).toBe(25);
    // Rents and ready sales from before the launch belong to something older.
    expect(build([...waiting, ...sales(5, "2020-02-01", "Tower A", "ready")], [["tower a", five("2020-06-01")]])["area:Marsa Dubai"]!.sales).toBe(65);
  });

  it("leaves out projects that may have stopped, and small numbers", () => {
    expect(build(sales(50, "2024-11-30", "Quiet Tower"))).toEqual({});
    expect(build(sales(50, "2024-12-01", "Slow Tower"))["area:Marsa Dubai"]!.sales).toBe(50);
    expect(build(sales(19, "2026-01-01", "Small Tower"))).toEqual({});
    expect(build(sales(50, "2026-01-01", "-"))).toEqual({});
  });

  it("counts a community's homes under both of its names", () => {
    const found = build(sales(30, "2026-01-01", "Lake Tower", "off-plan", { area_name_en: "Al Thanyah Fifth", master_project: "DMCC Master Community" }));
    expect(Object.keys(found)).toEqual(["area:Al Thanyah Fifth", "community:JLT"]);
  });
});

describe("the card", () => {
  const figures: OnTheWayFigures = { sales: 2345, projects: 12, rented: 6789, launches: [2016, 2019, 2022, 2025, 2026].map((year) => ({ year, sales: 469 })), top: [{ name: "Tower A", sales: 900, launch: 2025, page: "tower-a" }, { name: "Tower B", sales: 1, launch: 2026, page: null }] };

  it("puts old launches in one row", () => {
    expect(launchRows(figures.launches)).toEqual([{ label: "Before 2022", sales: 938 }, { label: "2022", sales: 469 }, { label: "2025", sales: 469 }, { label: "2026", sales: 469 }]);
  });

  it("shows the figure, its scale and links", () => {
    const html = renderToStaticMarkup(<OnTheWayCard figures={figures} wait={3.3} />);
    for (const text of ["2,345", "in 12 projects", "6,789 yearly rent contracts", "about 3.3 years", 'href="/buildings/tower-a"', "1 sale, since 2026"]) expect(html).toContain(text);
    const bare = renderToStaticMarkup(<OnTheWayCard figures={{ ...figures, projects: 1, rented: null }} wait={null} />);
    expect(bare).toContain("in 1 project that");
    expect(bare).not.toMatch(/For scale|years from first sale|null|NaN/);
  });

  it("leaves no English in Arabic apart from names", () => {
    setLanguage("ar");
    const html = renderToStaticMarkup(<OnTheWayCard figures={figures} wait={3.3} />);
    expect(html.replace(/<bdi>[^<]*<\/bdi>/g, "").replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });
});
