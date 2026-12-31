import { lazy, Suspense } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fillPage } from "../data/pageFile";
import { checkPage, renderPage } from "../data/renderPage";
import { missingPage } from "../worker/pages";
import { Header } from "../web/src/components/Header";
import { activeLink } from "../web/src/components/MenuButton";
import { hasPopover, isPopoverOpen } from "../web/src/popover";
import { NotFoundView } from "../web/src/components/NotFoundView";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

describe("a ready-made page", () => {
  it("waits for parts that load their code separately", async () => {
    const Part = lazy(() => new Promise<{ default: () => React.ReactNode }>((resolve) => setTimeout(() => resolve({ default: () => <b>chart</b> }), 80)));
    const html = await renderPage(<Suspense fallback="wait"><Part /></Suspense>);
    expect(html).toContain("<b>chart</b>");
    expect(html).not.toContain("wait");
  });

  it("can't be published with an error or a folder in it", () => {
    expect(() => checkPage("<p>JVC</p>", "/areas/jvc")).not.toThrow();
    expect(() => checkPage('<!--$!--><template data-msg="x"></template>', "/areas/jvc")).toThrow("/areas/jvc");
    expect(() => checkPage("at AreaView.tsx (/Users/someone/app/AreaView.tsx:149:26)", "/compare")).toThrow("/Users/someone/app");
    expect(() => checkPage(`x ${process.cwd()} y`, "/compare")).toThrow("folder");
  });
});

describe("an address with no file", () => {
  const assets = { fetch: async (request: Request) => new Response(`page ${new URL(request.url).pathname}`, { headers: { "content-type": "text/html", "x-frame-options": "DENY" } }) };
  const open = (path: string, init: RequestInit = { headers: { accept: "text/html,*/*" } }) => missingPage(new Request(`https://soldindubai.com${path}`, init), assets);

  it("shows the page in the address's language, still as a 404", async () => {
    const english = (await open("/areas/nowhere"))!;
    expect([english.status, await english.text(), english.headers.get("x-frame-options")]).toEqual([404, "page /404", "DENY"]);
    expect(await (await open("/ar/areas/nowhere"))!.text()).toBe("page /ar/404");
    expect(await (await open("/arabic"))!.text()).toBe("page /404");
  });

  it("leaves scripts, the API and other files alone", async () => {
    for (const path of ["/static/old.js", "/api/nothing"]) expect(await open(path)).toBeNull();
    expect(await open("/favicon.ico", { headers: { accept: "image/*" } })).toBeNull();
    expect(await open("/areas/nowhere", { method: "POST" })).toBeNull();
  });

  it("has links on, and no English in Arabic", () => {
    expect(renderToStaticMarkup(<NotFoundView meta={null} />)).toContain('href="/areas"');
    setLanguage("ar");
    const html = renderToStaticMarkup(<NotFoundView meta={null} />);
    expect(html).toContain('href="/ar/areas"');
    const main = /<main[\s\S]*<\/main>/.exec(html)![0].replace(/<[^>]+>/g, " ");
    expect(main).not.toMatch(/[A-Za-z]/);
  });

  it("stays out of search engines", () => {
    const template = '<html lang="en"><title>x</title><link rel="canonical" href="/" /><meta name="description" content="" /><meta property="og:url" content="" /><meta property="og:title" content="" /><meta property="og:description" content="" /><div id="root"></div>';
    const html = fillPage(template, { title: "t", description: "d", language: "en", path: "/", englishPath: "/", arabicPath: "/", body: "", data: {}, listed: false });
    expect(html).toContain('content="noindex"');
    expect(html).not.toContain("canonical");
  });
});

describe("the header on wider screens", () => {
  const nav = () => /<nav aria-label="[^"]*" class="[^"]*max-md:hidden">[\s\S]*?<\/nav>/.exec(renderToStaticMarkup(<Header meta={null} languageHref="/ar" />))![0];
  afterEach(() => { setLanguage("en"); vi.unstubAllGlobals(); });

  it("has every main page in two groups and two links, in the page's language", () => {
    for (const [language, start] of [["en", ""], ["ar", "/ar"]] as const) {
      setLanguage(language);
      expect([...nav().matchAll(/href="([^"]+)"/g)].map((match) => match[1])).toEqual([...["areas", "buildings", "areas/map", "commercial", "market", "sales"].map((page) => `${start}/${page}`), `${start || "/"}#question`, ...["find", "compare", "compare/buildings", "rent-or-buy", "saved"].map((page) => `${start}/${page}`)]);
      if (language === "ar") expect(nav().replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
    }
  });

  it("opens its groups without the page's code, and marks the page the visitor is on", () => {
    expect(nav().match(/<details/g)).toHaveLength(2);
    const at = (pathname: string) => { vi.stubGlobal("window", { location: { pathname } }); return [...nav().matchAll(/<a href="([^"]+)" aria-current="page"/g)].map((match) => match[1]); };
    expect([at("/market"), at("/commercial/offices/jlt"), at("/areas/jvc"), at("/compare/buildings"), at("/")]).toEqual([["/market"], ["/commercial"], ["/areas"], ["/compare/buildings"], []]);
  });
});

describe("the menu on phones", () => {
  it("has every main page, in the page's language", () => {
    for (const [language, start] of [["en", ""], ["ar", "/ar"]] as const) {
      setLanguage(language);
      const menu = /<nav id="main-menu"[\s\S]*?<\/nav>/.exec(renderToStaticMarkup(<Header meta={null} languageHref="/ar" />))![0];
      expect([...menu.matchAll(/href="([^"]+)"/g)].map((match) => match[1])).toEqual([`${start || "/"}#question`, ...["areas", "buildings", "areas/map", "commercial", "market", "sales", "find", "compare", "rent-or-buy", "saved"].map((path) => `${start}/${path}`)]);
      if (language === "ar") expect(menu.replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
    }
  });

  it("marks the page the visitor is on", () => {
    const hrefs = ["/#question", "/areas", "/buildings", "/areas/map", "/market"];
    expect(["/", "/areas", "/areas/jvc", "/areas/map", "/market/", "/buildings/luma-park-views", "/nowhere"].map((path) => activeLink(path, hrefs))).toEqual(["/#question", "/areas", "/areas", "/areas/map", "/market", "/buildings", null]);
    expect(activeLink("/ar/areas/jvc", ["/ar#question", "/ar/areas"])).toBe("/ar/areas");
  });

  it("doesn't stop the page in a browser without popovers", () => {
    vi.stubGlobal("HTMLElement", class {});
    const element = { matches: () => { throw new SyntaxError("':popover-open' is not a valid selector"); } } as unknown as Element;
    expect(hasPopover()).toBe(false);
    expect(isPopoverOpen(element)).toBe(false);
    vi.unstubAllGlobals();
  });

  it("is opened by the browser, so it works before the code loads", () => {
    const html = renderToStaticMarkup(<Header meta={null} languageHref="/ar" />);
    expect(html).toMatch(/<button[^>]*popoverTarget="main-menu"/i);
    expect(html).toMatch(/<nav[^>]*id="main-menu"[^>]*popover="auto"/);
  });
});
