import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { inOrder } from "../server/buildingPages";
import { matchKey } from "../server/arabic/letters";
import { getBuildings, loadSales, type BuildingPageIndex } from "../server/buildingDirectory";
import { findNames } from "../server/buildingNames";
import { packNames, unpackNames, type BuildingNames } from "../server/buildingNameRows";
import { normalizeName, saleBuildings } from "../server/buildings";
import { arabicPlace, knownNames } from "../server/arabic/names";
import { namingNotes, seriesOf } from "../data/buildingGroups";
import { PROJECT_GROUPS } from "../server/projectGroups";
import { salesFile } from "../server/salesRecords";
import { AreaListView, findNamed } from "../web/src/components/AreaListView";
import { setLanguage } from "../web/src/language";
import { towerPage } from "../worker/pages";
import { matchSales, NO_CHOICE } from "../web/src/sales";

afterEach(() => setLanguage("en"));

const names: BuildingNames = {
  areas: [["Palm Jumeirah", "نخلة جميرا"], ["JVC", "قرية جميرا الدائرية"]],
  buildings: [
    { name: "Balqis Residence", arabicName: "بلقيس ريزيدنس", area: 0, sales: 14, at: ["palm-jumeirah", "balqis-residence"], main: { home: "2-bed apartments", arabicHome: "شقق بغرفتي نوم", ready: 5_250_000, offPlan: null } },
    { name: "Al Basri", arabicName: "البصري", area: 0, sales: 6, ask: ["Al Basri", "البصري"], part: { slug: "shoreline-apartments", name: "Shoreline Apartments", arabicName: "شقق شورلاين" } },
    ...Array.from({ length: 25 }, (_, i) => ({ name: `Garden ${i}`, arabicName: `حديقة ${i}`, area: 1, sales: 3, at: ["jvc", `garden-${i}`] as [string, string] })),
  ],
};
const show = (start: string, given: BuildingNames | null = names, failed = false) => renderToStaticMarkup(<AreaListView kind="buildings" rows={[]} meta={null} start={start} initialNames={given} noNames={failed} />);

describe("buildings without a page", () => {
  it("are all there, each once, with something to open", async () => {
    const own = new Set((await getBuildings()).map((place) => place.key));
    const { buildings } = await findNames();
    expect(buildings).toHaveLength([...await loadSales()].filter(([key, sales]) => !own.has(key) && sales.length > 0).length);
    for (const item of buildings) expect(item.at ?? item.ask ?? item.part, item.name).toBeDefined();
  });

  it("come out of the small file as they went in", async () => {
    for (const given of [names, await findNames()]) expect(unpackNames(JSON.parse(JSON.stringify(packNames(given))))).toEqual(given);
  });

  it("open exactly the sales they count", async () => {
    const { buildings } = await findNames();
    for (const { name, at, ask: question, sales } of buildings.slice(0, 40)) {
      if (at) expect(matchSales((await salesFile(at[0]))!, { ...NO_CHOICE, building: at[1] }).sales, name).toHaveLength(sales);
      else if (question) expect((await ask(question[0])).summary!.count, name).toBe(sales);
    }
  });
});

describe("the search on the list of buildings", () => {
  it("finds one with few sales, and opens them", () => {
    const html = show("balqis");
    expect(html).toContain("Balqis Residence");
    expect(html).toContain("14 sales");
    expect(html).toContain('href="/sales#');
    expect(html).toContain("balqis-residence");
    expect(html).not.toContain("Al Basri");
  });

  it("leads from a tower to its project too, and from the project to its towers", () => {
    expect(show("al basri")).toMatch(/href="\/buildings\/shoreline-apartments"[^>]*>Part of Shoreline Apartments/);
    expect(findNamed(names, matchKey("shoreline")).map((item) => item.name)).toEqual(["Al Basri"]);
    expect(findNamed(names, matchKey("البصري")).map((item) => item.name)).toEqual(["Al Basri"]);
  });

  it("looks like any other building: one link over the row, and a median only with enough sales", () => {
    expect(show("balqis")).toContain("5.25M");
    expect(show("balqis")).toContain("2-bed apartments");
    const tower = show("al basri");
    expect(tower).toMatch(/after:inset-0"><bdi>Al Basri/);
    expect(tower).toContain("Too few similar sales for a median");
    expect(tower).not.toContain("More buildings");
  });

  it("puts the exact name first", () => {
    const tower = (name: string, sales: number, known: string) => ({ name, arabicName: name, area: 0, sales, known: [known, known] as [string, string] });
    const list = { ...names, buildings: [tower("Al Shahla", 12, "Shoreline 16"), tower("Al Basri", 6, "Shoreline 1")] };
    expect(findNamed(list, matchKey("shoreline 1")).map((item) => item.name)).toEqual(["Al Basri", "Al Shahla"]);
  });

  it("shows no more than 20, and none before a search", () => {
    expect(show("garden").match(/<bdi>Garden \d+<\/bdi>/g)).toHaveLength(20);
    expect(show("garden")).toContain("Showing the first 20");
    expect(show("")).not.toContain("named-heading");
  });

  it("says when there's none, and still helps when the names can't be read", () => {
    expect(show("atlantis")).toContain("No building with that name has a recorded home sale");
    expect(show("atlantis", null)).toContain("Searching…");
    expect(show("atlantis", null, true)).toContain("Try the search on the home page");
  });

  it("leaves no English in Arabic", () => {
    setLanguage("ar");
    const html = show("البصري");
    expect(html).toContain("جزء من شقق شورلاين");
    const list = html.slice(html.indexOf('<h2 id="named-heading"'), html.indexOf("</section>", html.indexOf('id="named-heading"')));
    expect(list.replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });
});

describe("towers grouped into a project by us", () => {
  it("have a project and themselves as names", () => {
    const shoreline = PROJECT_GROUPS.find((group) => group.name === "Shoreline Apartments");
    expect(new Set(shoreline!.buildings).size).toBe(19);
    expect(saleBuildings({ building_name: "Al Basri", project_name: shoreline!.name, area_name_en: shoreline!.area }).map(({ name }) => name)).toEqual(["Shoreline Apartments", "Al Basri"]);
    for (const { buildings } of PROJECT_GROUPS) for (const name of buildings) expect(name).toBe(name.toLowerCase().trim());
    expect(shoreline!.aliases!.map(normalizeName)).toContain("shoreline residence");
  });

  it("are each in one group, with an Arabic name", () => {
    const towers = PROJECT_GROUPS.flatMap((group) => group.buildings.map((name) => `${name}|${group.area}`));
    expect(new Set(towers).size).toBe(towers.length);
    for (const group of PROJECT_GROUPS) {
      expect(group.arabic, group.name).not.toMatch(/[A-Za-z]/);
      expect(group.arabic, group.name).not.toBe("");
      for (const name of Object.keys(group.known ?? {})) expect(group.buildings).toContain(name);
    }
  });

  it("have the name people use beside the official one", () => {
    expect(knownNames("Al Hatimi", "Palm Jumeirah")).toEqual(["Shoreline 5", "شورلاين 5"]);
    expect(knownNames("AL HASEER B7", "Palm Jumeirah")?.[0]).toBe("Shoreline 7");
    expect(knownNames("Al Hatimi", "Marsa Dubai")).toBeNull();
    const html = show("shoreline 5", { ...names, buildings: [{ name: "Al Hatimi", arabicName: "الحاتمي", area: 0, sales: 4, ask: ["Al Hatimi", null], known: ["Shoreline 5", "شورلاين 5"] }] });
    expect(html).toMatch(/<bdi>Al Hatimi<\/bdi><\/a><span[^>]*> · <bdi>Shoreline 5<\/bdi>/);
  });
});

describe("the old address of a tower that is now on its project's page", () => {
  const pages: BuildingPageIndex = { "sadaf|Marsa Dubai": ["sadaf", "Sadaf"], "sadaf 7|Marsa Dubai": ["sadaf", "Sadaf"], "tower one|A": ["x", "X"], "tower one|B": ["y", "Y"] };
  it("leads there, in both languages", () => {
    expect(towerPage("/buildings/sadaf-7", pages)).toBe("/buildings/sadaf");
    expect(towerPage("/ar/buildings/sadaf-7", pages)).toBe("/ar/buildings/sadaf");
  });
  it("isn't guessed, and never leads to itself", () => {
    for (const path of ["/buildings/tower-one", "/buildings/sadaf", "/buildings/atlantis", "/areas/sadaf-7", "/buildings/"]) expect(towerPage(path, pages), path).toBeNull();
  });
});

describe("the towers on a project's page", () => {
  it("are in the order of their numbers, or else by sales", () => {
    const order = (area: string, ...parts: [string, number][]) => inOrder(parts.map(([name, count]) => ({ name, count })), area).map(({ name }) => name);
    expect(order("Palm Jumeirah", ["Al Nabat B8", 4], ["Al Habool", 5], ["Al Basri", 6])).toEqual(["Al Basri", "Al Nabat B8", "Al Habool"]);
    expect(order("Marsa Dubai", ["Sadaf 10", 40], ["Sadaf 2", 1])).toEqual(["Sadaf 2", "Sadaf 10"]);
    expect(order("Marsa Dubai", ["East", 1], ["West 2", 9])).toEqual(["West 2", "East"]);
  });
});

describe("a building with only a code", () => {
  const sale = (building_name: string, project_name: string, area_name_en: string) => saleBuildings({ building_name, project_name, area_name_en }).map(({ name }) => name);
  it("gets the name of its community, never in place of a project", () => {
    expect(sale("S-11", "Unspecified project", "Al Warsan First")).toEqual(["S-11 International City"]);
    expect(sale("Building 2", "Some Project", "Al Warsan First")).toEqual(["Some Project", "Some Project Building 2"]);
    expect(sale("C70", "Unspecified project", "Wadi Al Safa 7")).toEqual([]);
    expect(arabicPlace("S-11 International City")).toBe("S-11 المدينة العالمية");
    expect(arabicPlace("Princess International City")).toBe("Princess International City");
  });
});

describe("the naming check at every update", () => {
  const towers = (area: string, ...list: string[]) => list.map((building) => ({ building, area, sales: 12 }));
  it("finds towers that share a name", () => {
    expect(seriesOf("Marina Diamond - A")).toBe("marina diamond");
    expect(seriesOf("Three Towers B-2")).not.toBeNull();
    expect(seriesOf("MOG 206")).toBeNull();
    expect(seriesOf("Princess Tower")).toBeNull();
    expect(namingNotes(towers("Business Bay", "NEW HEIGHTS 1", "New Heights-2"))).toEqual([expect.stringContaining("Possible new group in Business Bay: new heights 1, new heights-2")]);
    expect(namingNotes(towers("Business Bay", "New Heights 1"))).toEqual([]);
  });
  it("finds a new tower of a known group, and codes in a new place", () => {
    expect(namingNotes(towers("Marsa Dubai", "Sadaf 3"))).toEqual([expect.stringContaining("New towers of a known group in Marsa Dubai: sadaf 3")]);
    expect(namingNotes(towers("Business Bay", "S-11", "S-12"))).toEqual([expect.stringContaining("24 sales in Business Bay have only a code")]);
    expect(namingNotes([...towers("Al Warsan First", "S-11", "S-12"), ...towers("Al Wasl", "Citywalk Residential Building 7", "Citywalk Residential Building 12")])).toEqual([]);
  });
});
