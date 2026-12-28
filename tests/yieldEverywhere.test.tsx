import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ask, type AskResult } from "../server/ask";
import { AnswerCard } from "../web/src/components/AnswerCard";
import { PriceCard } from "../web/src/components/PriceCard";
import { PriceCheckCard } from "../web/src/components/PriceCheckCard";
import { RentCard } from "../web/src/components/RentCard";
import ReportView from "../web/src/components/ReportView";
import { DLD_SOURCE_LINE, DLD_SOURCE_URL, RENT_SOURCE_URL } from "../web/src/dataSource";
import { monthEnd } from "../web/src/format";
import { setLanguage } from "../web/src/language";
import { fewSalesNote, yieldAtPrice } from "../web/src/priceCheck";
import { buildWhatsAppSummary } from "../web/src/report";

const Q = "Is AED 1M fair for a ready 1-bed apartment in Business Bay?";
const agent = { name: "Sam", agency: "", note: "" };
const text = (html: string) => html.replace(/<[^>]+>/g, " ");
/** A checked price with rents that suit it, whatever the sample data holds. */
async function checked(question = Q, language: "en" | "ar" = "en", registration: "ready" | "off-plan" = "ready"): Promise<AskResult> {
  const result = await ask(question, language);
  const check = result.priceCheck!;
  const main = { ...check.main, registration };
  return { ...result, dataAttribution: DLD_SOURCE_LINE, priceCheck: { ...check, value: main.median * 1.2, price: 1_200_000, main }, rent: { role: "extra", period: "", rows: [{ place: "", home: "", type: "apartment", rooms: "1", new: { rent: 70_000, psf: 100, count: 50, low: null, high: null }, renewed: { rent: null, psf: null, count: 0 }, sales: { count: 100, price: 1_000_000 }, yield: 7, gap: null }] } };
}
const everywhere = (result: AskResult): Record<string, string> => ({
  page: renderToStaticMarkup(<PriceCheckCard result={result as never} />),
  report: renderToStaticMarkup(<ReportView result={result as never} agent={agent} onClose={() => undefined} />),
  message: buildWhatsAppSummary(result as never, agent),
  square: renderToStaticMarkup(<PriceCard result={result as never} variant="square" />),
  story: renderToStaticMarkup(<PriceCard result={result as never} variant="story" />),
});
afterEach(() => setLanguage("en"));

describe("the yield at the asking price", () => {
  it("is the same on the page, the report, its message and the card", async () => {
    const result = await checked();
    expect(yieldAtPrice(result as never)!.value).toBe(5.8);
    for (const [name, html] of Object.entries(everywhere(result))) for (const part of ["5.8", "7.0", "Estimated gross yield at this price"]) expect(text(html), name).toContain(part);
  });

  it("credits the rent records only where it is shown", async () => {
    const short = (url: string) => url.replace("https://", "");
    const all = everywhere(await checked());
    for (const name of ["report", "message", "square"]) for (const url of [DLD_SOURCE_URL, RENT_SOURCE_URL]) expect(all[name], name).toContain(short(url));
    const offPlan = everywhere(await checked(Q, "en", "off-plan"));
    for (const [name, html] of Object.entries(offPlan)) {
      expect(html, name).not.toContain("gross yield at this price");
      expect(html, name).not.toContain(short(RENT_SOURCE_URL));
    }
  });

  it("has no English around it in Arabic", async () => {
    setLanguage("ar");
    const all = everywhere(await checked("هل مليون درهم سعر مناسب لشقة جاهزة غرفة نوم في الخليج التجاري؟", "ar"));
    for (const name of ["report", "square", "story", "message"]) {
      expect(all[name], name).toContain("العائد الإجمالي التقديري عند هذا السعر");
      expect(all[name], name).not.toMatch(/gross yield|service charges|median/i);
    }
  });
});

describe("a note about few sales", () => {
  const at = (count: number, extra: object = {}) => fewSalesNote({ priceCheck: undefined, summary: { count }, areas: [], plan: { metric: "median_price" }, ...extra } as never);
  it("covers 10 to 29 sales, for one place", () => {
    expect([9, 10, 29, 30].map((count) => at(count) !== null)).toEqual([false, true, true, false]);
    expect(at(14)).toBe("Based on only 14 sales, so treat this as a rough guide.");
    expect(at(14, { plan: { metric: "count" } })).toBeNull();
    expect(at(14, { areas: [{}, {}] })).toBeNull();
    expect(at(500, { priceCheck: { main: { count: 12 } } })).toContain("12 sales");
  });

  it("is on the answer, the report, its message and the card", async () => {
    const result = await checked();
    const few = { ...result, priceCheck: { ...result.priceCheck!, main: { ...result.priceCheck!.main, count: 14 } } };
    const { page: _page, ...rest } = everywhere(few);
    for (const html of [renderToStaticMarkup(<AnswerCard result={few as never} />), ...Object.values(rest)]) expect(html).toContain("Based on only 14 sales");
    setLanguage("ar");
    expect(fewSalesNote(few as never)).toMatch(/14/);
    expect(fewSalesNote(few as never)).not.toMatch(/[A-Za-z]/);
  });
});

it("says which day the sales run to", async () => {
  expect(monthEnd("2026-11")).toBe("30 November 2026");
  expect(monthEnd("2028-02")).toBe("29 February 2028");
  const result = await checked();
  expect(text(renderToStaticMarkup(<AnswerCard result={result as never} salesTo="2026-11" />))).toContain("Sales up to 30 November 2026");
  setLanguage("ar");
  expect(monthEnd("2026-11")).toMatch(/^30 [\u0600-\u06ff]+ 2026$/);
});

describe("what a price was compared by", () => {
  const bySize = async (basis: "price" | "psf", language: "en" | "ar" = "en") => {
    const result = await checked(language === "ar" ? "هل مليون درهم سعر مناسب لشقة جاهزة غرفة نوم في الخليج التجاري؟" : Q, language);
    const check = result.priceCheck!;
    return { ...result, placeLabels: ["Park Lane (Dubai Hills)"], plan: { ...result.plan, buildings: ["park lane|x"] }, priceCheck: { ...check, basis, sized: basis === "price", sizeSqft: 800, price: 1_200_000, value: basis === "psf" ? 1500 : 1_200_000, main: { ...check.main, median: basis === "psf" ? 1450 : 1_100_000, lowerPct: 69 } } } as AskResult;
  };

  it("is on both cards, with the size and where the building is", async () => {
    const all = everywhere(await bySize("psf"));
    for (const name of ["square", "story"]) for (const part of ["Dubai Hills · 1-bedroom", "800 sq ft", "AED 1,500 / sq ft", "69% of similar sales were lower per sq ft", "Compared by price per sq ft"]) expect(text(all[name]!), name).toContain(part);
    expect(text(renderToStaticMarkup(<AnswerCard result={(await bySize("psf")) as never} />))).toContain("similar sales were lower per sq ft");
    expect(text(everywhere(await bySize("price")).square!)).not.toContain("lower per sq ft");
  });

  it("says the rents and yields cover every size", async () => {
    const result = await bySize("price");
    expect(text(renderToStaticMarkup(<RentCard result={result as never} />))).toContain("homes of every size here, not only those close to 800 sq ft");
    expect(text(renderToStaticMarkup(<RentCard result={(await checked()) as never} />))).not.toContain("homes of every size");
    for (const name of ["page", "report", "message"]) expect(text(everywhere(result)[name]!), name).toContain("The 7.0% covers homes of every size");
  });

  it("is in Arabic too", async () => {
    setLanguage("ar");
    const all = everywhere(await bySize("psf", "ar"));
    for (const name of ["square", "story"]) expect(text(all[name]!), name).toContain("سعر القدم المربعة فيها أقل");
  });
});

it("gives the same share in the sentence and the figures", async () => {
  const usual = Math.floor((await ask(Q)).priceCheck!.main.p25 / 1000) + 20;
  const { answer, priceCheck } = await ask(Q.replace("1M", `${usual},000`));
  const { lowerPct } = priceCheck!.main;
  expect(lowerPct).toBeGreaterThan(0);
  expect(answer!.headline).toContain(lowerPct === 100 ? "higher than every sale price" : `higher than ${lowerPct}% of sale prices`);
});
