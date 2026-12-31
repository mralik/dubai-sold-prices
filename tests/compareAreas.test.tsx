import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { areaData } from "../server/areaData";
import { getAreaPages } from "../server/areaPages";
import { compareData, type ComparePlace } from "../server/compareAreas";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { comparePath, readAreaRoute } from "../web/src/areaRoute";
import { addedHint, commonHome, CompareView, findings, readCompareAddress } from "../web/src/components/CompareView";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const all = async () => (await compareData("en")).compare;
const side = (median: number | null) => ({ count: median === null ? 3 : 20, median, psf: median === null ? null : 1000 });
const place = (name: string, homes: { id: string; sales?: number; ready?: number | null; offPlan?: number | null; yield?: number }[]): ComparePlace => ({
  slug: name.toLowerCase(), name, detail: null, sales: 100, offPlan: 40, stock: null,
  homes: homes.map((home) => ({ id: home.id, home: home.id, sales: home.sales ?? 20, ready: side(home.ready ?? null), offPlan: side(home.offPlan ?? null), rent: null, yield: home.yield ?? null, years: {} })),
});

describe("the figures", () => {
  it("are the ones on each area's page", async () => {
    const { places } = await all();
    const pages = await getAreaPages();
    expect(places.map((item) => item.slug)).toEqual(pages.map((page) => page.slug));
    for (const [i, page] of pages.entries()) {
      const own = [...page.homes, ...(page.villas ? [page.villas] : [])];
      expect(places[i]!.homes).toHaveLength(own.length);
      for (const home of own) {
        const row = page.rent?.rows.find((item) => item.type === home.type && item.rooms === home.rooms);
        expect(places[i]!.homes.find((item) => item.id === `${home.type}-${home.rooms}`)).toMatchObject({ sales: home.all.count, ready: home.ready, offPlan: home.offPlan, yield: row?.yield ?? null, rent: row?.new.rent ? { median: row.new.rent } : null });
      }
    }
  });

  it("have the same yearly prices as the area's own chart", async () => {
    const { places, years } = await all();
    let compared = 0;
    for (const page of await getAreaPages()) for (const trend of page.trends) {
      const home = places.find((item) => item.slug === page.slug)!.homes.find((item) => item.home === trend.home)!;
      for (const [key, label] of [["ready", "Ready"], ["offPlan", "Off-plan"]] as const) {
        const line = trend.history.lines.find((item) => item.label === label)!;
        expect(line.points.map((point) => point.year)).toEqual(years);
        if (!home.years[key]) expect(line.points.every((point) => point.value === null)).toBe(true);
        else expect(home.years[key]).toEqual(line.points.map((point) => [point.count, point.value]));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(10);
  });
});

describe("the choice", () => {
  it("is read from the address", async () => {
    const { places } = await all();
    const [a, b] = [places[0]!, places[1]!];
    const home = a.homes.at(-1)!.id;
    expect(readCompareAddress(`${comparePath("en", [a.slug, b.slug], home).split("/compare")[1]}&prices=off-plan`, places)).toEqual({ places: [a, b], home, status: "offPlan" });
    // Unknown and repeated areas are dropped, and there are never more than four.
    expect(readCompareAddress(`#areas=nowhere,${a.slug},${a.slug}`, places).places).toEqual([a]);
    expect(readCompareAddress(`#areas=${places.slice(0, 6).map((item) => item.slug).join(",")}`, places).places).toHaveLength(4);
    expect(readCompareAddress("#areas=nowhere&home=castle-9", places).places.length).toBeGreaterThan(1);
  });

  it("survives 5+ bedrooms in a link", () => {
    const villas = [place("A", [{ id: "villa-5+" }, { id: "villa-4", sales: 90 }])];
    for (const link of [comparePath("en", ["a"], "villa-5+").split("/compare")[1]!, "#areas=a&home=villa-5+"]) expect(readCompareAddress(link, villas).home).toBe("villa-5+");
  });

  it("starts with the home most of the areas have", () => {
    const places = [place("A", [{ id: "villa-3", sales: 900 }, { id: "apartment-1" }, { id: "apartment-2", sales: 50 }]), place("B", [{ id: "apartment-1", sales: 800 }, { id: "apartment-2", sales: 60 }])];
    expect(commonHome(places)).toBe("apartment-2");
  });

  it("has an address in each language", () => {
    expect(readAreaRoute("/compare")).toEqual({ section: "compare", language: "en", slug: null });
    expect(readAreaRoute("/ar/compare/")).toEqual({ section: "compare", language: "ar", slug: null });
    expect(readAreaRoute("/compared")).toBeNull();
  });
});

describe("the summary", () => {
  const id = "apartment-1";
  it("names the lowest, the highest and the best yield", () => {
    expect(findings([place("A", [{ id, ready: 1_500_000, yield: 6.2 }]), place("B", [{ id, ready: 900_000, yield: 7.1 }]), place("C", [{ id }])], id))
      .toEqual(["Ready homes cost least in B (AED 900K) and most in A (AED 1.5M).", "The highest gross yield is in B, at 7.1%."]);
  });
  it("uses off-plan prices when fewer than two areas have ready ones", () => {
    expect(findings([place("A", [{ id, ready: 1_500_000, offPlan: 2_000_000 }]), place("B", [{ id, offPlan: 900_000 }])], id)[0]).toMatch(/^Off-plan homes cost least in B/);
  });
  it("says nothing when there's nothing to tell apart", () => {
    expect(findings([place("A", [{ id, ready: 900_100, yield: 7.11 }]), place("B", [{ id, ready: 900_200, yield: 7.09 }])], id)).toEqual([]);
    expect(findings([place("A", [{ id, ready: 900_000 }]), place("B", [])], id)).toEqual([]);
  });
});

describe("the page", () => {
  it("shows the areas and links to each", async () => {
    const data = await compareData("en") as unknown as AreaData;
    const html = renderToStaticMarkup(<AreaContent data={data} />);
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
    expect(html.match(/aria-label="Remove /g)!.length).toBeGreaterThan(1);
    expect(metaFor(data).title).toContain("Compare Dubai areas");
  });

  it("leaves no English in Arabic apart from names", async () => {
    setLanguage("ar");
    const html = renderToStaticMarkup(<AreaContent data={await compareData("ar") as unknown as AreaData} />);
    // A few places in the sample data have no Arabic name.
    const names = (await compareData("ar")).compare.places.map((item) => item.name).filter((name) => /[A-Za-z]/.test(name));
    const text = names.reduce((left, name) => left.replaceAll(name, ""), html.replace(/<bdi[^>]*>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/(?:p|a)>/g, "").replace(/<[^>]+>/g, " "));
    expect((text.match(/[A-Za-z]{3,}/g) ?? []).filter((word) => !["data", "dubai"].includes(word))).toEqual([]);
  });

  it("is linked from an area's page, with the closest areas", async () => {
    const page = (await getAreaPages()).find((item) => item.main && item.similar.length > 1)!;
    const html = renderToStaticMarkup(<AreaContent data={await areaData(page.slug, "en") as unknown as AreaData} />);
    expect(html).toContain(`/compare#areas=${page.slug},${page.similar[0]!.slug},${page.similar[1]!.slug}&amp;home=`);
  });
});

describe("homes and sales activity", () => {
  const stocked = (name: string, stock: ComparePlace["stock"]): ComparePlace => ({ ...place(name, [{ id: "apartment-1", ready: 1_000_000 }]), stock });
  const page = (places: ComparePlace[]) => renderToStaticMarkup(<CompareView compare={{ kind: "areas", years: [], partial: null, places }} meta={null} />);
  const big = stocked("Big", { now: 56_125, building: 31_765, per100: 7.5, sold: 1982, dubai: 6.8 });

  it("shows the homes, and a dash where the lists have too few", () => {
    const html = page([big, stocked("New", { now: 269, building: 12_587, per100: null, sold: 0, dubai: 6.8 }), stocked("Old", null)]);
    for (const text of ["Homes and sales activity", "56,125", "31,765", "Adds 57%, if all are finished", ">7.5<", "From 1,982 sales of ready homes<", "across Dubai it&#x27;s 6.8", "Few homes here yet", "Too few older apartments", "Not enough official data"]) expect(html).toContain(text);
  });

  it("is left out when none of the areas has them", () => {
    expect(page([stocked("Old", null), stocked("Older", null)])).not.toContain("Homes and sales activity");
  });

  it("says what the unfinished homes would add", () => {
    expect(addedHint({ now: 1000, building: 0 })).toBe("No recent unfinished projects");
    expect(addedHint({ now: 1000, building: 5 })).toContain("under 1%");
    expect(addedHint({ now: 1000, building: 2500 })).toBe("2.5 times the homes now, if all are finished");
  });

  it("is in Arabic too", () => {
    setLanguage("ar");
    const html = page([big, stocked("New", { now: 269, building: 0, per100: null, sold: 0, dubai: 6.8 }), stocked("Old", null)]);
    const section = html.slice(html.indexOf('id="supply-heading"'), html.indexOf('id="pages-heading"')).replace(/^[^>]*>/, "").replace(/<[^>]*(>|$)/g, " ").replace(/Big|New|Old/g, "");
    expect(section).toContain("56,125");
    expect(section).not.toMatch(/[A-Za-z]/);
  });
});

describe("villas with any bedrooms", () => {
  const villas = (slug: string, more: { id: string; ready: number }[] = []): ComparePlace => place(slug, [{ id: "villa-any", ready: 7_000_000, sales: 500 }, ...more]);
  it("can be compared, but are never chosen over a home with a bedroom count", () => {
    const [a, b] = [villas("a", [{ id: "apartment-1", ready: 1_000_000 }]), villas("b", [{ id: "apartment-1", ready: 1_000_000 }])];
    expect(readCompareAddress("#areas=a,b&home=villa-any", [a, b]).home).toBe("villa-any");
    expect(commonHome([a, b])).toBe("apartment-1");
    // Unless it's what the most places have.
    expect(commonHome([a, villas("c")])).toBe("villa-any");
  });
});
