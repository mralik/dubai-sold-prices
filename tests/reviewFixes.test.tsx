import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../server/app";
import { askQuestion, READY_ANSWERS, setReadyAnswers, type AskResult, type Meta } from "../web/src/api";
import type { AreaHome } from "../server/areaPages";
import { buildingPageIndex } from "../server/buildingDirectory";
import { priceGap } from "../server/buildingPages";
import { ProjectPrices } from "../web/src/components/AreaView";
import { PriceCheckCard } from "../web/src/components/PriceCheckCard";
import { RecordsTable } from "../web/src/components/RecordsTable";
import { SectionNav } from "../web/src/components/SectionNav";
import { ThinkingSteps } from "../web/src/components/ThinkingSteps";
import { setLanguage } from "../web/src/language";
import { readSizeText, verdictFor, withSize } from "../web/src/priceCheck";

afterEach(() => { setLanguage("en"); setReadyAnswers({ examples: [] }); vi.unstubAllGlobals(); vi.resetModules(); });

const ask = async (question: string, language = "en") => await (await app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, language }) })).json() as AskResult;
const CHECK = "Is AED 1.2M fair for a 1-bed apartment in JVC?";

describe("the verdict", () => {
  it("moves from low to high, names the edges of the usual range, and never calls a price good or bad", () => {
    expect([0, 9, 10, 24, 25, 30, 31, 69, 70, 75, 76, 90, 91, 100].map(verdictFor)).toEqual(["Much lower than most", "Much lower than most", "Lower than most", "Lower than most", "Bottom of the usual range", "Bottom of the usual range",
      "In the usual range", "In the usual range", "Top of the usual range", "Top of the usual range", "Higher than most", "Higher than most", "Much higher than most", "Much higher than most"]);
  });
});

describe("the size of the home", () => {
  it("is read as people type it", () => {
    expect(["850", "1,050 sq ft", "٨٥٠", " 700.4 ", "", "12", "abc", "9999999"].map(readSizeText)).toEqual([850, 1050, 850, 700, null, null, null, null]);
  });

  it("can be in square metres, and nothing unclear is guessed", () => {
    expect(["200 sqm", "79 m2", "98.5 sq m", "79 متر مربع", "850 ft²", "850 قدم مربع"].map(readSizeText)).toEqual([2153, 850, 1060, 850, 850, 850]);
    expect(["-850", "850-900", "8 5 0", "850 AED", "1.2M", "1e3", "79", "79 rooms"].map(readSizeText)).toEqual(Array(8).fill(null));
  });

  it("narrows the same question, in both languages", async () => {
    for (const [question, language] of [[CHECK, "en"], ["هل 1.2 مليون درهم سعر مناسب لشقة بغرفة نوم في JVC؟", "ar"]] as const) {
      const before = await ask(question, language);
      expect(before.priceCheck, question).toMatchObject({ sizeSqft: null });
      const after = await ask(withSize(question, 850), language);
      expect(after.priceCheck, withSize(question, 850)).toMatchObject({ sizeSqft: 850, value: before.priceCheck!.value });
    }
  });

  it("is asked for only while it's missing", async () => {
    const html = async (question: string) => renderToStaticMarkup(<PriceCheckCard result={await ask(question)} onSize={() => {}} />);
    expect(await html(CHECK)).toContain("Know the size of the home?");
    expect(await html(withSize(CHECK, 850))).not.toContain("Know the size of the home?");
  });
});

describe("the examples on the home page", () => {
  const meta = async () => await (await app.request("/api/meta")).json() as Meta;

  it("open from the site's own files, without asking the server", async () => {
    const { examples, arabicExamples } = await meta();
    setReadyAnswers({ examples, arabicExamples });
    const fetched = vi.fn(async (_address: string) => Response.json({ question: examples[1] }));
    vi.stubGlobal("fetch", fetched);
    expect((await askQuestion(examples[1]!)).question).toBe(examples[1]);
    expect(fetched.mock.calls.map(([address]) => address)).toEqual(["/answers/en-1.json"]);
  });

  it("open the same way from a shared link, before the page's figures have arrived", async () => {
    const figures = await meta();
    vi.resetModules();
    const fresh = await import("../web/src/api");
    const fetched = vi.fn(async (address: string) => {
      if (address !== "/api/meta") return Response.json({ question: figures.examples[0] });
      await new Promise((resolve) => setTimeout(resolve, 20));
      return Response.json(figures);
    });
    vi.stubGlobal("fetch", fetched);
    void fresh.getMeta();
    await fresh.askQuestion(figures.examples[0]!);
    expect(fetched.mock.calls.map(([address]) => address)).toEqual(["/api/meta", "/answers/en-0.json"]);
  });

  it("ask the server when the file is missing or a filter is set", async () => {
    const { examples } = await meta();
    setReadyAnswers({ examples });
    const fetched = vi.fn(async (address: string) => (address === "/api/ask" ? Response.json({ question: examples[0] }) : new Response("<!doctype html>", { status: 200 })));
    vi.stubGlobal("fetch", fetched);
    await askQuestion(examples[0]!);
    expect(fetched.mock.calls.map(([address]) => address)).toEqual(["/answers/en-0.json", "/api/ask"]);
    fetched.mockClear();
    await askQuestion(examples[0]!, { status: "ready" });
    expect(fetched.mock.calls.map(([address]) => address)).toEqual(["/api/ask"]);
  });

  it("all have an answer", async () => {
    const { examples, arabicExamples = [] } = await meta();
    for (const [language, list] of [["en", examples], ["ar", arabicExamples]] as const) for (const question of list.slice(0, READY_ANSWERS)) {
      const answer = await ask(question, language);
      expect(answer.unsupported ?? null, question).toBeNull();
      expect(answer.question).toBe(question);
    }
  });
});

describe("prices of a project", () => {
  it("never mix ready and off-plan sales", () => {
    const html = (project: Parameters<typeof ProjectPrices>[0]["project"]) => renderToStaticMarkup(<ProjectPrices project={project} />).replace(/<[^>]+>/g, "|");
    expect(html({ count: 293, offPlan: 67, readyPsf: 1480, offPlanPsf: 1650 })).toMatch(/AED 1,480\|+Ready, per sq ft\|+AED 1,650\|+Off-plan, per sq ft/);
    expect(html({ count: 40, offPlan: 4, readyPsf: 1480, offPlanPsf: null })).toMatch(/AED 1,480\|+Ready, per sq ft/);
    expect(html({ count: 40, offPlan: 40, readyPsf: null, offPlanPsf: 1650 })).toMatch(/AED 1,650\|+Median per sq ft/);
    expect(html({ count: 12, offPlan: 6, readyPsf: null, offPlanPsf: null })).toContain("Too few sales");
  });

  it("are compared between buildings ready with ready, or off-plan with off-plan", () => {
    const home = (ready: number | null, offPlan: number | null, more = 1) => ({ ready: { count: 20, median: 1, psf: ready }, offPlan: { count: 20 * more, median: 1, psf: offPlan } }) as unknown as AreaHome;
    expect(priceGap(home(1000, 2000), home(1000, 4000))).toBe(0);
    expect(priceGap(home(1000, 2000, 2), home(1000, 4000))).toBeCloseTo(Math.log(2));
    expect(priceGap(home(1000, null), home(null, 1000))).toBe(9);
  });
});

describe("the sales behind an answer", () => {
  it("name each project, link the ones with a page, and give the exact price", async () => {
    const pages = await buildingPageIndex();
    for (const language of ["en", "ar"] as const) {
      const result = await ask(CHECK, language);
      setLanguage(language);
      expect(result.records.length).toBeGreaterThan(0);
      const linked = result.records.filter((sale) => sale.page);
      expect(linked.every((sale) => Object.values(pages).some(([slug]) => slug === sale.page))).toBe(true);
      const sale = { ...result.records[0]!, page: "luma-park-views", price_aed: 1332988 };
      const html = renderToStaticMarkup(<RecordsTable result={{ ...result, records: [sale] }} />);
      // Once for phones and once for larger screens.
      expect(html.split(`href="${language === "ar" ? "/ar" : ""}/buildings/luma-park-views"`)).toHaveLength(3);
      expect(html.split("1,332,988")).toHaveLength(3);
      expect(html.split(sale.project_name)).toHaveLength(3);
    }
  });

  it("show the area when the project has no name", async () => {
    const result = await ask(CHECK);
    const html = renderToStaticMarkup(<RecordsTable result={{ ...result, records: [{ ...result.records[0]!, page: undefined, project_name: "Unspecified project" }] }} />);
    expect(html).not.toContain("Unspecified");
    expect(html).toContain("No project name");
  });
});

describe("small parts", () => {
  it("doesn't claim steps the page can't see", () => {
    const html = renderToStaticMarkup(<ThinkingSteps />);
    expect(html).toContain("Checking the records");
    expect(html).not.toMatch(/query|Writing the answer/);
  });

  it("links to a long page's parts, and is left out on a short one", () => {
    expect(renderToStaticMarkup(<SectionNav items={[["a", "A"], false, ["b", "B"], ["c", "C"]]} />).match(/href="#[abc]"/g)).toHaveLength(3);
    expect(renderToStaticMarkup(<SectionNav items={[["a", "A"], false, ["b", "B"]]} />)).toBe("");
  });
});
