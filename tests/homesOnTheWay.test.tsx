import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { buildCompletions, buildHomesOnTheWay, type CityCompletions, type OnTheWayFigures, type RegisteredProject, type WaitingSale } from "../server/homesOnTheWay";
import { stateOf } from "../data/projects";
import { busiestYear, CompletionsCard } from "../web/src/components/CompletionsCard";
import { endRows, launchRows, OnTheWayCard } from "../web/src/components/OnTheWayCard";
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

describe("with the project register", () => {
  const register = (projects: Record<string, Partial<RegisteredProject>>) => ({ asOf: "2026-12-01", projects: new Map(Object.entries(projects).map(([name, own]) => [name, { state: "building" as const, progress: 10, planned: null, ...own }])) });
  const official = (all: WaitingSale[], projects: Parameters<typeof register>[0]) => buildHomesOnTheWay(all, new Map(), "2026-11", () => null, register(projects))["area:Marsa Dubai"];

  it("goes by the official status, not by sales, and leaves out stopped projects", () => {
    const all = [...sales(30, "2025-05-01", "Tower A"), ...sales(5, "2026-02-01", "Tower A", "ready"), ...sales(40, "2025-05-01", "Tower B"), ...sales(50, "2025-05-01", "Tower C"), ...sales(20, "2025-05-01", "Tower D")];
    expect(official(all, { "tower a": {}, "tower b": { state: "finished" }, "tower c": { state: "stopped" } })).toMatchObject({ sales: 50, projects: 2 });
  });

  it("gives progress and planned end dates, and never rounds up to finished", () => {
    const all = [...sales(40, "2025-05-01", "A"), ...sales(30, "2025-05-01", "B"), ...sales(20, "2025-05-01", "C"), ...sales(10, "2025-05-01", "D")];
    const found = official(all, { a: { progress: 99.9, planned: "2026-11-30" }, b: { progress: 0.04, planned: "2026-12-31" }, c: { progress: 30, planned: "2028-01-01" } })!;
    expect(found.top.map(({ progress, planned }) => [progress, planned])).toEqual([[99, "2026-11"], [0, "2026-12"], [30, "2028-01"], [null, null]]);
    expect(found.planned).toEqual({ asOf: "2026-12-01", registered: 3, middle: 30, ends: [{ year: "past", sales: 40 }, { year: 2026, sales: 30 }, { year: 2028, sales: 20 }, { year: "none", sales: 10 }] });
  });

  it("rounds the median to the nearest percent", () => {
    const all = ["A", "B", "C", "D"].flatMap((name) => sales(10, "2025-05-01", name));
    expect(official(all, { a: { progress: 10 }, b: { progress: 26.4 }, c: { progress: 27.06 }, d: { progress: 90 } })!.planned!.middle).toBe(27);
  });

  it("knows the official statuses and stops at a new one", () => {
    expect(["FINISHED", "ACTIVE", "NOT_STARTED", "FRIEZED", "CANCELLED"].map(stateOf)).toEqual(["finished", "building", "building", "stopped", "stopped"]);
    expect(() => stateOf("SOMETHING")).toThrow("new status");
  });
});

describe("the card", () => {
  const figures: OnTheWayFigures = { sales: 2345, projects: 12, rented: 6789, planned: null, launches: [2016, 2019, 2022, 2025, 2026].map((year) => ({ year, sales: 469 })), top: [{ name: "Tower A", sales: 900, launch: 2025, progress: 42, planned: "2027-05", page: "tower-a" }, { name: "Tower B", sales: 1, launch: 2026, progress: null, planned: null, page: null }] };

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

  const planned = { asOf: "2026-12-01", registered: 11, middle: 27, ends: [{ year: "past" as const, sales: 5 }, { year: 2027, sales: 4 }, { year: 2030, sales: 3 }, { year: 2032, sales: 2 }, { year: "none" as const, sales: 1 }] };

  it("puts far years in one row, before projects without a date", () => {
    expect(endRows(planned)).toEqual([{ label: "Date has passed", sales: 5 }, { label: "2027", sales: 4 }, { label: "2030 or later", sales: 5 }, { label: "No date given", sales: 1 }]);
    expect(endRows({ ...planned, ends: [{ year: 2031, sales: 3 }] })).toEqual([{ label: "2030 or later", sales: 3 }]);
  });

  it("shows official progress, planned end and the source", () => {
    const html = renderToStaticMarkup(<OnTheWayCard figures={{ ...figures, planned }} wait={3.3} />);
    for (const text of ["Median construction progress: 27%.", "Based on 11 of 12 projects with official data.", "42% complete", "Planned end: May 2027", "https://data.dubai/en/l/467654", "1 Dec 2026", "Date has passed"]) expect(html).toContain(text);
    expect(html).not.toMatch(/5 ready sales|null|NaN|late\b/);
    // Nothing about missing projects when all of them are in the register.
    expect(renderToStaticMarkup(<OnTheWayCard figures={{ ...figures, planned: { ...planned, registered: 12 } }} wait={3.3} />)).not.toMatch(/Based on|aren.{1,6}t in the register/);
  });

  it("says when a project's planned date has passed", () => {
    const at = (end: string) => renderToStaticMarkup(<OnTheWayCard figures={{ ...figures, planned, top: [{ ...figures.top[0]!, planned: end }] }} wait={3.3} />);
    expect(at("2025-12")).toContain("Planned end: Dec 2025 (date has passed)");
    expect(at("2026-11")).toContain("(date has passed)");
    for (const end of ["2026-12", "2027-05"]) expect(at(end)).not.toContain("(date has passed)");
  });

  it.each([null, planned])("leaves no English in Arabic apart from names", (planned) => {
    setLanguage("ar");
    const html = renderToStaticMarkup(<OnTheWayCard figures={{ ...figures, planned }} wait={3.3} />);
    expect(html.replace(/<bdi>[^<]*<\/bdi>/g, "").replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });
});

describe("off-plan sales in unfinished projects across Dubai", () => {
  const register = { asOf: "2026-12-01", projects: new Map<string, RegisteredProject>([
    ["a", { state: "building", progress: 80, planned: "2026-12-31" }], ["b", { state: "building", progress: 20, planned: "2027-06-30" }], ["c", { state: "building", progress: 10, planned: "2027-09-30" }],
    ["d", { state: "finished", progress: 100, planned: "2027-01-01" }], ["e", { state: "building", progress: 50, planned: "2025-01-01" }],
  ]) };
  const of = (type: "apartment" | "villa", list: WaitingSale[]) => list.map((sale) => ({ ...sale, property_type: type }));
  const all = [...of("apartment", [...sales(6, "2026-01-01", "A"), ...sales(8, "2026-01-01", "B"), ...sales(9, "2026-01-01", "C"), ...sales(50, "2026-01-01", "D"), ...sales(3, "2026-01-01", "E", "off-plan", { area_name_en: "Business Bay" })]), ...of("villa", sales(2, "2026-01-01", "B"))];
  const found = buildCompletions(all, new Map(), "2026-11", register)!;

  it("counts sales and projects by year, for each kind of home", () => {
    expect(found.all).toMatchObject({ sales: 28, projects: 4, planned: { ends: [{ year: "past", sales: 3 }, { year: 2026, sales: 6 }, { year: 2027, sales: 19 }] }, projectEnds: [{ year: "past", sales: 1 }, { year: 2026, sales: 1 }, { year: 2027, sales: 2 }] });
    expect([found.apartments.sales, found.villas.sales, found.villas.projects]).toEqual([26, 2, 1]);
    expect(buildCompletions(all, new Map(), "2026-11", null)).toBeNull();
  });

  it("names the year with the most, not dates that have passed", () => {
    expect(busiestYear(found.all)).toEqual({ year: 2027, sales: 19, projects: 2 });
    expect(busiestYear(found.villas)).toBeNull();
  });

  const card = (figures: CityCompletions) => renderToStaticMarkup(<CompletionsCard figures={figures} title="Off-plan sales in unfinished projects" />);
  it("shows each year with its projects, the source and what isn't counted", () => {
    for (const text of ["in 4 projects", "planned for 2027: 19 sales in 2 projects", ">Dec 2026<", "6 sales · 1 project<", "19 sales · 2 projects", "Date has passed", "https://data.dubai/en/l/467654", "1 Dec 2026"]) expect(card(found.all)).toContain(text);
    expect(card(found.all)).not.toMatch(/null|NaN|undefined|\blate\b/);
  });

  it("leaves no English in Arabic", () => {
    setLanguage("ar");
    expect(renderToStaticMarkup(<CompletionsCard figures={found.all} title="" />).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });
});
