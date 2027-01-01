import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import "../server/db";
import { aboutData, legalData } from "../server/aboutData";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { aboutDataPath, readAreaRoute } from "../web/src/areaRoute";
import { AboutDataView } from "../web/src/components/AboutDataView";
import { Footer } from "../web/src/components/Footer";
import type { PageMeta } from "../web/src/api";
import { inOtherLanguage, setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const data = async () => await aboutData() as unknown as AreaData;
const real = async (): Promise<PageMeta> => ({ ...(await data()).meta, sampleData: false, dataFrom: "2025-12", dataTo: "2026-11", historyFrom: "2015", latestTransactionDate: "2026-11-30", totalSales: 142620, rents: { from: "2013", windowFrom: "2025-12", windowTo: "2026-11" } });
const words = (html: string) => html.replace(/<bdi>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/[a-z]+>/g, "").replace(/<[^>]+>/g, " ");

describe("the page about the data", () => {
  it("has an address and a title in each language", async () => {
    expect(readAreaRoute("/about-data")).toEqual({ section: "about-data", language: "en", slug: null });
    expect(readAreaRoute(aboutDataPath("ar"))).toEqual({ section: "about-data", language: "ar", slug: null });
    expect(metaFor(await data()).title).toBe("Dubai property data sources and methodology · Sold in Dubai");
    expect(metaFor(await data()).description.length).toBeLessThanOrEqual(165);
    expect(renderToStaticMarkup(<AreaContent data={await data()} />)).toContain("sample runs to");
  });

  it("gives the dates and counts of the data, and links to both sources", async () => {
    const html = renderToStaticMarkup(<AboutDataView commercial={{ offices: 5000, shops: 1000 }} meta={await real()} />);
    for (const text of ["December 2025", "November 2026", "since 2015", "142,620 sales of homes", "5,000 office sales and 1,000 shop sales", "since 2013", "data.dubai/en/l/470061", "data.dubai/en/l/468586", 'id="privacy"', "Not affiliated"]) expect(html, text).toContain(text);
  });

  it("stays at the same part when the language changes", () => {
    expect(inOtherLanguage("/ar/about-data", "#faq")).toBe("/ar/about-data#faq");
    expect(inOtherLanguage("/ar/about-data", "")).toBe("/ar/about-data");
    expect(inOtherLanguage("/ar/market#homes=villas", "#homes=apartments")).toBe("/ar/market#homes=villas");
  });

  it("is in Arabic too", async () => {
    setLanguage("ar");
    const html = renderToStaticMarkup(<AboutDataView commercial={{ offices: 5000, shops: 1000 }} meta={await real()} />);
    expect(words(html.slice(html.indexOf('<main'), html.indexOf("</main>"))).match(/[A-Za-z]{2,}/g)).toBeNull();
  });

  it("says what the code does about logs and the human check", () => {
    const worker = readFileSync("worker/index.ts", "utf8");
    expect([...worker.matchAll(/console\.log\((.*)\);/g)].map((line) => line[1])).toEqual(["JSON.stringify({ language, filtered: filters !== \"\", rowsRead })"]);
    expect(readFileSync("worker/human.ts", "utf8")).toMatch(/PASS_SECONDS = 12 \* 60 \* 60|PASS_SECONDS = 43_?200/);
  });
});

describe("the privacy policy and the terms", () => {
  it.each(["privacy", "terms"] as const)("%s has an address, a title and every word in both languages", async (kind) => {
    expect(readAreaRoute(`/ar/${kind}`)).toEqual({ section: kind, language: "ar", slug: null });
    const page = { ...await legalData(kind), meta: await real() } as unknown as AreaData;
    const english = renderToStaticMarkup(<AreaContent data={page} />);
    for (const text of ["thealik.com/#contact", ...(kind === "privacy" ? ["30 Dec 2026", "Anyone with the link can read it", "Messages you send", "workers-ai/platform/data-usage/"] : ["28 Dec 2026", "not a valuation"])]) expect(english, text).toContain(text);
    expect(metaFor(page).title).toContain(kind === "privacy" ? "Privacy policy" : "Terms of use");
    setLanguage("ar");
    const html = renderToStaticMarkup(<AreaContent data={page} />);
    expect(words(html.slice(html.indexOf("<main"), html.indexOf("</main>"))).match(/[A-Za-z]{2,}/g)).toBeNull();
  });

  it("keeps a visitor's question out of the logs, as the policy says", () => {
    // An answer's address holds the question, and request logs record the Referer header and the address.
    for (const file of ["data/cfHeaders.ts", "worker/index.ts"]) expect(readFileSync(file, "utf8"), file).toMatch(/Referrer-Policy"?: "?strict-origin["\n]/);
    expect(readFileSync("wrangler.jsonc", "utf8")).toContain('"redact_query_string": true');
  });
});

describe("the footer", () => {
  it("links to every main page, in the page's language", async () => {
    for (const [language, start] of [["en", ""], ["ar", "/ar"]] as const) {
      setLanguage(language);
      const html = renderToStaticMarkup(<Footer meta={await real()} />);
      const links = [...html.matchAll(/href="(\/[^"]*)"/g)].map((link) => link[1]);
      expect(links).toEqual([...["areas", "buildings", "areas/map", "commercial", "market", "sales"].map((page) => `${start}/${page}`), `${start || "/"}#question`, ...["find", "compare", "compare/buildings", "rent-or-buy", "saved", "about-data", "about-data#faq", "about-data#creator", "privacy", "terms"].map((page) => `${start}/${page}`)]);
    }
    expect(words(renderToStaticMarkup(<Footer meta={await real()} />)).replace("data.dubai", "").match(/[A-Za-z]{2,}/g)).toBeNull();
  });

  it("keeps the credit the data licence asks for, and who built the site", async () => {
    const html = renderToStaticMarkup(<Footer meta={await real()} />);
    for (const text of ["Source: Dubai Land Department", 'href="https://data.dubai/en/l/470061"', "Open Data License", "Not affiliated with or endorsed by", "not a valuation", ">thealik.com<", "Data to November 2026", "142,620 sales"]) expect(html, text).toContain(text);
  });
});
