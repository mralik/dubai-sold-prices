import { afterEach, describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { DLD_SOURCE_LINE } from "../web/src/dataSource";
import { homeTitle, setLanguage } from "../web/src/language";
import { answerTitle, buildWhatsAppSummary } from "../web/src/report";
import { answerUrl } from "../web/src/shareLink";

afterEach(() => setLanguage("en"));
const agent = { name: "Sam", agency: "" };
const QUESTIONS = ["Is AED 1M fair for a 1-bed apartment in JVC?", "Median rent for 1-bed apartments in JVC", "1-bed apartments in JVC vs Dubai Marina"];

describe("a report's WhatsApp message", () => {
  it("links to the answer before the source, so WhatsApp previews the answer", async () => {
    for (const language of ["en", "ar"] as const) for (const question of QUESTIONS) {
      setLanguage(language);
      const result = { ...await ask(question, language), dataAttribution: DLD_SOURCE_LINE };
      const link = answerUrl("https://soldindubai.com", question, "2026-11", language);
      const links = buildWhatsAppSummary(result, agent, link).match(/https?:\/\/\S+/g)!;
      expect(links[0]).toBe(link);
      expect(links.length).toBeGreaterThan(1);
      expect(buildWhatsAppSummary(result, agent)).not.toContain("soldindubai.com");
    }
  });
});

describe("an answer's tab", () => {
  it("is named after the place, the price and the home", async () => {
    const title = answerTitle(await ask(QUESTIONS[0]!));
    expect(title).toMatch(/^JVC.* · AED 1M · 1-bedroom .*apartments \| Sold in Dubai$/);
    expect(answerTitle(await ask(QUESTIONS[2]!))).toMatch(/JVC.*Marina/);
    expect(answerTitle(await ask("who won the world cup"))).toBe(homeTitle());
    setLanguage("ar");
    expect(answerTitle(await ask(QUESTIONS[0]!, "ar"))).not.toMatch(/[A-Za-z]{3,}/);
  });
});
