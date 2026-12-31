import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { areaData } from "../server/areaData";
import { buildingData } from "../server/buildingData";
import { compareData } from "../server/compareAreas";
import { getAreaPages } from "../server/areaPages";
import { getBuildingPages } from "../server/buildingPages";
import { packedFits } from "../server/buildingFitData";
import { unpackFits } from "../server/buildingFitRows";
import { findData } from "../server/findArea";
import { savedPlaces, type SavedRow } from "../server/savedPlaces";
import { readAreaRoute, savedPath } from "../web/src/areaRoute";
import { PlaceCells } from "../web/src/components/PlaceRow";
import { SavedList, savedRow, SavedView } from "../web/src/components/SavedView";
import { aed, salesCount } from "../web/src/format";
import { setLanguage } from "../web/src/language";
import { parseSaved, readSaved, setSaved } from "../web/src/saved";

afterEach(() => { setLanguage("en"); vi.unstubAllGlobals(); });

function browser(text: string | null = null) {
  let kept = text;
  vi.stubGlobal("localStorage", { getItem: () => kept, setItem: (_key: string, value: string) => { kept = value; } });
}

const place = (slug: string, home: string | null = null, offPlan = false) => ({ slug, home, offPlan });

describe("the saved list", () => {
  it("keeps the home searched for, once for each place, and reads lists saved before that", () => {
    browser('{"areas":["jvc","business-bay"],"buildings":[]}');
    setSaved("areas", "jvc", true, "apartment-2");
    setSaved("areas", "al-barari", true, "villa-5+");
    expect(readSaved().areas).toEqual([place("al-barari", "villa-5+"), place("jvc", "apartment-2"), place("business-bay")]);
    expect(parseSaved('{"areas":["jvc:castle-9","jvc:apartment-1","jvc"]}').areas).toEqual([place("jvc", "apartment-1")]);
  });

  it("keeps whether the home searched for was off-plan", () => {
    browser();
    setSaved("areas", "jvc", true, "apartment-2", true);
    setSaved("areas", "al-barari", true, "villa-5+", true);
    expect(parseSaved(localStorage.getItem("saved-places")).areas).toEqual([place("al-barari", "villa-5+", true), place("jvc", "apartment-2", true)]);
    setSaved("areas", "jvc", true, "apartment-2");
    expect(readSaved().areas[0]).toEqual(place("jvc", "apartment-2"));
    expect(parseSaved('{"areas":["jvc:off-plan","jvc:apartment-1:ready"]}').areas).toEqual([]);
  });

  it("puts the last one saved first, keeps areas and buildings apart, and has each once", () => {
    browser();
    setSaved("areas", "jvc", true);
    setSaved("areas", "business-bay", true);
    setSaved("buildings", "jvc", true);
    setSaved("areas", "jvc", true);
    expect(readSaved()).toEqual({ areas: [place("jvc"), place("business-bay")], buildings: [place("jvc")] });
    setSaved("areas", "jvc", false);
    expect(readSaved()).toEqual({ areas: [place("business-bay")], buildings: [place("jvc")] });
    // React needs the same list back while nothing has changed.
    expect(readSaved()).toBe(readSaved());
  });

  it("leaves out anything unexpected", () => {
    for (const text of [null, "", "{", "null", "[]", '"jvc"', '{"areas":"jvc"}']) expect(parseSaved(text)).toEqual({ areas: [], buildings: [] });
    expect(parseSaved('{"areas":["jvc","jvc",5,"<b>","../x"],"buildings":[null,"a-1"]}')).toEqual({ areas: [place("jvc")], buildings: [place("a-1")] });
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
    const bare = (rows: SavedRow[]) => rows.map(({ homes: _homes, ...row }) => row);
    expect(bare(places.areas)).toEqual(areas.rows.map(({ arabicName: _name, ...row }) => row));
    expect(bare(places.buildings)).toEqual(buildings.buildings);
    expect(places.areas.length).toBeGreaterThan(5);
    for (const kind of ["areas", "buildings"] as const) {
      const compared = new Set((await compareData(language, kind)).compare.places.map(({ slug }) => slug));
      expect(places[kind].filter(({ slug }) => !compared.has(slug))).toEqual([]);
    }
  });

  it.each(["areas", "buildings"] as const)("shows ready and off-plan prices apart, as on each place's own page (%s)", async (kind) => {
    const pages = kind === "areas" ? await getAreaPages() : await getBuildingPages();
    const rows = (await savedPlaces("en"))[kind];
    expect(rows.map(({ slug, ready, offPlan }) => [slug, ready, offPlan])).toEqual(pages.map(({ slug, main }) => [slug, main?.ready.median ?? null, main?.offPlan.median ?? null]));
    // The yield is worked out from the ready price, so it's never beside a price that isn't there.
    expect(rows.filter((row) => row.yield !== null && row.ready === null)).toEqual([]);
    const both = rows.find((row) => row.ready !== null && row.offPlan !== null && row.yield !== null) ?? { ...rows[0]!, home: "1-bed apartments", ready: 1_000_000, offPlan: 1_160_000, yield: 7 };
    const text = renderToStaticMarkup(<PlaceCells name={both.name} detail={null} row={both} />).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain(`Ready ${aed(both.ready!)} Yield ${both.yield!.toFixed(1)}% Off-plan ${aed(both.offPlan!)}`);
  });

  it("shows the home a place was saved for, with the comparison's figures for it", async () => {
    const { areas, names } = await savedPlaces("en");
    const { places } = (await compareData("en", "areas")).compare;
    let checked = 0;
    for (const { slug, homes } of places) for (const home of homes) {
      if (home.ready.median === null && home.offPlan.median === null) continue;
      expect(savedRow(place(slug, home.id), areas, names)).toMatchObject({ slug, home: home.home, ready: home.ready.median, offPlan: home.offPlan.median, yield: home.yield, readySales: home.ready.count, offPlanSales: home.offPlan.count });
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
    // Without one, it's the home sold most. With too few sales of it now, no other home's price takes its place.
    expect(savedRow(place(areas[0]!.slug), areas, names)).toMatchObject({ home: areas[0]!.home, ready: areas[0]!.ready });
    const none = { ...areas[0]!, homes: {} };
    expect(savedRow(place(none.slug, "apartment-1"), [none], names)).toMatchObject({ home: "1-bed apartments", ready: null, offPlan: null, yield: null });
    expect(savedRow(place("no-such-place"), areas, names)).toBeUndefined();
  });

  it.each([
    ["all off-plan", [":apartment-2:off-plan", ":apartment-2:off-plan"], "&home=apartment-2&prices=off-plan"],
    ["all ready", [":apartment-2", ":apartment-2"], "&home=apartment-2"],
    ["one of each", [":apartment-2:off-plan", ":apartment-2"], "&home=apartment-2"],
    ["off-plan, with one saved from its own page", [":apartment-2:off-plan", ""], "&home=apartment-2&prices=off-plan"],
    ["off-plan, for different homes", [":apartment-1:off-plan", ":apartment-2:off-plan"], "&prices=off-plan"],
    ["saved from their own pages", ["", ""], ""],
  ])("opens the comparison with what the places share: %s", async (_name, homes, end) => {
    const places = await savedPlaces("en");
    for (const [kind, path] of [["areas", "/compare"], ["buildings", "/compare/buildings"]] as const) {
      const slugs = places[kind].slice(0, 2).map(({ slug }) => slug);
      const saved = parseSaved(JSON.stringify({ [kind]: slugs.map((slug, i) => slug + homes[i]) }));
      const rows = saved[kind].map((item) => savedRow(item, places[kind], { "apartment-1": "1-bed apartments", "apartment-2": "2-bed apartments" })!);
      const html = renderToStaticMarkup(<SavedList kind={kind} rows={rows} missing={[]} onRemove={() => undefined} />).replaceAll("&amp;", "&");
      expect(html).toContain(`href="${path}#${kind}=${slugs.join(",")}${end}"`);
    }
  });

  it("keeps villas with any bedrooms, and compares them, not another home", () => {
    const saved = parseSaved('{"areas":["a:villa-any","b:villa-any:off-plan","c:villa-any-x"]}');
    expect(saved.areas).toEqual([place("a", "villa-any"), { ...place("b", "villa-any"), offPlan: true }]);
    const row = (slug: string): SavedRow => ({ slug, name: slug, fullName: null, subtitle: null, sales: 900, home: "1-bed apartments", ready: 1_000_000, offPlan: null, yield: 7, homes: { "apartment-1": [1_000_000, null, 7, 800, 0], "villa-any": [11_000_000, null, null, 81, 0] } }) as unknown as SavedRow;
    const names = { "apartment-1": "1-bed apartments", "villa-any": "villas, any bedrooms" };
    const list = (homes: string[]) => renderToStaticMarkup(<SavedList kind="areas" rows={homes.map((home, i) => savedRow(place("ab"[i]!, home), [row("a"), row("b")], names)!)} missing={[]} onRemove={() => undefined} />);
    expect(savedRow(place("a", "villa-any"), [row("a")], names)).toMatchObject({ home: "villas, any bedrooms", ready: 11_000_000, yield: null, readySales: 81 });
    expect(list(["villa-any", "villa-any"])).toContain("&amp;home=villa-any");
    expect(list(["apartment-1", "apartment-1"])).toContain("&amp;home=apartment-1");
  });

  it("names each price in the saved list, which has no titles above it", () => {
    const row = { sales: 50, home: "1-bed apartments", ready: 1_000_000, offPlan: 1_160_000, yield: 7 };
    const html = (wide: boolean) => renderToStaticMarkup(<PlaceCells name="JVC" detail={null} row={row} wide={wide} />);
    expect(html(true)).toContain("md:sr-only");
    expect(html(false)).not.toContain("sr-only");
  });

  it.each(["areas", "buildings"] as const)("counts the sales behind each price, not all sales there (%s)", async (kind) => {
    const pages = kind === "areas" ? await getAreaPages() : await getBuildingPages();
    for (const language of ["en", "ar"] as const) {
      setLanguage(language);
      const places = await savedPlaces(language);
      let shown = 0;
      for (const { slug, main } of pages) {
        if (!main || (main.ready.median === null && main.offPlan.median === null)) continue;
        const row = savedRow(place(slug), places[kind], places.names)!;
        expect(row).toMatchObject({ readySales: main.ready.count, offPlanSales: main.offPlan.count });
        const html = renderToStaticMarkup(<PlaceCells name={slug} detail={null} row={row} wide={false} />);
        for (const side of [main.ready, main.offPlan]) if (side.median !== null) expect(html).toContain(`>${salesCount(side.count)}</span>`);
        shown++;
      }
      expect(shown).toBeGreaterThan(0);
    }
  });

  it("has no count beside a missing price, or in the lists that show only the total", () => {
    const row = { sales: 293, home: "1-bed apartments", ready: 1_150_000, offPlan: null, yield: 6.5 };
    const text = (own: typeof row & { readySales?: number; offPlanSales?: number }) => renderToStaticMarkup(<PlaceCells name="Apex" detail={null} row={own} wide={false} />).replace(/<[^>]+>/g, " ");
    expect(text({ ...row, readySales: 135, offPlanSales: 4 })).toContain("135 sales");
    expect(text({ ...row, readySales: 135, offPlanSales: 4 })).not.toContain("4 sales");
    expect(text(row)).not.toMatch(/\d sales/);
  });

  it("is ready before the browser's list is known, in either language", () => {
    expect(renderToStaticMarkup(<SavedView meta={null} />)).not.toContain("Nothing saved yet");
    setLanguage("ar");
    const html = renderToStaticMarkup(<SavedView meta={null} initial={{ areas: [], buildings: [], names: {} }} />);
    expect(html.slice(html.indexOf("<main"), html.indexOf("</main>")).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });

  it("stays out of search engines", () => {
    expect(readFileSync("data/cfPages.tsx", "utf8")).toMatch(/savedHtml = fillPage\(.*listed: false/);
  });
});

describe("the finder's bookmark", () => {
  it("knows the home each place is shown with in the list", async () => {
    const { areas, buildings, names } = await savedPlaces("en");
    const { find } = await findData("en"), fits = unpackFits(await packedFits());
    for (const row of areas) expect(names[find.find((place) => place.slug === row.slug)!.main!], row.name).toBe(row.home);
    const known = fits.filter((building) => building.main);
    expect(known.length).toBeGreaterThan(0);
    for (const building of known) expect(names[building.main!], building.name).toBe(buildings.find((row) => row.slug === building.slug)!.home);
  });
});
