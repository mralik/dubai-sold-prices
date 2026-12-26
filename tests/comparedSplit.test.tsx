import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { comparedSplit } from "../server/aggregate";
import { formatAed } from "../server/answer";
import { arabicSentence } from "../server/arabic/write";
import { ask, type AskResult } from "../server/ask";
import type { ResolvedPlace } from "../server/placeLabels";
import type { SaleRecord } from "../server/sampleData";
import { PriceCard } from "../web/src/components/PriceCard";
import ReportView from "../web/src/components/ReportView";
import { SideBySide } from "../web/src/components/SideBySide";
import { aed } from "../web/src/format";
import { setLanguage } from "../web/src/language";
import { buildWhatsAppSummary } from "../web/src/report";
import { cardFigures, cardFilters, comparisonCallout } from "../web/src/shareCard";

const QUESTION = "Compare 1-bed apartments in JVC and Dubai Marina";
const agent = { name: "Sam", agency: "", note: "" };
const report = (result: AskResult) => renderToStaticMarkup(<ReportView result={result} agent={agent} onClose={() => undefined} />);
const groups = (html: string) => [...html.matchAll(/data-compared-group="([^"]+)"/g)].map((match) => match[1]);

afterEach(() => setLanguage("en"));

describe("comparing like with like", () => {
  it("leads with ready homes, then off-plan, then both together", async () => {
    const result = await ask(QUESTION);
    const { ready, offPlan } = result.comparedSplit!;
    const list = (sides: AskResult["areas"]) => sides.map((side) => `${side.area} ${formatAed(side.medianPrice!)}`).join(", ");
    expect(result.answer!.headline).toMatch(/^Median sale price for ready homes between /);
    expect(result.answer!.headline).toContain(`: ${list(ready!)}.`);
    const [a, b] = ready!.map((side) => side.medianPrice!) as [number, number];
    const gap = Math.round((a / b - 1) * 100);
    expect(result.answer!.details[0]).toContain(`is ${Math.abs(gap)}% ${gap >= 0 ? "higher" : "lower"} than`);
    expect(result.answer!.details).toContain(`Off-plan homes: ${list(offPlan!)}.`);
    expect(result.answer!.details).toContain(`Off-plan and ready together: ${list(result.areas)}.`);
  });

  it("gives each side the figures it has when asked about alone", async () => {
    const { comparedSplit: split } = await ask(QUESTION);
    for (const [kind, sides] of [["ready", split!.ready!], ["off-plan", split!.offPlan!]] as const) {
      for (const [i, place] of ["JVC", "Dubai Marina"].entries()) {
        const alone = (await ask(`${kind} 1-bed apartments in ${place}`)).summary!;
        expect([sides[i]!.count, sides[i]!.medianPrice, sides[i]!.medianPricePerSqft], `${kind} ${place}`).toEqual([alone.count, alone.medianPrice, alone.medianPricePerSqft]);
      }
    }
  });

  it("draws the monthly chart from the homes in the headline", async () => {
    const [both, ready] = [await ask(QUESTION), await ask(QUESTION.replace("1-bed", "ready 1-bed"))];
    expect(both.series).toEqual(ready.series);
  });

  it("uses price per sq ft when that was the question", async () => {
    const result = await ask("Compare price per sq ft for 1-bed apartments in JVC and Dubai Marina");
    expect(result.answer!.headline).toMatch(/^Median price per sq ft for ready homes /);
    expect(result.answer!.headline).toContain(`AED ${result.comparedSplit!.ready![0]!.medianPricePerSqft!.toLocaleString("en-US")} per sq ft`);
  });

  it.each(["Compare ready 1-bed apartments in JVC and Dubai Marina", "Compare off-plan 1-bed apartments in JVC and Dubai Marina", "number of sales in JVC vs Dubai Marina", "1-bed apartments in JVC"])("isn't split for: %s", async (question) => {
    const result = await ask(question);
    expect(result.comparedSplit).toBeNull();
    expect([result.answer!.headline, ...result.answer!.details].join(" ")).not.toMatch(/ready homes|together/);
  });

  it("needs 10 sales of a kind on every side", () => {
    const place = (name: string): ResolvedPlace => ({ kind: "area", name, label: name, index: 0, values: [name] });
    const sales = (area: string, registration: string, count: number) => Array.from({ length: count }, () => ({ area_name_en: area, registration, price_aed: 1, price_per_sqft: 1, size_sqft: 1 }) as SaleRecord);
    const plan = { registration: "any", metric: "median_price" } as Parameters<typeof comparedSplit>[1];
    const split = (readyInB: number, offPlanInB: number) => comparedSplit([...sales("A", "ready", 20), ...sales("A", "off-plan", 20), ...sales("B", "ready", readyInB), ...sales("B", "off-plan", offPlanInB)], plan, [place("A"), place("B")])!;
    expect([split(10, 10).ready?.length, split(10, 10).offPlan?.length]).toEqual([2, 2]);
    expect([split(9, 10).ready, split(9, 10).offPlan?.length]).toEqual([null, 2]);
    expect([split(10, 9).ready?.length, split(10, 9).offPlan]).toEqual([2, null]);
    // Nothing to tell apart when every sale is ready.
    expect(comparedSplit([...sales("A", "ready", 20), ...sales("B", "ready", 20)], plan, [place("A"), place("B")])).toBeNull();
  });
});

describe("what a comparison shows and sends", () => {
  it("has a table for each kind of home, on the page and in the report", async () => {
    const result = await ask(QUESTION);
    for (const html of [renderToStaticMarkup(<SideBySide result={result} />), report(result)]) {
      expect(groups(html)).toEqual(["Ready", "Off-plan"]);
      for (const side of [...result.comparedSplit!.ready!, ...result.comparedSplit!.offPlan!]) expect(html).toContain(aed(side.medianPrice));
    }
  });

  it("labels the joint figures when one kind can't be compared", async () => {
    const result = await ask(QUESTION);
    const partly = { ...result, comparedSplit: { ...result.comparedSplit!, offPlan: null } };
    expect(groups(report(partly))).toEqual(["Ready", "Off-plan and ready together"]);
    const neither = { ...result, comparedSplit: { ready: null, offPlan: null } };
    expect(groups(report(neither))).toEqual(["Off-plan and ready together"]);
  });

  it("still works for an answer kept from before the split", async () => {
    const { comparedSplit: _split, ...older } = await ask(QUESTION);
    expect(groups(report(older))).toEqual([]);
    expect(report(older)).toContain(aed(older.areas[0]!.medianPrice));
  });

  it("sends both kinds on WhatsApp", async () => {
    const result = await ask(QUESTION);
    const lines = buildWhatsAppSummary(result, agent).split("\n");
    const [ready, offPlan] = [lines.indexOf("Ready:"), lines.indexOf("Off-plan:")];
    expect(ready).toBeGreaterThan(0);
    expect(offPlan).toBe(ready + 3);
    expect(lines[ready + 1]).toContain(aed(result.comparedSplit!.ready![0]!.medianPrice));
    expect(lines[offPlan + 1]).toContain(aed(result.comparedSplit!.offPlan![0]!.medianPrice));
  });

  it("puts ready homes on the share card, and says so", async () => {
    const result = await ask(QUESTION);
    const html = renderToStaticMarkup(<PriceCard result={result} variant="square" />);
    for (const side of result.comparedSplit!.ready!) expect(html).toContain(`data-median-price="${side.medianPrice}"`);
    expect(cardFilters(result)).toMatch(/· Ready$/);
    expect(comparisonCallout(result)!.pctLabel).toMatch(/^[+−]\d+%$/);
    const three = await ask("Compare JVC, JLT and Dubai Marina 1-bed prices");
    expect(cardFigures(three)!.rows.map((row) => row.value)).toEqual(three.comparedSplit!.ready!.map((side) => aed(side.medianPrice)));
  });

  it("does the same in Arabic", async () => {
    const result = await ask(QUESTION, "ar");
    setLanguage("ar");
    expect(result.answer!.headline).toContain("السعر الوسيط للبيع للمنازل الجاهزة");
    expect(result.answer!.details.some((line) => line.startsWith("المنازل على الخارطة: "))).toBe(true);
    const html = report(result);
    expect(groups(html)).toEqual(["جاهز", "على الخارطة"]);
    for (const output of [html, buildWhatsAppSummary(result, agent), result.answer!.details.join(" ")]) expect(output).not.toMatch(/Off-plan|Ready|together/);
    expect(arabicSentence("Median sale price for ready homes of 800 to 1,000 sq ft between December 2025 and November 2026: JVC AED 1M, JLT AED 1.2M.")).toContain("للمنازل الجاهزة بمساحة بين 800 و1,000 قدم مربعة");
  });
});
