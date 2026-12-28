import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { listHomes } from "../data/buildingHomes";
import { rows, withDuckDb } from "../data/duckdb";
import { areaHomes, type AllAreaHomes, type AreaHomes } from "../server/areaHomes";
import type { AreaHomesFigures } from "../server/homeCounts";
import { AreaHomesCard } from "../web/src/components/AreaHomesCard";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const area: AreaHomes = { now: [100, 300, 200, 0, 0, 0, 0], building: [0, 80, 40, 0, 0, 0, 0], projects: 3, settled: 500, sold: 36, rented: 400 };
const all = (own: Partial<AreaHomes> = {}): AllAreaHomes => ({ asOf: "2026-12-25", dubai: { settled: 1000, sold: 68 }, places: { "area:A": { ...area, ...own } } });

describe("an area's homes", () => {
  it("has the counts and the sales per 100 apartments", () => {
    expect(areaHomes("area:A", all())).toMatchObject({ projects: 3, per100: 7.2, sold: 36, dubai: 6.8 });
    expect(areaHomes("area:A", all({ settled: 499 }))?.per100).toBeNull();
  });

  it("is left out for small places, and where the lists miss many homes", () => {
    expect(areaHomes("area:B", all())).toBeNull();
    expect(areaHomes("area:A", all({ now: [0, 300, 0, 0, 0, 0, 0], rented: null }))).toBeNull();
    expect(areaHomes("area:A", all({ rented: 601 }))).toBeNull();
    expect(areaHomes("area:A", all({ rented: null }))).not.toBeNull();
  });
});

describe("the official lists", () => {
  it("leave out homes that were never built, and staff housing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "homes-"));
    try {
      const head = "area_name_en,master_project_en,project_name_en,project_id,property_sub_type_en,rooms_en,is_registered\n";
      const unit = (project: string, registered: number, rooms = "1 B/R") => `A,,P,${project},Flat,${rooms},${registered}`;
      // 1 is finished and partly registered, 2 finished but not registered yet, 3 unfinished, and the last three have no project.
      await writeFile(join(dir, "units.csv"), head + [unit("1", 1), unit("1", 0), unit("2", 0), unit("3", 0), unit("3", 1), unit("", 1), unit("", 0), unit("", 1, "Single Room")].join("\n"));
      await writeFile(join(dir, "buildings.csv"), `${head}A,,,,Villa,3 bed rooms+hall,\nA,,,,Building,,1\n`);
      await writeFile(join(dir, "projects.csv"), "project_id,project_status\n1,FINISHED\n2,FINISHED\n3,ACTIVE\n");
      const found = await withDuckDb(async (db) => {
        await listHomes(db, join(dir, "units.csv"), join(dir, "buildings.csv"), join(dir, "projects.csv"));
        return rows(db, "SELECT kind, coalesce(id, 0)::INT AS id, beds, sum(n)::INT AS n FROM listed GROUP BY ALL ORDER BY kind, id");
      });
      expect(found.map(({ kind, id, beds, n }) => [kind, id, beds, n])).toEqual([["Flat", 0, 1, 1], ["Flat", 1, 1, 1], ["Flat", 2, 1, 1], ["Flat", 3, 1, 2], ["Single Room", 0, 6, 1], ["Villa", 0, 3, 1]]);
    } finally { await rm(dir, { recursive: true }); }
  });
});

describe("the card", () => {
  const figures = areaHomes("area:A", all())!;
  const card = (homes: AreaHomesFigures, selling: number | null = null) => renderToStaticMarkup(<AreaHomesCard homes={homes} selling={selling} />);

  it("shows homes now, homes being built and the sales rate", () => {
    const html = card(figures);
    for (const text of [">600<", ">120<", "In 3 projects", ">7.2<", "From 36 sales across 500 apartments", "they&#x27;d add 20% to the homes here now", "Across Dubai it&#x27;s 6.8", "Studio", "470193", "459613", "467654", "Each home counts once"]) expect(html).toContain(text);
    expect(html).not.toMatch(/3 bed|supply pressure|undefined|NaN/);
  });

  it("says what the unfinished homes would add, where there are enough homes to compare", () => {
    const building = (count: number): AreaHomesFigures["building"] => [0, count, 0, 0, 0, 0, 0];
    expect(card({ ...figures, building: building(5) })).toContain("add under 1%");
    expect(card({ ...figures, building: building(1500) })).toContain("add 2.5 times");
    expect(card({ ...figures, now: building(300) })).not.toContain("If all are finished");
  });

  it("explains a different number of projects in the section on homes on the way", () => {
    expect(card(figures, 4)).toContain("its total is different: 4.");
    for (const same of [3, null]) expect(card(figures, same)).not.toContain("total is different");
  });

  it("copes with nothing being built and no sales rate", () => {
    const html = card({ ...figures, building: [0, 0, 0, 0, 0, 0, 0], projects: 0, per100: null });
    expect(html).toContain("No unfinished project here");
    expect(html).not.toContain("per 100");
  });

  it("leaves no English in Arabic", () => {
    setLanguage("ar");
    expect(card(figures).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
    for (const projects of [0, 1, 3]) expect(card({ ...figures, projects, now: [1, 1, 1, 1, 1, 1, 1] }, 9).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });
});
