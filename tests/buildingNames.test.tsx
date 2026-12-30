import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { matchKey } from "../server/arabic/letters";
import { getBuildings, loadSales } from "../server/buildingDirectory";
import { findNames } from "../server/buildingNames";
import { packNames, unpackNames, type BuildingNames } from "../server/buildingNameRows";
import { normalizeName, saleBuildings } from "../server/buildings";
import { PROJECT_GROUPS } from "../server/projectGroups";
import { salesFile } from "../server/salesRecords";
import { AreaListView, findNamed } from "../web/src/components/AreaListView";
import { setLanguage } from "../web/src/language";
import { matchSales, NO_CHOICE } from "../web/src/sales";

afterEach(() => setLanguage("en"));

const names: BuildingNames = {
  areas: [["Palm Jumeirah", "نخلة جميرا"], ["JVC", "قرية جميرا الدائرية"]],
  buildings: [
    { name: "Balqis Residence", arabicName: "بلقيس ريزيدنس", area: 0, sales: 14, at: ["palm-jumeirah", "balqis-residence"] },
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

  it("shows no more than 20, and none before a search", () => {
    expect(show("garden").match(/See its sales/g)).toHaveLength(20);
    expect(show("garden")).toContain("Showing the first 20");
    expect(show("")).not.toContain("Buildings without a page");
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
    const [shoreline] = PROJECT_GROUPS;
    expect(new Set(shoreline!.buildings).size).toBe(19);
    expect(saleBuildings({ building_name: "Al Basri", project_name: shoreline!.name, area_name_en: shoreline!.area }).map(({ name }) => name)).toEqual(["Shoreline Apartments", "Al Basri"]);
    for (const { buildings } of PROJECT_GROUPS) for (const name of buildings) expect(name).toBe(name.toLowerCase().trim());
    expect(shoreline!.aliases.map(normalizeName)).toContain("shoreline residence");
  });
});
