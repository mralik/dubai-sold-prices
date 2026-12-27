import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { cardKey } from "../data/drawCards";
import { fillPage } from "../data/pageFile";
import { arabicAreaPage, getAreaPages } from "../server/areaPages";
import { arabicBuildingPage, getBuildingPages } from "../server/buildingPages";
import { PlaceCard } from "../web/src/components/PlaceCard";
import { aed } from "../web/src/format";
import { setLanguage } from "../web/src/language";
import { placeCard } from "../web/src/placeCard";

afterEach(() => setLanguage("en"));

const everyPage = async () => [...await getAreaPages(), ...await getBuildingPages()];

describe("preview pictures", () => {
  it("show the page's own figures", async () => {
    let yields = 0;
    for (const page of await everyPage()) {
      const card = placeCard(page);
      if (!page.main) { expect(card).toBeNull(); continue; }
      const values = card!.figures.map((figure) => figure.value);
      expect(values.join(" ")).not.toMatch(/–|NaN|null|undefined/);
      expect([page.main.ready.median, page.main.offPlan.median, page.main.all.median].map(aed)).toContain(values[0]);
      if (page.mainYield === null) { expect(values).toHaveLength(2); continue; }
      yields++;
      // The yield belongs to ready homes, so the price beside it does too.
      const rent = page.rent!.rows.find((row) => row.type === page.main!.type && row.rooms === page.main!.rooms)!.new.rent;
      expect(values).toEqual([aed(page.main.ready.median), aed(rent), `${page.mainYield.toFixed(1)}%`]);
      expect(card!.figures[0]!.label).toBe("Median ready price");
    }
    expect(yields).toBeGreaterThan(0);
  });

  it("name a building's area", async () => {
    const [page] = await getBuildingPages();
    const html = renderToStaticMarkup(<PlaceCard card={placeCard(page!)!} />);
    expect(html).toContain(page!.name);
    expect(html).toContain(page!.areaName);
  });

  it("are in Arabic, apart from names", async () => {
    setLanguage("ar");
    const pages = [...(await getAreaPages()).map(arabicAreaPage), ...(await getBuildingPages()).map(arabicBuildingPage)];
    for (const page of pages.filter((item) => item.main)) {
      const html = renderToStaticMarkup(<PlaceCard card={placeCard(page)!} />);
      expect(html).toContain('dir="rtl"');
      expect(html.replace(/<bdi[^>]*>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
    }
  });

  it("get a new address when a figure changes, and only then", async () => {
    const card = placeCard((await getAreaPages())[0]!)!;
    const key = (sales: string) => cardKey(renderToStaticMarkup(<PlaceCard card={{ ...card, sales }} />));
    expect(key("10 sales")).toBe(key("10 sales"));
    expect(key("10 sales")).not.toBe(key("11 sales"));
  });

  it("replace the site's picture on their page only", () => {
    const template = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
    const page = { title: "", description: "", language: "en" as const, path: "/areas/jvc", englishPath: "/areas/jvc", arabicPath: "/ar/areas/jvc", body: "", data: {} };
    const html = fillPage(template, { ...page, image: { url: "https://dubai.thealik.com/cards/en/areas/jvc.jpg?v=1", alt: 'JVC "1-bed"' } });
    expect(html.match(/property="og:image" content="([^"]*)"/)![1]).toBe("https://dubai.thealik.com/cards/en/areas/jvc.jpg?v=1");
    expect(html).toContain('property="og:image:alt" content="JVC &quot;1-bed&quot;"');
    expect(fillPage(template, page)).toContain('content="https://dubai.thealik.com/og.png?v=2"');
  });
});
