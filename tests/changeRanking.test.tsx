import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { markDoubles, priceChangesData } from "../server/changeRanking";
import { buildStatusChanges, PROJECT_ROWS, statusChangeOf, type ChangeSale, type StatusChange } from "../server/priceChange";
import type { PageMeta } from "../web/src/api";
import { priceChangesMeta } from "../web/src/areaMeta";
import { priceChangesPath, readAreaRoute } from "../web/src/areaRoute";
import { PriceChangesView } from "../web/src/components/PriceChangesView";
import { setLanguage } from "../web/src/language";
import { changeHash, countChanges, rankChanges, readChangeChoice } from "../web/src/priceChanges";

afterEach(() => setLanguage("en"));

const sales = (count: number, psf: number, more: Partial<ChangeSale> = {}): ChangeSale[] => Array.from({ length: count }, (_, i) => ({
  instance_date: "2026-05-10", area_name_en: "Marsa Dubai", master_project: "", project_name: "Tower A", property_type: "apartment", rooms: "1", registration: "ready",
  size_sqft: 700, price_per_sqft: psf * (1 + ((i % 5) - 2) * 0.005), ...more,
}));
const figure = (change: number, more: Partial<StatusChange> = {}): StatusChange => ({ change, sales: 40, before: 30, projects: 2, rows: [], ...more });

describe("a change for ready or off-plan homes alone", () => {
  it("never mixes the two", () => {
    const offPlan = { registration: "off-plan" as const };
    const now = [...sales(30, 1100), ...sales(30, 1800, offPlan)], before = [...sales(30, 1000), ...sales(30, 2000, offPlan)];
    expect(statusChangeOf(now, before, "ready")).toMatchObject({ change: 10, sales: 30, before: 30, projects: 1 });
    expect(statusChangeOf(now, before, "off-plan")).toMatchObject({ change: -10, sales: 30, before: 30, projects: 1 });
  });
  it("needs enough sales of its own", () => {
    const offPlan = { registration: "off-plan" as const };
    expect(statusChangeOf([...sales(19, 1100), ...sales(50, 1100, offPlan)], [...sales(50, 1000), ...sales(50, 1000, offPlan)], "ready")).toBeNull();
  });
  it("lists the projects behind it, those that count most first", () => {
    const found = statusChangeOf([...sales(10, 1200, { project_name: "Small" }), ...sales(40, 1000)], [...sales(90, 1000, { project_name: "Small" }), ...sales(30, 1000)], "ready")!;
    expect(found.rows).toEqual([{ name: "Tower A", psf: 1000, psfBefore: 1000, change: 0, sales: 40, before: 30 }, { name: "Small", psf: 1200, psfBefore: 1000, change: 20, sales: 10, before: 90 }]);
    // The average by the smaller year: 30 x 0% and 10 x 20%.
    expect(found.change).toBe(5);
    const many = (psf: number) => Array.from({ length: 9 }, (_, i) => sales(10, psf, { project_name: `Tower ${i}` })).flat();
    expect(statusChangeOf(many(1000), many(1000), "ready")).toMatchObject({ projects: 9, rows: { length: PROJECT_ROWS } });
  });
});

describe("the ranking", () => {
  it("ranks only the first of two places with the same sales, but still knows the other's figure", () => {
    const changes = { "area:Al Thanyah Fifth": { "apartment:1": { ready: figure(3), "off-plan": figure(4) } }, "community:JLT": { "apartment:1": { ready: figure(3), "off-plan": figure(5) } } };
    expect(markDoubles(changes, ["community:JLT", "area:Al Thanyah Fifth"])).toEqual({ "community:JLT": changes["community:JLT"], "area:Al Thanyah Fifth": { "apartment:1": { ready: { ...figure(3), double: true }, "off-plan": figure(4) } } });
    // Without a page, a community isn't listed, so the area is ranked.
    expect(markDoubles(changes, ["area:Al Thanyah Fifth"])).toEqual({ "area:Al Thanyah Fifth": changes["area:Al Thanyah Fifth"] });
    const place = (slug: string, change: StatusChange & { double?: true }) => ({ slug, name: slug, subtitle: null, changes: { 12: { "apartment:1": { ready: change } } } });
    expect(rankChanges([place("a", { ...figure(3), double: true }), place("b", figure(3))], { home: "apartment:1", status: "ready", period: 12 }).map((row) => row.place.slug)).toEqual(["b"]);
  });
  it("compares the last 6 months with the 6 before, and nothing older or newer", () => {
    const at = (instance_date: string, psf: number) => sales(20, psf, { instance_date });
    const all = [...at("2026-06-01", 1100), ...at("2026-11-30", 1100), ...at("2025-12-01", 1000), ...at("2026-05-31", 1000), ...at("2025-11-30", 9000), ...at("2026-12-01", 9000)];
    expect(buildStatusChanges(all, "2026-06", 6)["area:Marsa Dubai"]!["apartment:1"]).toEqual({ ready: expect.objectContaining({ change: 10, sales: 40, before: 40 }) });
  });
  it("puts the highest first and counts what is about the same apart", () => {
    const place = (slug: string, change: number) => ({ slug, name: slug, subtitle: null, changes: { 12: { "apartment:1": { ready: figure(change) } } } });
    const rows = rankChanges([place("a", -2), place("b", 2), place("c", -1.9), place("d", 9)], { home: "apartment:1", status: "ready", period: 12 });
    expect(rows.map((row) => row.place.slug)).toEqual(["d", "b", "c", "a"]);
    expect(countChanges(rows)).toEqual({ up: 2, same: 1, down: 1 });
    expect(rankChanges([place("a", 1)], { home: "apartment:1", status: "off-plan", period: 12 })).toEqual([]);
    expect(rankChanges([place("a", 1)], { home: "apartment:1", status: "ready", period: 6 })).toEqual([]);
  });
  it("keeps the choice in the address", () => {
    const homes = [{ key: "apartment:1", label: "" }, { key: "villa:3", label: "" }];
    expect(changeHash({ home: "apartment:1", status: "ready", period: 12 })).toBe("");
    // Links shared before there was a choice of period.
    expect(readChangeChoice("#home=villa-3&status=off-plan", homes)).toEqual({ home: "villa:3", status: "off-plan", period: 12 });
    for (const choice of [{ home: "villa:3", status: "off-plan", period: 6 }, { home: "villa:3", status: "ready", period: 12 }, { home: "apartment:1", status: "off-plan", period: 12 }, { home: "apartment:1", status: "ready", period: 6 }] as const) expect(readChangeChoice(changeHash(choice), homes)).toEqual(choice);
    expect(readChangeChoice("#home=castle-9&status=maybe&period=3", homes)).toEqual({ home: "apartment:1", status: "ready", period: 12 });
  });
});

describe("the page", () => {
  const show = async (language: "en" | "ar", change: StatusChange | null) => {
    setLanguage(language);
    const { meta, priceChanges } = await priceChangesData(language);
    return renderToStaticMarkup(<PriceChangesView ranking={{ ...priceChanges, places: change ? [{ slug: "jvc", name: "JVC", subtitle: null, changes: { 12: { "apartment:1": { ready: change } } } }] : [] }} meta={meta as unknown as PageMeta} />);
  };

  it("has its own address, in both languages", () => {
    expect(readAreaRoute("/market/price-changes")).toEqual({ section: "market", language: "en", slug: "price-changes" });
    expect(readAreaRoute(priceChangesPath("ar"))).toEqual({ section: "market", language: "ar", slug: "price-changes" });
    expect(readAreaRoute("/market/other")).toBeNull();
    expect(priceChangesMeta().title).toContain("price changes by area");
  });
  it("says when a figure is one project, and never calls missing figures zero", async () => {
    const html = await show("en", figure(3.2, { projects: 1 }));
    expect(html).toContain("+3.2%");
    expect(html).toContain("One project only");
    expect(html).toContain("isn&#x27;t a change of zero");
    expect(html).toContain("not a forecast");
    expect(await show("en", figure(3.2))).not.toContain("One project only");
    expect(await show("en", null)).toContain("There are no price changes to show yet.");
  });
  it("names the months of each period", async () => {
    const { priceChanges: { periods } } = await priceChangesData("en");
    const months = (range: { from: string; to: string }) => (Number(range.to.slice(0, 4)) - Number(range.from.slice(0, 4))) * 12 + Number(range.to.slice(5)) - Number(range.from.slice(5)) + 1;
    for (const length of [6, 12] as const) expect([months(periods[length].now), months(periods[length].before)]).toEqual([length, length]);
    expect(periods[6].now.to).toBe(periods[12].now.to);
    expect(periods[6].before.from).toBe(periods[12].now.from);
  });
  it("is in Arabic too", async () => {
    const text = (await show("ar", figure(-3.2, { projects: 1 }))).replace(/<header[\s\S]*?<\/header>|<footer[\s\S]*?<\/footer>/g, "").replace(/<[^>]+>/g, " ").replace("JVC", "");
    expect(text).toContain("مشروع واحد فقط");
    expect(text).not.toMatch(/[A-Za-z]{2,}/);
  });
});
