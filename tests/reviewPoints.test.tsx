import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { datePage, type PageDates } from "../data/pageDates";
import { fillPage } from "../data/pageFile";
import { SYSTEM_PROMPT } from "../server/claudePlanner";
import { homeMeta } from "../web/src/areaMeta";
import { NotFoundView } from "../web/src/components/NotFoundView";
import { setLanguage } from "../web/src/language";

const template = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
afterEach(() => setLanguage("en"));

describe("the Arabic home page", () => {
  it("is in Arabic before any code runs", () => {
    setLanguage("ar");
    const html = fillPage(template, { ...homeMeta(), language: "ar", path: "/ar", englishPath: "/", arabicPath: "/ar", body: "", data: {} });
    expect(html).toContain('<html lang="ar" dir="rtl"');
    expect(html).toContain('<link rel="canonical" href="https://soldindubai.com/ar" />');
    expect(html.match(/hreflang=/g)).toHaveLength(3);
    expect(html).toContain("/og-ar.png");
    for (const [, text] of html.matchAll(/<(?:title|meta (?:name="description"|property="og:(?:title|description|site_name|image:alt)") content=")[>]?([^<"]+)/g)) expect(text).not.toMatch(/[A-Za-z]/);
  });

  it("matches the English title and description in index.html", () => {
    expect(template).toContain(`<title>${homeMeta().title.replace("&", "&amp;")}</title>`);
    expect(template).toContain(`<meta name="description" content="${homeMeta().description}" />`);
    expect(template).toContain(`<meta property="og:title" content="${homeMeta().socialTitle}" />`);
  });

  it("stays Arabic for a visitor who last used English", () => {
    const script = [...template.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!).find((text) => text.includes('getItem("language")'))!;
    const languageAt = (pathname: string, search = "", saved: string | null = "en") => {
      const page = { lang: "en", dir: "ltr", dataset: {} };
      runInNewContext(script, { URLSearchParams, location: { pathname, search, hash: "", replace: () => undefined }, localStorage: { getItem: (key: string) => (key === "language" ? saved : null) }, navigator: { language: "en" }, window: { matchMedia: () => ({ matches: false }) }, document: { documentElement: page, createElement: () => ({}), head: { appendChild: () => undefined } } });
      return page.lang;
    };
    expect(["/ar", "/ar/", "/ar/areas/jvc"].map((path) => languageAt(path))).toEqual(["ar", "ar", "ar"]);
    expect([languageAt("/"), languageAt("/", "?lang=ar"), languageAt("/", "", "ar"), languageAt("/areas/jvc", "", "ar")]).toEqual(["en", "ar", "ar", "en"]);
  });
});

it("a page keeps its date until its figures change", () => {
  const first: PageDates = {};
  expect(datePage({}, first, "/areas/jvc", { price: 1 }, "2026-12-01")).toBe("2026-12-01");
  const second: PageDates = {};
  expect(datePage(first, second, "/areas/jvc", { price: 1 }, "2026-12-20")).toBe("2026-12-01");
  expect(datePage(second, {}, "/areas/jvc", { price: 2 }, "2027-01-05")).toBe("2027-01-05");
});

it("the skip link comes first and leads to the content", () => {
  for (const [language, text] of [["en", "Skip to content"], ["ar", "انتقل إلى المحتوى"]] as const) {
    setLanguage(language);
    const html = renderToStaticMarkup(<NotFoundView meta={null} />);
    expect(/<a [^>]*>([^<]*)</.exec(html)![1]).toBe(text);
    expect(html).toMatch(/<main id="main" tabindex="-1"/);
  }
});

it("Claude's instructions match whether there are rents", () => {
  expect(SYSTEM_PROMPT).toMatch(/registered rents and gross yields|There is no rental data/);
  expect(SYSTEM_PROMPT).not.toContain("no rental, mortgage");
});
