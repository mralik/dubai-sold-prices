import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { arabicQuestion } from "../server/areaPages";
import { ask } from "../server/ask";
import { AgentReport } from "../web/src/components/AgentReport";
import { PriceCard } from "../web/src/components/PriceCard";
import { ShareAnswer } from "../web/src/components/ShareAnswer";
import { setLanguage } from "../web/src/language";
import { priceStartPath, readPriceStart } from "../web/src/shareLink";

afterEach(() => setLanguage("en"));
const QUESTION = "Is AED 1.2M fair for a 1-bed apartment in JVC?";

describe("a first visit", () => {
  it("offers the card and the link to everyone, and the report apart from them", async () => {
    const result = await ask(QUESTION);
    const share = renderToStaticMarkup(<ShareAnswer result={result} shareHref="x" />);
    expect(share).toContain("Share card");
    expect(share).toContain("Copy link");
    expect(share).not.toContain("client");
    const report = renderToStaticMarkup(<AgentReport result={result} />);
    expect(report).toContain("Create client report");
    expect(report).not.toContain("Copy link");
  });

  it("puts the site's address on every card", async () => {
    const result = await ask(QUESTION);
    for (const language of ["en", "ar"] as const) {
      setLanguage(language);
      for (const variant of ["square", "story"] as const) expect(renderToStaticMarkup(<PriceCard result={result} variant={variant} />)).toMatch(/data-site=""[^>]*>soldindubai\.com</);
    }
  });

  it("finds the sale price question on an area page, not the rent one", () => {
    const pick = (question: string) => /fair for a|سعر عادل/.test(question);
    const english = ["Is AED 1M fair for a 1-bed apartment in JVC?", "Is AED 70K a fair rent for a 1-bed apartment in JVC?"];
    expect(english.map(pick)).toEqual([true, false]);
    expect(english.map((question) => pick(arabicQuestion(question)))).toEqual([true, false]);
  });

  it("carries a price question to the search box in either language", () => {
    for (const [text, language, start] of [[QUESTION, "en", "/#check="], ["هل 1.2 مليون درهم سعر مناسب لشقة؟", "ar", "/ar#check="]] as const) {
      const path = priceStartPath(text, language);
      expect(path.startsWith(start)).toBe(true);
      expect(readPriceStart(path.slice(path.indexOf("#")))).toBe(text);
    }
    expect(readPriceStart("#question")).toBeNull();
    expect(readPriceStart(`#check=${"a".repeat(201)}`)).toBeNull();
    expect(readPriceStart(priceStartPath("1+1 & 50% = ?", "en").slice(1))).toBe("1+1 & 50% = ?");
  });
});
