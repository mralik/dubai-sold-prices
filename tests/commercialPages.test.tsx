// The office and shop pages, drawn from the sample data.

import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { fillPage } from "../data/pageFile";
import { areaData } from "../server/areaData";
import { commercialData, commercialKindData, commercialRecords, commercialSalesData, commercialSlugs, getCommercial } from "../server/commercialData";
import { ask } from "../server/ask";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import type { PageMeta } from "../web/src/api";
import { metaFor } from "../web/src/areaMeta";
import { commercialPath, readAreaRoute } from "../web/src/areaRoute";
import { commercialSalesPath, readCommercialChoice, readKind } from "../web/src/commercial";
import { CommercialSalesView } from "../web/src/components/CommercialSalesView";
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

describe("a question about offices", () => {
  it("is still refused, with a link to the page that has them", async () => {
    const html = renderToStaticMarkup(<UnsupportedState result={await ask("offices in Business Bay")} onPick={() => undefined} />);
    expect(html).toContain("only covers homes");
    expect(html).toContain('href="/commercial/offices"');
    expect(html).not.toContain('href="/commercial/shops"');
    expect(renderToStaticMarkup(<UnsupportedState result={await ask("land in JVC")} onPick={() => undefined} />)).not.toContain("/commercial");
  });
});
