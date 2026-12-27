import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import app from "../server/app";
import { projectSubtitle } from "../server/projectLabel";
import { MAP_HEIGHT, MAP_WIDTH } from "../server/mapFrame";
import type { Meta } from "../web/src/api";
import { Header } from "../web/src/components/Header";
import { Examples } from "../web/src/components/Examples";
import HomeMap from "../web/src/components/HomeMap";
import { HomeTools } from "../web/src/components/HomeTools";
import { SearchBox } from "../web/src/components/SearchBox";
import { setLanguage } from "../web/src/language";
import { readAnswerSearch } from "../web/src/shareLink";

afterEach(() => setLanguage("en"));

const getMeta = async () => await (await app.request("/api/meta")).json() as Meta;
const withSpots = async () => (await getMeta()).areaPages!.filter((area) => area.spot);
/** Without the map credit, which stays in English, as on the full map. */
const words = (html: string) => html.replace(/<p[^>]*>©[\s\S]*?<\/p>/, "").replace(/<[^>]+>/g, " ");

describe("the home page", () => {
  it("gives the small map a point and 1-bed figures for each place", async () => {
    const areas = await withSpots();
    expect(areas.length).toBeGreaterThan(3);
    for (const { name, spot } of areas) {
      expect(spot!.x > 0 && spot!.x < MAP_WIDTH && spot!.y > 0 && spot!.y < MAP_HEIGHT, name).toBe(true);
      expect(spot!.sales, name).toBeGreaterThanOrEqual(10);
      expect(spot!.psf, name).toBeGreaterThan(0);
    }
  });

  it("draws every place, credits OpenStreetMap and opens the full map", async () => {
    const areas = await withSpots();
    const html = renderToStaticMarkup(<HomeMap areas={areas} />);
    expect(html.match(/<circle/g)).toHaveLength(areas.length);
    expect(html).toContain('href="/areas/map"');
    expect(html).toContain("OpenStreetMap contributors");
  });

  it("links to each tool, in the visitor's language", () => {
    const links = () => [...renderToStaticMarkup(<HomeTools onCheckPrice={() => undefined} />).matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    expect(links()).toEqual(["/find", "#question", "/rent-or-buy", "/compare", "/areas", "/buildings", "/sales"]);
    setLanguage("ar");
    expect(links()).toEqual(["/ar/find", "#question", "/ar/rent-or-buy", "/ar/compare", "/ar/areas", "/ar/buildings", "/ar/sales"]);
  });

  it("can be asked before its code has loaded", () => {
    const question = "Is AED 1.2M fair for a 1-bed apartment in JVC?";
    const html = () => renderToStaticMarkup(<><Examples examples={[question]} onPick={() => undefined} /><SearchBox value="" onChange={() => undefined} onSubmit={() => undefined} loading={false} /></>);
    const link = /<a href="([^"]+)"/.exec(html())![1]!;
    expect(link.startsWith("/?q=")).toBe(true);
    expect(readAnswerSearch(link.slice(1)).question).toBe(question);
    expect(html()).toMatch(/<form[^>]*action="\/"/);
    expect(html()).toMatch(/<input[^>]*name="q"/);
    expect(html()).not.toMatch(/<button[^>]*disabled=/);
    setLanguage("ar");
    expect(html()).toMatch(/<a href="\/ar\?q=/);
    expect(html()).toMatch(/<form[^>]*action="\/ar"/);
  });

  it("has no English in Arabic", async () => {
    // A few places in the sample data have no Arabic name.
    const areas = (await withSpots()).filter((area) => !/[A-Za-z]/.test(area.arabicName));
    expect(areas.length).toBeGreaterThan(3);
    setLanguage("ar");
    const html = renderToStaticMarkup(<><HomeMap areas={areas} /><HomeTools onCheckPrice={() => undefined} /></>);
    expect(words(html)).not.toMatch(/[A-Za-z]/);
    expect(html).toContain('href="/ar/areas/map"');
  });

  it("keeps an Arabic page's menu in Arabic before its code loads", async () => {
    const meta = await getMeta();
    setLanguage("ar");
    const html = renderToStaticMarkup(<Header meta={meta} languageHref="/areas/jvc" />);
    expect(html).toContain('href="/ar/areas"');
    expect(html).toContain('href="/ar/areas/map"');
    expect(html).not.toContain('href="/areas"');
    expect(html).toMatch(/href="\/areas\/jvc"[^>]*>English</);
  });

  it("names the reader in the header only when it's Claude", async () => {
    const meta = await getMeta();
    expect(renderToStaticMarkup(<Header meta={meta} languageHref="/ar" />)).not.toMatch(/reader|Claude/);
    expect(renderToStaticMarkup(<Header meta={{ ...meta, planner: "claude", model: "a-model" }} languageHref="/ar" />)).toContain("Claude");
  });

  it("writes all-caps project names normally", () => {
    expect(projectSubtitle([{ master: "", project: "RAW DISTRICT 2 BY IMTIAZ" }])).toBe("mostly Raw District 2 by Imtiaz");
    expect(projectSubtitle([{ master: "", project: "DAMAC DISTRICT" }])).toBe("mostly DAMAC District");
  });
});
