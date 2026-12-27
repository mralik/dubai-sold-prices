import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { keepPreloads } from "../data/fontPreloads";
import { Header } from "../web/src/components/Header";
import { FindView } from "../web/src/components/FindView";
import { findData } from "../server/findArea";
import { keepAmounts } from "../web/src/format";
import { getLanguage, setLanguage } from "../web/src/language";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
afterEach(() => { vi.unstubAllGlobals(); setLanguage("en"); });

describe("fonts", () => {
  it("come from the site, never from Google", () => {
    for (const file of ["../web/index.html", "../web/src/index.css", "../web/src/fonts.css"]) expect(read(file)).not.toMatch(/googleapis|gstatic/);
  });

  it("draw AED as the dirham symbol, from the site's own copies", () => {
    const css = read("../web/src/fonts.css");
    for (const family of ["inter", "plus-jakarta-sans"]) {
      expect(css).toContain(`url("./fonts/${family}-latin-wght-normal.woff2")`);
      // The copy is the package's font plus one shape, so it's a little larger or smaller but never the same file.
      const copy = readFileSync(new URL(`../web/src/fonts/${family}-latin-wght-normal.woff2`, import.meta.url));
      expect(copy.subarray(0, 4).toString()).toBe("wOF2");
      expect(copy.equals(readFileSync(new URL(`../node_modules/@fontsource-variable/${family}/files/${family}-latin-wght-normal.woff2`, import.meta.url)))).toBe(false);
    }
  });

  it("loads early only the fonts of the page's language", () => {
    const tag = (language: string) => `<link rel="preload" as="font" href="/static/${language}.woff2" crossorigin data-fonts="${language}">`;
    const html = `<head>${tag("en")}${tag("ar")}</head>`;
    expect(keepPreloads(html, "en")).toBe(`<head>${tag("en")}</head>`);
    expect(keepPreloads(html, "ar")).toBe(`<head>${tag("ar")}</head>`);
  });
});

describe("the share image", () => {
  it("is made without fetching a data: address, which the security policy blocks", () => {
    const code = read("../web/src/components/ShareCardButton.tsx");
    expect(code).toContain("toBlob(node");
    expect(code).not.toMatch(/fetch\(dataUrl|toPng/);
  });
});

describe("for screen readers", () => {
  it("the logo link has its name, on phones too", () => {
    const logo = /<a href="\/"[\s\S]*?<\/a>/.exec(renderToStaticMarkup(<Header meta={null} languageHref="/ar" />))![0];
    expect(logo).toContain("Sold in Dubai");
    expect(logo).not.toMatch(/sr-only|class="hidden[^"]*">Sold in Dubai/);
  });

  it("the Find page's list has a real heading, with the count announced inside it", async () => {
    const data = await findData("en");
    const html = renderToStaticMarkup(<FindView places={data.find} history={data.offPlanHistory} meta={null} />);
    expect(html).toMatch(/<h2 id="matches-heading"(?![^>]*role=)[^>]*><span role="status">/);
  });
});

describe("the saved language", () => {
  const stub = () => {
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", { setItem: (key: string, value: string) => saved.set(key, value), getItem: (key: string) => saved.get(key) ?? null });
    vi.stubGlobal("document", { documentElement: {}, querySelector: () => null, createElement: () => ({}), head: { append: () => {} }, title: "" });
    return saved;
  };

  it("changes when the visitor chooses, but not when a link opens in Arabic", () => {
    const saved = stub();
    setLanguage("ar", false);
    expect(getLanguage()).toBe("ar");
    expect(saved.has("language")).toBe(false);
    setLanguage("en");
    setLanguage("ar");
    expect(saved.get("language")).toBe("ar");
  });
});

describe("the dirham symbol", () => {
  it("never ends a line without its number", () => {
    expect(keepAmounts("Is AED 85K fair, or AED 1.2M?")).toBe("Is AED\u00a085K fair, or AED\u00a01.2M?");
    expect(keepAmounts("AED per sq ft")).toBe("AED per sq ft");
  });
});
