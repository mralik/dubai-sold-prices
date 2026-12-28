import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { newestBuildingsFile, newestUnitsCsvs, newestUnitsGlob } from "../data/rawFiles";
import { salesPer100 } from "../server/buildingHomes";
import { totalHomes, type HomeCounts, type HomesFigures } from "../server/homeCounts";
import { HomesCard } from "../web/src/components/HomesCard";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const none: HomeCounts["villas"] = [0, 0, 0, 0, 0, 0, 0];
const tower: HomeCounts = { apartments: [100, 60, 39, 0, 0, 1, 0], villas: none };
const done = (finished: string | null) => ({ state: "finished" as const, finished });

describe("sales per 100 homes", () => {
  it("is for settled buildings", () => {
    expect(totalHomes(tower)).toBe(200);
    expect(salesPer100(tower, done("2024-11"), 17, "2026-11")).toBe(8.5);
    expect(salesPer100(tower, done("2012-07"), 0, "2026-11")).toBe(0);
  });

  it("leaves out new, unfinished, undated, small and unusual ones", () => {
    expect(salesPer100(tower, done("2024-12"), 17, "2026-11")).toBeNull();
    expect(salesPer100(tower, { state: "building", progress: 50, planned: null, past: false }, 17, "2026-11")).toBeNull();
    expect(salesPer100(tower, done(null), 17, "2026-11")).toBeNull();
    expect(salesPer100(tower, null, 17, "2026-11")).toBeNull();
    expect(salesPer100({ apartments: [49, 0, 0, 0, 0, 0, 0], villas: none }, done("2012-07"), 4, "2026-11")).toBeNull();
    expect(salesPer100(tower, done("2012-07"), 41, "2026-11")).toBeNull();
    // Villa resales are often recorded as sales of land.
    expect(salesPer100({ ...tower, villas: [0, 0, 0, 1, 0, 0, 0] }, done("2012-07"), 17, "2026-11")).toBeNull();
  });
});

describe("the raw files", () => {
  it("are the newest export, with every part of the units", () => {
    const names = ["units_2026-06-01_01-01-01_0001.csv", "units_2026-12-25_13-53-20_0002.csv", "units_2026-12-25_13-53-20_0001.csv", "buildings_2026-12-25_12-56-23_0001.csv"];
    expect(newestUnitsCsvs(names)).toEqual(["units_2026-12-25_13-53-20_0001.csv", "units_2026-12-25_13-53-20_0002.csv"]);
    expect(newestUnitsGlob("/raw", names)).toEqual({ path: "/raw/units_2026-12-25_13-53-20_*.csv", exportedOn: "2026-12-25" });
    expect(newestBuildingsFile("/raw", names)).toEqual({ path: "/raw/buildings_2026-12-25_12-56-23_0001.csv", exportedOn: "2026-12-25" });
    expect([newestUnitsGlob("/raw", []), newestBuildingsFile("/raw", [])]).toEqual([null, null]);
  });
});

describe("the card", () => {
  const settled: HomesFigures = { ...tower, asOf: "2026-12-25", per100: 8.5, usual: { per100: 8.1, buildings: 160 } };
  const card = (homes: HomesFigures, building = false) => renderToStaticMarkup(<HomesCard homes={homes} ready={17} building={building} />);

  it("shows the homes, the bedrooms and the yearly sales", () => {
    for (const text of ["Number of homes", ">200<", "Studio", "50%", "30%", "20%", "Under 1%", ">8.5<", "From 17 sales", "160 similar buildings and projects is 8.1", "https://data.dubai/en/l/470193", "25 Dec 2026"]) expect(card(settled)).toContain(text);
    expect(card(settled)).not.toMatch(/3 bed|459613|percent sold|undefined|NaN/);
  });

  it("has no yearly sales for the others, and says when a project isn't finished", () => {
    const html = card({ ...settled, per100: null, usual: null }, true);
    expect(html).toContain("this number can change");
    expect(html).not.toMatch(/per 100|sold twice/);
  });

  it("keeps villas apart and credits their own list", () => {
    const html = card({ ...settled, villas: [0, 0, 0, 10, 0, 0, 0] });
    for (const text of ["Homes of all kinds", ">210<", "Villas and townhouses, by bedrooms", "https://data.dubai/en/l/459613"]) expect(html).toContain(text);
  });

  it("leaves no English in Arabic", () => {
    setLanguage("ar");
    expect(card({ ...settled, villas: [0, 0, 0, 10, 0, 0, 3] }, true).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });
});
