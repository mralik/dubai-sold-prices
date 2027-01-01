// The office and shop pages, drawn from the sample data.

import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { fillPage } from "../data/pageFile";
import { areaData } from "../server/areaData";
import { commercialData, commercialKindData, commercialRecords, commercialSlugs, getCommercial } from "../server/commercialData";
import { ask } from "../server/ask";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import type { PageMeta } from "../web/src/api";
import { metaFor } from "../web/src/areaMeta";
import { commercialPath, readAreaRoute } from "../web/src/areaRoute";
import { commercialSalesPath, readCommercialChoice, readKind } from "../web/src/commercial";
import { sortAreas } from "../web/src/components/CommercialViews";
import { matchSales, NO_CHOICE, salesByArea } from "../web/src/sales";
import { buildCommercialExtras } from "../server/commercialExtras";
import type { CommercialSale } from "../server/commercial";
import { placesFor } from "../server/commercialPages";
import type { SaleRow, SalesFile } from "../server/saleRows";
import { commercialSalesData, salesData } from "../server/salesRecords";
import { CommercialSalesView } from "../web/src/components/CommercialSalesView";
import { SalesByArea } from "../web/src/components/SalesByArea";
import { UnsupportedState } from "../web/src/components/States";
import { setLanguage, type Language } from "../web/src/language";

const template = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
afterEach(() => setLanguage("en"));

const load = async (slug: string | null, language: Language): Promise<AreaData> => {
  const [kind, area = null] = (slug ?? "").split("/");
  return JSON.parse(JSON.stringify(slug === null ? await commercialData(language) : kind === "sales" ? await commercialSalesData(language) : await commercialKindData(kind!, area, language))) as AreaData;
};
const draw = (data: AreaData) => renderToStaticMarkup(<AreaContent data={data} />);
const text = (html: string) => html.replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ");
const all = async () => [null, ...await commercialSlugs(), "sales"];

describe("the addresses", () => {
  it("are read back as written, in both languages", async () => {
    for (const language of ["en", "ar"] as const) for (const slug of await all()) expect(readAreaRoute(commercialPath(slug, language))).toEqual({ section: "commercial", language, slug });
    for (const path of ["/commercial/land", "/commercial/offices/a/b", "/commercial/sales/jvc", "/commercials"]) expect(readAreaRoute(path)).toBeNull();
  });

  it("keep the choice of the sales page after the #", () => {
    const address = commercialSalesPath("en", "shop", { area: "business-bay", status: "ready", building: "a-1" });
    expect(address).toBe("/commercial/sales#kind=shops&area=business-bay&building=a-1&status=ready");
    const hash = address.slice(address.indexOf("#"));
    expect(readKind(hash)).toBe("shop");
    expect(readCommercialChoice(hash)).toMatchObject({ area: "business-bay", building: "a-1", status: "ready", type: "any", beds: "any" });
    expect(commercialSalesPath("ar")).toBe("/ar/commercial/sales");
    expect(readKind("#kind=land")).toBe("office");
  });
});

describe("every office and shop page", () => {
  it("has a title and description of its own, one heading, and the whole trail for search engines", async () => {
    for (const language of ["en", "ar"] as const) {
      setLanguage(language);
      const seen = new Set<string>();
      for (const slug of await all()) {
        const data = await load(slug, language), meta = metaFor(data), html = draw(data);
        for (const part of [meta.title, meta.description]) { expect(seen.has(part), part).toBe(false); seen.add(part); }
        expect(html.match(/<h1/g), String(slug)).toHaveLength(1);
        const path = commercialPath(slug, language);
        const page = fillPage(template, { ...meta, language, path, englishPath: commercialPath(slug, "en"), arabicPath: commercialPath(slug, "ar"), body: html, data });
        const [trail] = [...page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((match) => JSON.parse(match[1]!) as { "@type": string; itemListElement: { position: number }[] });
        expect(trail!["@type"]).toBe("BreadcrumbList");
        expect(trail!.itemListElement).toHaveLength(slug === null ? 2 : slug.includes("/") ? 4 : 3);
        expect(page).toContain(`<link rel="canonical" href="https://soldindubai.com${path}" />`);
      }
    }
  });

  it("says how many sales, which months, and that rents aren't shown", async () => {
    for (const slug of ["offices", "shops", "offices/business-bay"]) {
      const words = text(draw(await load(slug, "en")));
      expect(words).toMatch(/\d+ sales from \w+ \d{4} to \w+ \d{4}/);
      expect(words).toContain("Rents and yields aren't shown");
      expect(words).toContain("This isn't a valuation");
      expect(words).not.toMatch(/NaN|undefined|Infinity|AED 0\b/);
    }
  });

  it("has no English in Arabic, apart from building names", async () => {
    setLanguage("ar");
    const names = new Set((await getCommercial()).files.office.get("all")!.projects.flatMap((project) => project.name.split(/\W+/)).concat((await getCommercial()).files.shop.get("all")!.projects.flatMap((project) => project.name.split(/\W+/))));
    for (const slug of await all()) {
      const words = (text(draw(await load(slug, "ar"))).match(/[A-Za-z]{2,}/g) ?? []).filter((word) => !names.has(word) && !/^(?:data|dubai|English|Sold|in|Dubai|thealik|com|Ali|Kalantari)$/.test(word));
      expect(words, String(slug)).toEqual([]);
    }
  });

  it("links to the homes of the same area, and back", async () => {
    expect(draw(await load("offices/business-bay", "en"))).toContain('href="/areas/business-bay"');
    const homes = renderToStaticMarkup(<AreaContent data={await areaData("business-bay", "en") as unknown as AreaData} />);
    expect(homes).toContain('href="/commercial/offices/business-bay"');
    expect(homes).toContain('href="/commercial/shops/business-bay"');
  });
});

describe("the list of sales", () => {
  it("shows the same count and medians as the page", async () => {
    const { overview } = await getCommercial();
    const file = (await commercialRecords()).get("commercial-offices-all")!;
    const { meta, commercialSales } = await commercialSalesData("en");
    const words = text(renderToStaticMarkup(<CommercialSalesView places={commercialSales} meta={meta as unknown as PageMeta} initialFile={file} />));
    expect(words).toContain(`Matching sales: ${overview.office.sales}`);
    expect(words).toContain(`AED ${Math.round(overview.office.ready.psf!.median).toLocaleString("en-US")}`);
    expect(words).toContain("Office · Ready");
    expect(words).toContain("Left out: 1 sale.");
  });

  it("shows the sales that aren't counted when asked", async () => {
    const file = (await commercialRecords()).get("commercial-offices-all")!;
    const { meta, commercialSales } = await commercialSalesData("en");
    expect(text(renderToStaticMarkup(<CommercialSalesView places={commercialSales} meta={meta as unknown as PageMeta} initialFile={file} start={{ unusual: true }} />))).toContain("Sales that aren't counted: 1");
  });
});

type Row = { transaction_id: string; area_name_en: string };

describe("matching sales by area", () => {
  it("have the same count in each area as the list it opens, whatever the filters", async () => {
    const { files, places } = await getCommercial();
    for (const kind of ["office", "shop"] as const) for (const start of [{}, { status: "ready" as const, priceTo: 2_000_000, sizeFrom: 1000 }]) {
      const choice = { ...NO_CHOICE, ...start }, file = files[kind].get("all")!, { sales } = matchSales(file, choice);
      const rows = salesByArea(file, sales, places[kind]);
      expect(rows.reduce((sum, row) => sum + row.count, 0)).toBe(sales.length);
      for (const row of rows) expect(row.count, row.place!.id).toBe(matchSales(files[kind].get(row.place!.id)!, choice).sales.length);
      for (const { sides } of rows) for (const side of sides) expect(side.price === null).toBe(side.count < 10);
    }
  });

  it("count in the community that stands for an area, and by the official name when they're outside it", () => {
    // The sample has no communities. JLT stands for Al Thanyah Fifth, with one sale beside it and one in another area.
    const [inside, beside, across, other] = [["1", "Al Thanyah Fifth"], ["2", "Al Thanyah Fifth"], ["3", "Jabal Ali First"], ["4", "Jabal Ali First"]].map(([transaction_id, area_name_en]) => ({ transaction_id: transaction_id!, area_name_en: area_name_en! })) as [Row, Row, Row, Row];
    const placeOf = placesFor([inside, beside, across, other], [
      { id: "jabal-ali-first", kind: "area", place: "Jabal Ali First", sales: [across, other] },
      { id: "jlt", kind: "community", place: "JLT", sales: [inside, across] }, { id: "al-furjan", kind: "community", place: "Al Furjan", sales: [other] },
    ]);
    expect([inside, beside, across, other].map(placeOf)).toEqual([["jlt"], [], ["jabal-ali-first", "jlt"], ["jabal-ali-first"]]);
    // The one beside it keeps its official name, and has no list to open.
    const row = (id: string, area: number): SaleRow => [id, 1, area, -1, 0, 0, 0, 1000, 1_000_000, 1000, 0];
    const file: SalesFile = { slug: "all", from: "2025-12-01", projects: [], areas: [{ name: "Al Thanyah Fifth", arabicName: "", places: ["jlt"] }, { name: "Al Thanyah Fifth", arabicName: "", places: [] }], sales: [row("1", 0), row("5", 0), row("2", 1)] };
    expect(salesByArea(file, file.sales, [{ id: "jlt", name: "JLT", within: null, sales: 2, page: true }]).map(({ place, name, count }) => [place?.id ?? null, name.name, count])).toEqual([["jlt", "Al Thanyah Fifth", 2], [null, "Al Thanyah Fifth", 1]]);
  });

  it("are shown for all of Dubai, and not inside one area", async () => {
    const records = await commercialRecords(), { meta, commercialSales } = await commercialSalesData("en");
    const page = (name: string, start: object) => text(renderToStaticMarkup(<CommercialSalesView places={commercialSales} meta={meta as unknown as PageMeta} initialFile={records.get(name)!} start={start} />));
    expect(page("commercial-offices-all", { status: "ready" })).toContain("Areas with matching sales");
    expect(page("commercial-offices-all", { status: "ready" })).toContain("These are past sales, not units for sale.");
    expect(page("commercial-offices-all", { unusual: true })).not.toContain("Areas with matching sales");
    expect(page("commercial-offices-business-bay", { area: "business-bay" })).not.toContain("Areas with matching sales");
  });

  it("say when an area has none, and show no other area instead", async () => {
    const { meta, commercialSales } = await commercialSalesData("en"), file = (await commercialRecords()).get("commercial-offices-all")!;
    const at = (kind: "office" | "shop") => renderToStaticMarkup(<CommercialSalesView places={{ ...commercialSales, shop: [{ id: "only-shops", name: "Only Shops", within: null, sales: 3, page: false }] }} elsewhere={[{ id: "only-homes", name: "Only Homes" }]} meta={meta as unknown as PageMeta} initialFile={file} start={{ kind, area: kind === "office" ? "only-shops" : "only-homes", priceTo: 2_000_000 }} />);
    expect(text(at("office"))).toContain("There are no office sales in Only Shops in these records.");
    expect(text(at("shop"))).toContain("There are no shop sales in Only Homes in these records.");
    for (const html of [at("office"), at("shop")]) expect(html).not.toMatch(/Matching sales|couldn&#x27;t find/);
    // The area stays in the links, for the kind that has it.
    expect(at("office")).toContain('href="/commercial/sales#kind=shops&amp;area=only-shops&amp;price-to=2000000"');
    expect(at("shop")).toContain('href="/sales#area=only-homes&amp;price-to=2000000"');
  });

  it("know the names of all the areas of homes, and the other way round", async () => {
    const homes = await salesData("en"), commercial = await commercialSalesData("en");
    const ids = (list: { id: string }[]) => list.map(({ id }) => id);
    const both = [...ids(commercial.commercialSales.office), ...ids(commercial.commercialSales.shop)];
    expect(new Set([...both, ...ids(commercial.elsewhere)])).toEqual(new Set([...ids(homes.salesPlaces), ...ids(homes.elsewhere)]));
  });

  it("have no English place names on the Arabic page", async () => {
    setLanguage("ar");
    const file = (await commercialRecords()).get("commercial-offices-all")!, { meta, commercialSales } = await commercialSalesData("ar");
    const html = renderToStaticMarkup(<CommercialSalesView places={commercialSales} meta={meta as unknown as PageMeta} initialFile={file} />);
    const areas = text(/aria-labelledby="by-area-heading">(.*?)<\/ul>/s.exec(html)![1]!);
    expect(areas).toMatch(/\d/);
    expect(areas).not.toMatch(/[A-Za-z]{2,}/);
  });

  it("say when the areas add up to more than the total, and only then", () => {
    const row = (id: string, area: number): SaleRow => [id, 1, area, -1, 0, 0, 0, 1000, 1_000_000, 1000, 0];
    const file: SalesFile = { slug: "all", from: "2025-12-01", projects: [], areas: [{ name: "Al Thanyah Fifth", arabicName: "", places: ["jlt"] }, { name: "Jabal Ali First", arabicName: "", places: ["jabal"] }, { name: "Jabal Ali First", arabicName: "", places: ["jabal", "jlt"] }], sales: [] };
    const places = [["jlt", "JLT"], ["jabal", "Jabal Ali First"]].map(([id, name]) => ({ id: id!, name: name!, within: null, sales: 1, page: false }));
    const words = (sales: SaleRow[]) => text(renderToStaticMarkup(<SalesByArea file={file} sales={sales} places={places} onPick={() => undefined} />));
    expect(words([row("1", 0), row("2", 1)])).not.toMatch(/overlap/);
    expect(words([row("1", 0), row("2", 1), row("3", 2)])).toContain("Some communities overlap official areas");
    setLanguage("ar");
    expect(words([row("1", 0), row("3", 2)])).toContain("تتداخل بعض المجمعات");
  });
});

describe("the table of areas", () => {
  it("sorts by either price, with areas that have none last", async () => {
    const { overview } = await getCommercial(), row = overview.office.areas[0]!;
    const rows = [[10, 5], [null, 9], [30, null], [20, 7]].map(([ready, offPlan], i) => ({ ...row, salesSlug: String(i), ready: ready!, offPlan: offPlan! }));
    const order = (by: Parameters<typeof sortAreas>[1]) => sortAreas(rows, by).map(({ salesSlug }) => salesSlug).join("");
    expect([order("sales"), order("ready-low"), order("ready-high"), order("off-plan-low"), order("off-plan-high")]).toEqual(["0123", "0321", "2301", "0312", "1302"]);
  });
});

describe("rents that aren't shown", () => {
  it("are explained by the kind of page", async () => {
    const [offices, shops] = [text(draw(await load("offices", "en"))), text(draw(await load("shops", "en")))];
    expect(offices).toContain("virtual offices");
    expect(shops).toContain("Some shop rent contracts cover several units");
    expect(shops).not.toContain("virtual offices");
  });
});

describe("a question about offices", () => {
  it("is still refused, with a link to the page that has them", async () => {
    const html = renderToStaticMarkup(<UnsupportedState result={await ask("offices in Business Bay")} onPick={() => undefined} />);
    expect(html).toContain("only covers homes");
    expect(html).toContain('href="/commercial/offices"');
    expect(html).not.toContain('href="/commercial/shops"');
    expect(renderToStaticMarkup(<UnsupportedState result={await ask("land in JVC")} onPick={() => undefined} />)).not.toContain("/commercial");
  });
});

describe("service charges", () => {
  it("are listed for buildings with ready sales, with the year, the source and how many have none", async () => {
    const { pages } = await getCommercial();
    const page = pages.office.find(({ slug }) => slug === "business-bay")!, { rows, buildings } = page.charges!;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(buildings);
    expect(rows.map(({ sales }) => sales)).toEqual(rows.map(({ sales }) => sales).sort((a, b) => b - a));
    expect(rows.reduce((sum, { sales }) => sum + sales, 0)).toBeLessThan(page.ready.count);
    for (const language of ["en", "ar"] as const) {
      setLanguage(language);
      const html = text(draw(await load("offices/business-bay", language)));
      expect(html).toContain(language === "en" ? `${rows.length} of the ${buildings} with ready sales here` : `${rows.length} من أصل ${buildings}`);
      const past = rows.find(({ earlier }) => earlier)!;
      expect(past.earlier).toHaveLength(2);
      expect(html).toContain(language === "en" ? `cost items changed in ${past.year}` : `تغيّرت بنود التكلفة في ${past.year}`);
      expect(html).toContain(language === "en" ? `Budget for ${rows[0]!.year}` : `ميزانية عام ${rows[0]!.year}`);
    }
  });
});

describe("offices and shops on the way", () => {
  const sale = (area: string, project: string, more: Partial<CommercialSale> = {}): CommercialSale => ({ transaction_id: "1", instance_date: "2026-05-01", kind: "office", area_name_en: area, master_project: "", project_name: project, building_name: project, registration: "off-plan", size_sqft: 900, price_aed: 1_800_000, price_per_sqft: 2000, leftOut: null, ...more });
  const many = (count: number, ...args: Parameters<typeof sale>) => Array.from({ length: count }, () => sale(...args));
  const register = (projects: Record<string, number>) => ({ asOf: "2026-12-01", projects: new Map(Object.entries(projects).map(([key, progress]) => [key, { state: "building" as const, progress, planned: "2028-01-01" }])) });
  const build = (sales: CommercialSale[], projects: Record<string, number>) => buildCommercialExtras(sales, { to: "2026-11", register: register(projects), charges: { office: null, shop: null } });

  it("keep two towers of one name in different areas apart", () => {
    const area = (name: string) => [...many(20, name, "Capital One"), ...many(5, name, "B"), ...many(5, name, "C")];
    const found = build([...area("Motor"), ...area("Circle")], { "capital one|Motor": 20, "b|Motor": 1, "c|Motor": 1, "capital one|Circle": 6, "b|Circle": 1, "c|Circle": 1 });
    expect(found.waiting.office["area:Motor"]!.top[0]).toMatchObject({ name: "Capital One", sales: 20, progress: 20 });
    expect(found.waiting.office["area:Circle"]!.top[0]).toMatchObject({ sales: 20, progress: 6 });
    expect(found.completions.office).toMatchObject({ sales: 60, projects: 6 });
  });

  it("leave out projects that aren't in the register, sales that aren't counted, and areas with fewer than three projects", () => {
    const three = [...many(20, "Bay", "A"), ...many(5, "Bay", "B"), ...many(5, "Bay", "C")];
    const all = { "a|Bay": 1, "b|Bay": 1, "c|Bay": 1 };
    expect(build([...three, ...many(60, "Bay", "Polaris", { instance_date: "2025-06-01" }), ...many(3, "Bay", "A", { leftOut: "low" })], all).waiting.office["area:Bay"]).toMatchObject({ sales: 30, projects: 3 });
    expect(build(three, { "a|Bay": 1, "b|Bay": 1 }).waiting.office).toEqual({});
    expect(build(three, all).waiting.shop).toEqual({});
  });

  it("are shown with what they count, and never as late or as a share sold", async () => {
    const overview = (await getCommercial()).overview.office.completions!;
    expect(overview.sales).toBeGreaterThan(0);
    const html = text(draw(await load("offices", "en")));
    expect(html).toContain("Off-plan office sales in unfinished projects");
    const page = (await getCommercial()).pages.office.find(({ onTheWay }) => onTheWay)!;
    const area = text(draw(await load(`offices/${page.slug}`, "en")));
    expect(area).toContain("Offices on the way");
    expect(area).toContain("Progress is for the whole project, which can have homes in it too.");
    expect(area).toContain("Totals can include earlier sales. A project's link shows only its sales from the last 12 months.");
    expect(`${html}${area}`).not.toMatch(/\b(late|delayed|overdue)\b(?! registrations)|% sold|As these homes|A home sold/);
  });
});
