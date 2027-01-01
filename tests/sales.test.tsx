// The page that lists every sale: its files, filters, address and links.

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import app from "../server/app";
import { getAreaPages } from "../server/areaPages";
import { ask } from "../server/ask";
import { query } from "../server/database";
import type { SaleRow, SalesFile } from "../server/saleRows";
import { salesData, salesFile, salesLinks, salesSlugs } from "../server/salesRecords";
import type { Meta } from "../web/src/api";
import { readAreaRoute } from "../web/src/areaRoute";
import { readExactSize } from "../web/src/priceCheck";
import { RecordsTable } from "../web/src/components/RecordsTable";
import { SalesView } from "../web/src/components/SalesView";
import { setLanguage } from "../web/src/language";
import { allSalesHref, inOrder, summarise, buildingsIn, choiceHash, dateOf, matchSales, NO_CHOICE, pageNumbers, readChoice, salesBehind, salesPath, type SalesChoice } from "../web/src/sales";

afterEach(() => setLanguage("en"));

const row = (id: string, day: number, change: Partial<Record<number, number>> = {}): SaleRow => Object.assign([id, day, 0, 0, 0, 1, 0, 800, 1_000_000, 1250, 0], change) as SaleRow;
/** From 1 December 2025: day 31 is 1 January. */
const file: SalesFile = {
  slug: "jvc", from: "2025-12-01", areas: [{ name: "Al Barsha South Fourth", arabicName: "البرشاء جنوب الرابعة" }],
  projects: [{ slug: "tower-a", name: "Tower A", arabicName: "برج أ", page: "tower-a" }, { slug: "tower-b", name: "Tower B", arabicName: "برج ب" }],
  sales: [
    row("5", 40), row("4", 31, { 3: 1, 6: 1, 8: 2_000_000, 9: 2500 }), row("3", 30, { 5: 0, 7: 400, 8: 500_000 }),
    row("2", 10, { 3: -1, 4: 1, 5: 4, 7: 3000, 8: 4_000_000, 9: 1333 }), row("1", 0, { 8: 90_000, 9: 113, 10: 1 }),
  ],
};
const ids = (choice: Partial<SalesChoice>) => matchSales(file, { ...NO_CHOICE, ...choice }).sales.map((sale) => sale[0]).join("");

describe("the filters", () => {
  it("leaves out unusually low prices, counts them, and can show them alone", () => {
    expect(ids({})).toBe("5432");
    expect(matchSales(file, NO_CHOICE).unusual).toBe(1);
    expect(ids({ unusual: true })).toBe("1");
    expect(matchSales(file, { ...NO_CHOICE, type: "villa" }).unusual).toBe(0);
  });

  it("filters by building, home, status, price and size, limits included", () => {
    expect(ids({ building: "tower-b" })).toBe("4");
    expect(ids({ type: "villa" })).toBe("2");
    expect(ids({ beds: "studio" })).toBe("3");
    expect(ids({ status: "off-plan" })).toBe("4");
    expect(ids({ priceFrom: 1_000_000, priceTo: 2_000_000 })).toBe("54");
    expect(ids({ priceFrom: 2_000_000, priceTo: 1_000_000 })).toBe("54");
    expect(ids({ sizeTo: 800 })).toBe("543");
  });

  it("puts limits given the wrong way round in order", () => {
    expect(inOrder({ ...NO_CHOICE, priceFrom: 1_200_000, priceTo: 900_000, sizeFrom: 5, from: "2026-03", to: "2026-01" })).toEqual({ ...NO_CHOICE, priceFrom: 900_000, priceTo: 1_200_000, sizeFrom: 5, from: "2026-01", to: "2026-03" });
    expect(choiceHash(readChoice("#size-from=900&size-to=700"))).toBe("#size-from=700&size-to=900");
  });

  it("covers whole months", () => {
    expect(dateOf(file, file.sales[1]!)).toBe("2026-01-01");
    expect(ids({ from: "2026-01" })).toBe("54");
    expect(ids({ to: "2025-12" })).toBe("32");
    expect(ids({ from: "2026-01", to: "2025-12" })).toBe("5432");
  });

  it("sorts", () => {
    expect(ids({ sort: "oldest" })).toBe("2345");
    expect(ids({ sort: "price-low" })).toBe("3542");
    expect(ids({ sort: "size-large" })).toBe("2543");
    expect(ids({ sort: "sqft-high" })).toBe("4253");
  });

  it("lists the buildings, without the unusual sales", () => {
    expect(buildingsIn(file).map(({ slug, sales }) => [slug, sales])).toEqual([["tower-a", 2], ["tower-b", 1]]);
  });
});

describe("the summary", () => {
  const sales = [...Array.from({ length: 10 }, (_, i) => row(`r${i}`, 1, { 8: (i + 1) * 100_000, 7: 500 + i, 9: 1000 + i })), row("o", 1, { 6: 1 })];

  it("gives medians of every matching sale, ready and off-plan apart, and none from a few sales", () => {
    expect(summarise(sales)).toEqual([{ offPlan: false, count: 10, price: 550_000, perSqft: 1004.5, size: 504.5 }, { offPlan: true, count: 1, price: null, perSqft: null, size: null }]);
    expect(summarise([])).toEqual([]);
  });

  it("matches the figures on the area pages", async () => {
    for (const page of (await getAreaPages()).slice(0, 12)) {
      const listed = (await salesFile(page.slug))!;
      for (const home of page.homes) for (const group of summarise(matchSales(listed, { ...NO_CHOICE, beds: home.rooms, type: home.type === "apartment" ? "apartment" : "villa" }).sales)) {
        // The sample data has townhouses, which the page lists with villas.
        if (home.type !== "apartment") continue;
        const side = group.offPlan ? home.offPlan : home.ready;
        expect([group.count, group.price && Math.round(group.price)], `${page.slug} ${home.home}`).toEqual([side.count, side.median]);
      }
    }
  });
});

describe("the address", () => {
  it("has a page in each language", () => {
    expect(readAreaRoute("/sales")).toEqual({ section: "sales", language: "en", slug: null });
    expect(readAreaRoute("/ar/sales/")).toEqual({ section: "sales", language: "ar", slug: null });
    expect(readAreaRoute("/salesman")).toBeNull();
  });

  it("keeps every choice, and nothing that wasn't chosen", () => {
    const choice: SalesChoice = { area: "jvc", building: "tower-a", type: "apartment", beds: "5+", status: "ready", priceFrom: 1, priceTo: 2_000_000, sizeFrom: 637.5, sizeTo: 900, from: "2026-01", to: "2026-03", sort: "price-low", page: 3, unusual: true };
    expect(readChoice(choiceHash(choice))).toEqual(choice);
    expect(choiceHash(NO_CHOICE)).toBe("");
    expect(salesPath("ar", { area: "jvc", page: 1 })).toBe("/ar/sales#area=jvc");
  });

  it("ignores what it can't read", () => {
    expect(readChoice("#area=<b>&type=castle&beds=9&price-from=-5&size-to=abc&from=2026-13&sort=x&page=0")).toEqual(NO_CHOICE);
  });

  it("shows the first, last and nearby pages", () => {
    expect(pageNumbers(1, 94)).toEqual([1, 2, 3, 4, 0, 94]);
    expect(pageNumbers(50, 94)).toEqual([1, 0, 49, 50, 51, 0, 94]);
    expect(pageNumbers(94, 94)).toEqual([1, 0, 91, 92, 93, 94]);
    expect(pageNumbers(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageNumbers(1, 1)).toEqual([1]);
  });
});

describe("the files", () => {
  it("hold every sale, with the same counts as the area pages", async () => {
    const found = new Set<string>();
    for (const slug of await salesSlugs()) for (const sale of (await salesFile(slug))!.sales) found.add(sale[0]);
    const [all] = await query<{ n: number }>("SELECT count(*) AS n FROM sales");
    expect(found.size).toBe(all!.n);
    for (const page of await getAreaPages()) expect(matchSales((await salesFile(page.slug))!, NO_CHOICE).sales.length, page.slug).toBe(page.sales);
    expect(await salesFile("nowhere")).toBeNull();
  });

  it("offer the same places in both languages", async () => {
    const [en, ar] = [await salesData("en"), await salesData("ar")];
    expect(ar.salesPlaces.map((place) => place.id)).toEqual(en.salesPlaces.map((place) => place.id));
    expect(ar.salesPlaces[0]!.name).not.toMatch(/[A-Za-z]/);
  });
});

describe("the page", () => {
  const places = [{ id: "jvc", name: "JVC", within: null, sales: 4, page: true }];
  const draw = (start: Partial<SalesChoice> = {}) => renderToStaticMarkup(<SalesView places={places} meta={null} start={start} initialFile={file} />);

  it("switches to offices and shops with the area and filters, but not with what they don't have", () => {
    const html = draw({ area: "jvc", building: "tower-a", type: "apartment", beds: "1", status: "ready", priceTo: 2_000_000, sizeFrom: 500, from: "2026-01", sort: "price-low", page: 2 });
    const rest = "area=jvc&amp;status=ready&amp;price-to=2000000&amp;size-from=500&amp;from=2026-01&amp;sort=price-low";
    expect(html).toContain(`href="/commercial/sales#${rest}"`);
    expect(html).toContain(`href="/commercial/sales#kind=shops&amp;${rest}"`);
    expect(html).toMatch(/aria-current="page"[^>]*>Homes</);
  });

  it("doesn't take along an area nobody chose", () => {
    const html = draw({ priceTo: 2_000_000 });
    expect(html).toContain('href="/commercial/sales#price-to=2000000"');
    expect(html).toContain("one area at a time");
    expect(draw({ area: "jvc" })).not.toContain("one area at a time");
  });

  it("says when an area has no homes, and shows no others", () => {
    const html = renderToStaticMarkup(<SalesView places={places} elsewhere={[{ id: "port-saeed", name: "Port Saeed" }]} meta={null} start={{ area: "port-saeed" }} initialFile={file} />);
    expect(html).toContain("There are no home sales in Port Saeed in these records.");
    expect(html).not.toContain("Matching sales");
    expect(html).not.toContain("Tower A");
    expect(html).toContain('href="/commercial/sales#area=port-saeed"');
  });

  it("lists the matching sales with exact prices and what was left out", () => {
    const html = draw();
    for (const part of ["Matching sales: 4", "AED 1,000,000", "Tower A", "No project name", "1 sale registered far below", 'href="/buildings/tower-a"', "Transaction number"]) expect(html, part).toContain(part);
    expect(html).not.toContain("AED 90,000");
    expect(draw({ unusual: true })).toContain("AED 90,000");
  });

  it("shows the usual figures, and says when they mix homes", () => {
    const many = { ...file, sales: Array.from({ length: 30 }, (_, i) => row(`s${i}`, 60 - i)) };
    const page = (start: Partial<SalesChoice>) => renderToStaticMarkup(<SalesView places={places} meta={null} start={start} initialFile={many} />);
    expect(page({})).toContain("Median price");
    expect(page({})).toContain("This mixes different kinds of homes");
    expect(page({ type: "apartment", beds: "1" })).not.toContain("This mixes");
  });

  it("shows a size limit exactly as it's used", () => {
    const html = draw({ sizeFrom: 722.5, sizeTo: 1977.53, priceTo: 1_200_000 });
    for (const value of ["722.5", "1,977.53", "1,200,000"]) expect(html).toContain(`value="${value}"`);
    expect(readExactSize("722.5")).toBe(722.5);
    expect(readExactSize("1,977.53")).toBe(1977.53);
    expect(readExactSize("70 sqm")).toBe(753.47);
  });

  it("works out the price per sq m from the price and the size", () => {
    const luma = { ...file, sales: [row("1", 1, { 7: 880.27, 8: 1_332_988, 9: 1514.29 })] };
    expect(renderToStaticMarkup(<SalesView places={places} meta={null} initialFile={luma} />)).toContain("AED 16,300 per sq m");
  });

  it("says when a link's area or building isn't here", () => {
    expect(draw({ area: "nowhere" })).toContain("find this area. Showing JVC instead.");
    expect(draw({ area: "jvc", building: "nowhere" })).toContain("find this building. Showing all buildings in JVC instead.");
    expect(draw({ area: "jvc", building: "tower-a" })).not.toContain("find this");
  });

  it("says so when nothing matches", () => {
    expect(draw({ beds: "4", type: "apartment" })).toContain("No sales match all of these choices");
  });

  it("shows 25 sales a page, and never a page past the last", () => {
    const many = { ...file, sales: Array.from({ length: 60 }, (_, i) => row(`s${i}`, 60 - i)) };
    const page = (at: number) => renderToStaticMarkup(<SalesView places={places} meta={null} start={{ page: at }} initialFile={many} />);
    expect(page(1).match(/Transaction number/g)).toHaveLength(25);
    expect(page(99)).toContain("Showing 51 to 60");
  });

  it("is all Arabic in Arabic", () => {
    setLanguage("ar");
    const arabicPlaces = [{ ...places[0]!, name: "قرية جميرا الدائرية" }];
    const html = renderToStaticMarkup(<SalesView places={arabicPlaces} meta={null} initialFile={file} />);
    expect(/<main[\s\S]*<\/main>/.exec(html)![0].replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });
});

describe("the link under an answer", () => {
  const meta = async () => await (await app.request("/api/meta")).json() as Meta;

  it.each(["1-bed apartments in JVC", "ready apartments in JVC over 700 sq ft", "off-plan apartments in JVC under 1.5M", "is 1.2M fair for a 1 bed in JVC", "is 1.2M fair for a 750 sq ft 1 bed in JVC"])("opens exactly the sales behind it: %s", async (question) => {
    const result = await ask(question);
    const choice = salesBehind(result, await meta())!;
    const total = result.budget ? result.budget.rows.reduce((sum, item) => sum + item.within, 0) : result.summary!.count;
    expect(matchSales((await salesFile(choice.area!))!, readChoice(choiceHash(choice))).sales).toHaveLength(total);
    const href = allSalesHref(result, await meta())!;
    const html = renderToStaticMarkup(<RecordsTable result={result} allHref={href} />);
    // Phones start with 8 of them, and say so.
    const all = total.toLocaleString("en-US");
    const text = (shown: number) => (question.includes("fair for a 750 sq ft") ? `${shown} of ${all}: sizes within 5% first, newest first` : `Latest ${shown} of ${all}`);
    expect(html).toContain(`<span class="sm:hidden">${text(8)}</span><span class="hidden sm:inline">${text(result.records.length)}</span>`);
    expect(html).toContain(`Show ${result.records.length - 8} more`);
    if (total > result.records.length) expect(html).toContain("View all matching sales");
  });

  it("isn't there for a comparison", async () => {
    const both = await ask("1 bed vs 2 bed in JVC");
    expect(salesBehind(both, await meta())).toBeNull();
    expect(renderToStaticMarkup(<RecordsTable result={both} />)).not.toContain("View all matching sales");
  });

  it("leads from a building to a list of exactly its own sales", async () => {
    for (const [slug, [area, building]] of await salesLinks()) {
      const listed = (await salesFile(area))!;
      expect(matchSales(listed, { ...NO_CHOICE, area, building }).sales.length, slug).toBeGreaterThan(0);
    }
  });
});
