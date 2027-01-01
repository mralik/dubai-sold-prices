import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { areaData } from "../server/areaData";
import { getAreaPages, type AreaPage } from "../server/areaPages";
import { areaStanding, MIN_COMPARED, MIN_OTHERS, type HomeStanding, type Measure } from "../server/areaStanding";
import { middleOf, StandingCard, standingText } from "../web/src/components/StandingCard";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const side = (count: number, psf: number | null = 1000) => ({ count, median: 1_000_000, psf });
const page = (slug: string, psf: number, more: { sales?: number; rent?: number; contracts?: number; ready?: number; yield?: number | null; inside?: string[] } = {}) => ({
  slug, kind: "area", place: slug, name: slug.toUpperCase(), arabicName: `منطقة ${slug}`,
  inside: (more.inside ?? []).map((item) => ({ slug: item, name: item, arabicName: item })),
  homes: [{ home: "1-bed apartments", type: "apartment", rooms: "1", all: side((more.sales ?? 100) + 5), ready: side(more.sales ?? 100, psf), offPlan: side(5, null), question: null }],
  rent: more.rent ? { rows: [{ type: "apartment", rooms: "1", new: { count: more.contracts ?? 100, rent: more.rent }, sales: { count: more.ready ?? 100, price: 1_000_000 }, yield: more.yield ?? null }] } : null,
}) as unknown as AreaPage;
const crowd = (count: number) => Array.from({ length: count }, (_, i) => page(`a${String(i).padStart(2, "0")}`, 1000 + i * 100, { rent: 50_000 + i * 1000, yield: 5 + i / 10 }));
const find = (homes: HomeStanding[], measure: string) => homes[0]?.standings.find((item) => item.measure === measure);

describe("where an area stands", () => {
  it("compares it with every other area, lowest first", () => {
    const own = page("own", 1250, { rent: 40_000, yield: 9 });
    const homes = areaStanding(own, [...crowd(12).reverse(), own], { "area:own": { "apartment:1": { change: 3, sales: 60, before: 50, projects: 4 } } }, "en");
    expect(find(homes, "readyPsf")).toMatchObject({ value: 1250, count: 100, lowest: { slug: "a00", value: 1000 }, highest: { slug: "a11", value: 2100 } });
    expect(find(homes, "readyPsf")!.others).toEqual(crowd(12).map((item) => item.homes[0]!.ready.psf));
    expect(standingText(find(homes, "readyPsf")!)).toBe("Lower than 9 of 12 other areas");
    expect(standingText(find(homes, "rent")!)).toBe("The lowest of 13 areas");
    expect(standingText(find(homes, "yield")!)).toBe("The highest of 13 areas");
    // No other area has a price change to compare with.
    expect(find(homes, "change")).toBeUndefined();
  });

  it("leaves out areas that share sales, in either direction", () => {
    const own = page("own", 1500, { inside: ["a00"] });
    const others = crowd(13);
    others[5] = page("a05", 1500, { inside: ["own"] });
    expect(find(areaStanding(own, [own, ...others], {}, "en"), "readyPsf")!.others).toHaveLength(11);
  });

  it("counts places with exactly the same records once, by the better-known name, and never the area itself", () => {
    const rent = { rent: 70_000, yield: 7 };
    const own = page("own", 1550, rent);
    const same = (slug: string, arabicName: string, psf: number, kind: string) => ({ ...page(slug, psf, rent), kind, arabicName, sales: 100 }) as AreaPage;
    // "harbour" holds the same sales as "beach", a community. "copy" holds the area's own.
    const all = [own, same("harbour", "أ", 9000, "area"), same("beach", "ب", 9000, "community"), same("copy", "ج", 1550, "area"), ...crowd(12)];
    for (const language of ["en", "ar"] as const) {
      const found = find(areaStanding(own, all, {}, language), "readyPsf")!;
      expect(found.others).toHaveLength(13);
      expect(found.highest.slug).toBe("beach");
    }
    // The same price from different sales is another place.
    const other = { ...page("other", 9000, { ...rent, sales: 40 }), sales: 40 } as AreaPage;
    expect(find(areaStanding(own, [...all, other], {}, "en"), "readyPsf")!.others).toHaveLength(14);
  });

  it("needs enough deals here, there, and enough areas", () => {
    const thin = page("own", 1500, { sales: MIN_COMPARED - 1, rent: 50_000, contracts: MIN_COMPARED - 1 });
    expect(areaStanding(thin, [thin, ...crowd(12)], {}, "en")).toEqual([]);
    const own = page("own", 1550);
    expect(find(areaStanding(own, [own, page("thin", 1, { sales: MIN_COMPARED - 1 }), ...crowd(12)], {}, "en"), "readyPsf")!.others).toHaveLength(12);
    expect(areaStanding(own, [own, ...crowd(MIN_OTHERS - 1)], {}, "en")).toEqual([]);
  });

  it("holds a yield to enough ready sales as well as contracts", () => {
    const yieldFor = (ready: number, contracts: number) => { const own = page("own", 1500, { rent: 60_000, yield: 9, ready, contracts }); return find(areaStanding(own, [own, ...crowd(12)], {}, "en"), "yield"); };
    expect(yieldFor(MIN_COMPARED - 1, 100)).toBeUndefined();
    expect(yieldFor(37, 90)).toMatchObject({ count: 37, deals: "sales" });
    expect(yieldFor(90, 25)).toMatchObject({ count: 25, deals: "contracts" });
  });

  it("keeps ready and off-plan prices apart", () => {
    const both = (slug: string, ready: number, offPlan: number) => { const item = page(slug, ready); item.homes[0]!.offPlan = side(40, offPlan); return item; };
    const own = both("own", 1000, 9000);
    const homes = areaStanding(own, [own, ...Array.from({ length: 12 }, (_, i) => both(`b${i}`, 2000 + i, 3000 + i))], {}, "en");
    expect(standingText(find(homes, "readyPsf")!)).toBe("The lowest of 13 areas");
    expect(standingText(find(homes, "offPlanPsf")!)).toBe("The highest of 13 areas");
  });

  it("counts equal values as neither higher nor lower", () => {
    expect(standingText({ value: 5, others: [1, 5, 5, 9, 10] })).toBe("Lower than 2 of 5 other areas");
    expect(middleOf([1, 2, 3])).toBe(2);
    expect(middleOf([1, 2, 3, 4])).toBe(2);
  });

  it("uses the figures on each area's own page", async () => {
    let checked = 0;
    for (const item of await getAreaPages()) for (const home of areaStanding(item, await getAreaPages(), {}, "en")) {
      const own = item.homes.find((row) => `${row.type}-${row.rooms}` === home.id)!;
      const rent = item.rent?.rows.find((row) => `${row.type}-${row.rooms}` === home.id);
      const expected: Partial<Record<Measure, number | null | undefined>> = { readyPsf: own.ready.psf, offPlanPsf: own.offPlan.psf, rent: rent?.new.rent, yield: rent?.yield, change: undefined };
      for (const standing of home.standings) { expect(standing.value).toBe(expected[standing.measure]); checked++; }
    }
    expect(checked).toBeGreaterThan(5);
  });
});

describe("the section", () => {
  const homes = (language: "en" | "ar") => { const own = page("own", 900, { sales: 30, rent: 55_500, yield: 6 }); return areaStanding(own, [own, ...crowd(12)], {}, language); };
  const html = (language: "en" | "ar") => renderToStaticMarkup(<StandingCard slug="own" name={language === "ar" ? "منطقتي" : "Own"} similar={[{ slug: "a01", name: "A", arabicName: "أ" }]} homes={homes(language)} />);

  it("names the ends, warns about few sales, and links on", () => {
    const text = html("en");
    expect(text).not.toMatch(/NaN|undefined|Infinity/);
    expect(text).toContain("The lowest of 13 areas");
    // This area is the lowest, so its own name marks that end.
    expect(text).toContain("<bdi>Own</bdi> <bdi class=\"whitespace-nowrap tabular-nums\">AED 900</bdi>");
    expect(text).toContain('href="/areas/a11"');
    expect(text).toContain("Based on only 30 sales");
    expect(text).toContain("/compare#areas=own,a01&amp;home=apartment-1");
  });

  it("is in Arabic on the Arabic page", () => {
    setLanguage("ar");
    expect(html("ar").replace(/<[^>]+>/g, " ").replace(/منطقة a\d\d/g, "").match(/[A-Za-z]{2,}/g)).toBeNull();
  });

  it("is left out when nothing can be compared", () => {
    expect(renderToStaticMarkup(<StandingCard slug="own" name="Own" similar={[]} homes={[]} />)).toBe("");
  });

  it("comes with every area page", async () => {
    const data = await areaData("jvc", "en");
    expect(Array.isArray(data && "standing" in data && data.standing)).toBe(true);
  });
});
