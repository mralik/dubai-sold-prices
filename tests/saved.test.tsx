import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { areaData } from "../server/areaData";
import { buildingData } from "../server/buildingData";
import { compareData } from "../server/compareAreas";
import { savedPlaces } from "../server/savedPlaces";
import { readAreaRoute, savedPath } from "../web/src/areaRoute";
import { SavedView } from "../web/src/components/SavedView";
import { setLanguage } from "../web/src/language";
import { parseSaved, readSaved, setSaved } from "../web/src/saved";

afterEach(() => { setLanguage("en"); vi.unstubAllGlobals(); });

function browser(text: string | null = null) {
  let kept = text;
  vi.stubGlobal("localStorage", { getItem: () => kept, setItem: (_key: string, value: string) => { kept = value; } });
}

describe("the saved list", () => {
  it("puts the last one saved first, keeps areas and buildings apart, and has each once", () => {
    browser();
    setSaved("areas", "jvc", true);
    setSaved("areas", "business-bay", true);
    setSaved("buildings", "jvc", true);
    setSaved("areas", "jvc", true);
    expect(readSaved()).toEqual({ areas: ["jvc", "business-bay"], buildings: ["jvc"] });
    setSaved("areas", "jvc", false);
    expect(readSaved()).toEqual({ areas: ["business-bay"], buildings: ["jvc"] });
    // React needs the same list back while nothing has changed.
    expect(readSaved()).toBe(readSaved());
  });

  it("leaves out anything unexpected", () => {
    for (const text of [null, "", "{", "null", "[]", '"jvc"', '{"areas":"jvc"}']) expect(parseSaved(text)).toEqual({ areas: [], buildings: [] });
    expect(parseSaved('{"areas":["jvc","jvc",5,"<b>","../x"],"buildings":[null,"a-1"]}')).toEqual({ areas: ["jvc"], buildings: ["a-1"] });
  });

  it("says so when the browser doesn't allow saving", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(readSaved()).toEqual({ areas: [], buildings: [] });
    expect(setSaved("areas", "jvc", true)).toBe(false);
  });
});

describe("the page of saved places", () => {
  it("has an address in both languages", () => {
    expect(readAreaRoute("/saved")).toEqual({ section: "saved", language: "en", slug: null });
    expect(readAreaRoute(savedPath("ar"))).toEqual({ section: "saved", language: "ar", slug: null });
  });

  it.each(["en", "ar"] as const)("has every page's figures, the same as in the lists, and can compare them all (%s)", async (language) => {
    const places = await savedPlaces(language);
    const areas = await areaData(null, language) as unknown as { rows: Record<string, unknown>[] };
    const buildings = await buildingData(null, language) as unknown as { buildings: unknown[] };
    expect(places.areas).toEqual(areas.rows.map(({ arabicName: _name, ...row }) => row));
    expect(places.buildings).toEqual(buildings.buildings);
    expect(places.areas.length).toBeGreaterThan(5);
    for (const kind of ["areas", "buildings"] as const) {
      const compared = new Set((await compareData(language, kind)).compare.places.map(({ slug }) => slug));
      expect(places[kind].filter(({ slug }) => !compared.has(slug))).toEqual([]);
    }
  });

  it("is ready before the browser's list is known, in either language", () => {
    expect(renderToStaticMarkup(<SavedView meta={null} />)).not.toContain("Nothing saved yet");
    setLanguage("ar");
    const html = renderToStaticMarkup(<SavedView meta={null} initial={{ areas: [], buildings: [] }} />);
    expect(html.slice(html.indexOf("<main"), html.indexOf("</main>")).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });

  it("stays out of search engines", () => {
    expect(readFileSync("data/cfPages.tsx", "utf8")).toMatch(/savedHtml = fillPage\(.*listed: false/);
  });
});
