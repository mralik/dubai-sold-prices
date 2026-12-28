import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import type { AskResult } from "../server/ask";
import { aed, num } from "../web/src/format";
import { AnswerCard } from "../web/src/components/AnswerCard";
import { PriceCard } from "../web/src/components/PriceCard";
import { canShareCard, DLD_SOURCE_LINE } from "../web/src/shareCard";
import { NOT_AFFILIATED_LINE } from "../web/src/dataSource";

describe("share card", () => {
  it("shows the same median, count and source line as the answer", async () => {
    const result = await ask("What did 1-bed apartments in JVC sell for?");
    const html = renderToStaticMarkup(createElement(PriceCard, { result, variant: "square" }));
    expect(result.summary).toBeTruthy();
    expect(html).toContain(`data-median-price="${result.summary!.medianPrice}"`);
    expect(html).toContain(aed(result.summary!.medianPrice));
    expect(html).toContain(`data-sales-count="${result.summary!.count}"`);
    expect(html).toContain(num(result.summary!.count));
    expect(html).toContain(result.dataAttribution);
    // Sample data must not claim DLD as its source.
    expect(html).not.toContain(DLD_SOURCE_LINE);
    expect(html).toContain(">JVC<");
    expect(html).not.toContain("dubai-sold-prices.example");
  });

  it("credits DLD with a link and says it is not affiliated when the data is real", async () => {
    const sample = await ask("What did 1-bed apartments in JVC sell for?");
    const result = { ...sample, dataAttribution: DLD_SOURCE_LINE };
    const html = renderToStaticMarkup(createElement(PriceCard, { result, variant: "square" }));
    expect(html).toContain(DLD_SOURCE_LINE);
    expect(html).toContain("data.dubai/en/l/470061");
    expect(html).toContain(NOT_AFFILIATED_LINE);
  });

  it.each([
    ["2-bed rent in JVC", true, false],
    ["is 85k a fair rent for a 1-bed apartment in JVC", true, false],
    ["rents in JVC for 1 beds year by year", true, false],
    ["where can I rent a studio for less than 4,000 a month", true, false],
    ["rental yield for 1-bed apartments in Dubai Marina", true, true],
    // The yield at that price uses the rents too.
    ["is 1.2M a fair price for a 1-bed apartment in JVC", true, true],
    ["is 1.2M a fair price for an off-plan 1-bed apartment in JVC", false, true],
    ["JVC 1-bed prices year by year", false, true],
    ["where can I buy a 1-bed under 1M", false, true],
  ])("credits the data behind the figures: %s", async (question, rents, sales) => {
    const result = { ...(await ask(question)), dataAttribution: DLD_SOURCE_LINE };
    expect(canShareCard(result)).toBe(true);
    for (const variant of ["square", "story"] as const) {
      const html = renderToStaticMarkup(createElement(PriceCard, { result, variant }));
      expect([html.includes("data.dubai/en/l/468586"), html.includes("data.dubai/en/l/470061")]).toEqual([rents, sales]);
    }
  });

  it("shows the same ready and off-plan split as the answer", async () => {
    const result = await ask("What did 1-bed apartments in JVC sell for?");
    expect(result.registrationSplit).toBeTruthy();
    expect(result.registrationSplit!.offPlan.count).toBeGreaterThanOrEqual(10);
    expect(result.registrationSplit!.ready.count).toBeGreaterThanOrEqual(10);
    const card = renderToStaticMarkup(createElement(PriceCard, { result, variant: "square" }));
    const answer = renderToStaticMarkup(createElement(AnswerCard, { result }));
    expect(card).toContain(result.registrationSplit!.offPlan.line);
    expect(card).toContain(result.registrationSplit!.ready.line);
    // The answer has them as two tiles, with the same words.
    const words = answer.replace(/<[^>]+>/g, "|").replace(/\u00a0/g, " ");
    for (const { line } of [result.registrationSplit!.ready, result.registrationSplit!.offPlan]) for (const part of line.split(" · ")) expect(words).toContain(part);
    expect(answer.indexOf('data-split-line="ready"')).toBeLessThan(answer.indexOf('data-split-line="off-plan"'));
  });

  it("stays hidden when the answer is unsupported or has no sales", () => {
    expect(canShareCard({ unsupported: "I can't answer that.", summary: null } as AskResult)).toBe(false);
    expect(canShareCard({ unsupported: null, summary: { count: 0 } } as AskResult)).toBe(false);
    expect(canShareCard({ unsupported: null, summary: { count: 4 } } as AskResult)).toBe(true);
  });
});
