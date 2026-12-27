import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../server/app";
import { askQuestion, READY_ANSWERS, setReadyAnswers, type AskResult, type Meta } from "../web/src/api";
import { PriceCheckCard } from "../web/src/components/PriceCheckCard";
import { SectionNav } from "../web/src/components/SectionNav";
import { ThinkingSteps } from "../web/src/components/ThinkingSteps";
import { setLanguage } from "../web/src/language";
import { readSizeText, verdictFor, withSize } from "../web/src/priceCheck";

afterEach(() => { setLanguage("en"); setReadyAnswers({ examples: [] }); vi.unstubAllGlobals(); });

const ask = async (question: string, language = "en") => await (await app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, language }) })).json() as AskResult;
const CHECK = "Is AED 1.2M fair for a 1-bed apartment in JVC?";

describe("the verdict", () => {
  it("has five steps, and never calls a price good or bad", () => {
    expect([0, 9, 10, 24, 25, 75, 76, 90, 91, 100].map(verdictFor)).toEqual(["Much lower than most", "Much lower than most", "Lower than most", "Lower than most", "In the usual range", "In the usual range", "Higher than most", "Higher than most", "Much higher than most", "Much higher than most"]);
  });
});

describe("the size of the home", () => {
  it("is read as people type it", () => {
    expect(["850", "1,050 sq ft", "٨٥٠", " 700.4 ", "", "12", "abc", "9999999"].map(readSizeText)).toEqual([850, 1050, 850, 700, null, null, null, null]);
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
