import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import "../server/db";
import { ask } from "../server/ask";
import { MORTGAGE_REASON } from "../server/demoPlanner";
import type { Meta } from "../web/src/api";
import { UnsupportedState } from "../web/src/components/States";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const areas: Meta["areaPages"] = [{ slug: "dubai-marina", name: "Dubai Marina", arabicName: "دبي مارينا", wellKnown: true, mortgages: true, places: ["area:Dubai Marina"] }];

describe("a question about mortgages", () => {
  it.each(["what share of homes are bought with a mortgage", "mortgage rate in Dubai", "home loans in Dubai Marina", "cash buyers in Dubai Marina", "how many people paid cash in Dubai Marina", "mortgaged apartments in Dubai Marina"])("says what search can't do, and where the estimates are: %s", async (question) => {
    const result = await ask(question);
    expect(result.unsupported).toBe(MORTGAGE_REASON);
    const html = renderToStaticMarkup(<UnsupportedState result={result} areas={areas} onPick={() => undefined} />);
    expect(html).toContain('href="/market#mortgage-price-heading"');
    expect(html.includes('href="/areas/dubai-marina#mortgage-heading"')).toBe(question.includes("Dubai Marina"));
  });

  it("links to the market alone when the place's page has no estimate", async () => {
    const result = await ask("mortgages in Dubai Marina");
    expect(renderToStaticMarkup(<UnsupportedState result={result} areas={[{ ...areas[0]!, mortgages: false }]} onPick={() => undefined} />)).not.toContain("/areas/");
  });

  it("works in Arabic", async () => {
    setLanguage("ar");
    const result = await ask("كم نسبة الرهن العقاري في دبي مارينا", "ar");
    const html = renderToStaticMarkup(<UnsupportedState result={result} areas={areas} onPick={() => undefined} />);
    expect(html).toContain('href="/ar/areas/dubai-marina#mortgage-heading"');
    expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]{2,}/);
  });

  it("still takes a budget in cash, and other refusals have no mortgage links", async () => {
    expect((await ask("I have AED 2M in cash, where can I buy a 1-bed apartment?")).unsupported).not.toBe(MORTGAGE_REASON);
    const other = await ask("will prices rise in Dubai Marina");
    expect(renderToStaticMarkup(<UnsupportedState result={other} areas={areas} onPick={() => undefined} />)).not.toContain("mortgage");
  });
});
