// What search engines are told about each page: the site's name on the home page, and the breadcrumb trail elsewhere.

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { fillPage, SITE } from "../data/pageFile";
import { renderPage } from "../data/renderPage";
import { securityPolicy } from "../data/securityPolicy";
import { aboutData, legalData } from "../server/aboutData";
import { areaData, pageMeta } from "../server/areaData";
import { MAP_SLUG } from "../server/areaMap";
import { getAreaPages } from "../server/areaPages";
import { buildingData } from "../server/buildingData";
import { compareData } from "../server/compareAreas";
import { findData } from "../server/findArea";
import { marketData } from "../server/market";
import { rentBuyData } from "../server/rentOrBuy";
import { salesData } from "../server/salesRecords";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { homeMeta } from "../web/src/areaMeta";
import { setLanguage, type Language } from "../web/src/language";

const template = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
afterEach(() => setLanguage("en"));

const fill = (path: string, body: string, language: Language = "en", listed = true) => fillPage(template, { title: "t", description: "d", language, path, englishPath: path, arabicPath: path, body, data: {}, listed });
const read = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((match) => JSON.parse(match[1]!));
const draw = async (data: unknown) => await renderPage(<AreaContent data={JSON.parse(JSON.stringify(data)) as AreaData} />);

describe("the site's name", () => {
  it("is on the home page at the root, and nowhere else", () => {
    expect(read(fill("/", "<main></main>"))).toEqual([{ "@context": "https://schema.org", "@type": "WebSite", name: "Sold in Dubai", alternateName: "soldindubai.com", url: `${SITE}/` }]);
    expect(read(fill("/ar", "<main></main>", "ar"))).toEqual([]);
  });

  it("is left off a page that isn't listed", async () => {
    expect(read(fill("/", await draw({ meta: await pageMeta(), notFound: true }), "en", false))).toEqual([]);
  });

  it("needs no change to the security policy", () => {
    expect(securityPolicy(fill("/", "<main></main>"))).toBe(securityPolicy(template));
  });
});

describe("the breadcrumb trail", () => {
  it("names an area page's steps in order, with full addresses", async () => {
    const [area] = await getAreaPages();
    const [trail] = read(fill(`/areas/${area!.slug}`, await draw(await areaData(area!.slug, "en"))));
    expect(trail).toEqual({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home page", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Areas", item: `${SITE}/areas` },
      { "@type": "ListItem", position: 3, name: area!.name, item: `${SITE}/areas/${area!.slug}` },
    ] });
  });

  it.each(["en", "ar"] satisfies Language[])("is on every other kind of page (%s)", async (language) => {
    setLanguage(language);
    const pages = {
      areas: await areaData(null, language), map: await areaData(MAP_SLUG, language), buildings: await buildingData(null, language), rent: await rentBuyData(language),
      compare: await compareData(language, "areas"), compareBuildings: await compareData(language, "buildings"), find: await findData(language),
      market: await marketData(), sales: await salesData(language), about: await aboutData(), privacy: await legalData("privacy"), terms: await legalData("terms"),
    };
    for (const [name, data] of Object.entries(pages)) {
      const found = read(fill(`${language === "ar" ? "/ar" : ""}/${name}`, await draw(data), language));
      expect(found, name).toHaveLength(1);
      const steps = found[0].itemListElement as { name: string; item: string }[];
      expect(steps.length, name).toBeGreaterThan(1);
      expect(steps[0]!.item).toBe(`${SITE}${language === "ar" ? "/ar" : "/"}`);
      for (const step of steps) {
        expect(step.item).not.toContain("?");
        if (language === "ar") expect(step.name, name).not.toMatch(/[A-Za-z]/);
      }
    }
  });

  it("reads names with marks in them, and can't be closed early by one", () => {
    const body = '<nav aria-label="x"><a href="/?lang=en" class="a">Home page</a><svg></svg><span aria-current="page" class="text-ink-300"><bdi>Bay &amp; Sea &lt;/script&gt; O&#x27;Clock</bdi></span></nav>';
    const html = fill("/buildings/x", body);
    expect(read(html)[0].itemListElement[1].name).toBe("Bay & Sea </script> O'Clock");
  });
});

describe("the home page's description", () => {
  it.each(["en", "ar"] satisfies Language[])("says prices, rents and yields, and fits in a search result (%s)", (language) => {
    setLanguage(language);
    const { description } = homeMeta();
    expect(description.length).toBeLessThanOrEqual(165);
    for (const word of language === "ar" ? ["أسعار العقارات في دبي", "الإيجارات", "العائد"] : ["Dubai property prices", "rents", "gross rental yields", "Arabic"]) expect(description).toContain(word);
  });

  it("is the same in index.html", () => {
    expect(template.split(`content="${homeMeta().description}"`)).toHaveLength(3);
  });
});
