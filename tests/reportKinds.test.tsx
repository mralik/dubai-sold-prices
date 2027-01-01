import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { AgentReport } from "../web/src/components/AgentReport";
import ReportView from "../web/src/components/ReportView";
import { aed, dirhams, num } from "../web/src/format";
import { DLD_SOURCE_LINE, DLD_SOURCE_URL, RENT_SOURCE_URL } from "../web/src/dataSource";
import { setLanguage } from "../web/src/language";
import { buildReportTitle, buildWhatsAppSummary, forClient, reportKind } from "../web/src/report";

const agent = { name: "Sam", agency: "", note: "" };
const report = (result: Awaited<ReturnType<typeof ask>>) => renderToStaticMarkup(<ReportView result={result} agent={agent} onClose={() => undefined} />);

afterEach(() => setLanguage("en"));

const CASES = [
  ["2-bed rent in JVC", "rents", "Rent evidence: 2-bedroom homes in "],
  ["rental yield for 1-bed apartments in Dubai Marina", "rents", "Rental yield evidence: 1-bedroom apartments in "],
  ["is 85k a fair rent for a 1-bed apartment in JVC", "rents", "Rent evidence: 1-bedroom apartments in "],
  ["JVC 1-bed prices year by year", "yearly", "Sales evidence: 1-bedroom homes in "],
  ["rents in JVC for 1 beds year by year", "yearly", "Rent evidence: 1-bedroom homes in "],
  ["2-bed apartments in Dubai Marina", "sales", "Sales evidence: 2-bedroom apartments in "],
] as const;

describe("reports for rents, yields and yearly figures", () => {
  it.each(CASES)("reports on %s", async (question, kind, title) => {
    const result = await ask(question);
    expect(reportKind(result)).toBe(kind);
    expect(buildReportTitle(result.plan, result.placeLabels)).toContain(title);
    expect(renderToStaticMarkup(<AgentReport result={result} />)).toContain("Create client report");
    const html = report(result);
    expect(html.includes("Comparable sales")).toBe(kind === "sales");
    expect(html).not.toContain("Show the figures");
    if (kind === "yearly") expect(html).toContain('id="history-heading"');
    if (kind !== "sales") expect(buildWhatsAppSummary(result, agent)).toContain(result.answer!.headline);
  });

  it("shows the rent check and the rents by home", async () => {
    const html = report(await ask("is 85k a fair rent for a 1-bed apartment in JVC"));
    expect(html).toContain('id="rent-check-heading"');
    expect(html).toContain('id="rent-heading"');
  });

  it("has no report for a list of areas or a refused question", async () => {
    expect(reportKind(await ask("where can I rent a studio for less than 4,000 a month"))).toBeNull();
    expect(reportKind(await ask("what's the weather"))).toBeNull();
  });

  it("credits the data each report uses", async () => {
    const links = async (question: string) => {
      const result = { ...(await ask(question)), dataAttribution: DLD_SOURCE_LINE };
      const texts = [buildWhatsAppSummary(result, agent), report(result).split("<footer")[1]!];
      return texts.map((text) => [text.includes(RENT_SOURCE_URL), text.includes(DLD_SOURCE_URL)]);
    };
    expect(await links("rents in JVC for 1 beds year by year")).toEqual([[true, false], [true, false]]);
    // The table of rents also shows sale prices.
    expect(await links("2-bed rent in JVC")).toEqual([[true, true], [true, true]]);
    expect(await links("rental yield for 1-bed apartments in Dubai Marina")).toEqual([[true, true], [true, true]]);
    expect(await links("JVC 1-bed prices year by year")).toEqual([[false, true], [false, true]]);
  });

  it("shows a price check's chart and the exact registered prices", async () => {
    const check = await ask("is 1.2M a fair price for a 1-bed apartment in JVC");
    const html = report(check);
    expect(html.match(/Similar sales by price/g)).toHaveLength(1);
    expect(html).toContain("Middle half of sales");
    for (const record of check.records.slice(0, 3)) expect(html).toContain(`>${dirhams(record.price_aed)}</td>`);
    expect(report(await ask("2-bed apartments in Dubai Marina"))).not.toContain("Similar sales by price");
  });

  it("says how the sales are ordered when a size is given", async () => {
    const sized = await ask("is 1.2M fair for a 750 sq ft 1 bed in JVC");
    expect(report(sized)).toContain("Sizes within 5% of 750 sq ft come first, then within 10%, and so on, with the newest first in each group.");
    setLanguage("ar");
    expect(report(sized)).toContain("5% من 750 قدم");
  });

  it("leaves out tips on what to ask next", async () => {
    expect(forClient('This compares ready homes only. Add "off-plan" to compare those instead.')).toBe("This compares ready homes only.");
    expect(forClient("Median rents in Dubai. Added value isn't counted.")).toBe("Median rents in Dubai. Added value isn't counted.");
    expect(forClient("12 sales at unusually low prices aren't counted. They're listed separately.")).toBe("12 sales at unusually low prices aren't counted.");
    expect(forClient("لم نحتسب 12 صفقة بيع بأسعار منخفضة على غير المعتاد، وهي مدرجة على حدة.")).toBe("لم نحتسب 12 صفقة بيع بأسعار منخفضة على غير المعتاد.");
    const priceCheck = await ask("is 1.2M a fair price for a 1-bed apartment in JVC");
    expect(priceCheck.answer!.details.join(" ")).toContain('Add "off-plan"');
    expect(report(priceCheck)).toContain("I compared it with ready homes.");
    expect(report(priceCheck)).not.toContain("off-plan&quot;");
    expect(forClient("That's very far from the usual price here. Check that the price and the details are right.")).toBe("That's very far from the usual price here.");
    const compared = await ask("compare JVC and Dubai Marina 1-bed prices year by year");
    expect(compared.answer!.details.join(" ")).toContain('Add "off-plan"');
    expect(report(compared)).not.toContain("to compare those instead");
    const arabic = await ask("compare JVC and Dubai Marina 1-bed prices year by year", "ar");
    setLanguage("ar");
    expect(arabic.answer!.details.join(" ")).toContain("أضف");
    expect(report(arabic)).not.toContain("أضف");
    expect(report(arabic)).toContain("بيانات البيع");
    expect(forClient("هذا العائد للشقق، وهي النوع الأكثر شيوعًا هنا بهذا العدد من الغرف. حدد نوعًا آخر لعرض عائده.")).not.toContain("حدد");
  });
});

describe("off-plan and ready homes in a sales report", () => {
  const SPLIT = /<table[^>]*data-report-split.*?<\/table>/;
  const rowsOf = (html: string) => [...SPLIT.exec(html)![0].split("<tbody>")[1]!.matchAll(/<tr.*?<\/tr>/g)].map(([row]) => [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map((cell) => cell[1]));

  it("each get their own median before the joint figures", async () => {
    const result = await ask("What did 1-bed apartments in JVC sell for?");
    const { offPlan, ready } = result.registrationSplit!;
    expect(offPlan.median).not.toBe(ready.median);
    const html = report(result);
    expect(rowsOf(html)).toEqual([["Off-plan", aed(offPlan.median), num(offPlan.count)], ["Ready", aed(ready.median), num(ready.count)]]);
    expect(html.indexOf("data-report-split")).toBeLessThan(html.indexOf("Off-plan and ready together"));
    expect(html.indexOf("Off-plan and ready together")).toBeLessThan(html.indexOf("Middle half"));

    const lines = buildWhatsAppSummary(result, agent).split("\n");
    expect(lines.slice(1, 5)).toEqual([offPlan.line, ready.line, "Off-plan and ready together:", `Median price: ${aed(result.summary!.medianPrice)}`]);
  });

  it("use price per sq ft when that was the question", async () => {
    const result = await ask("price per sq ft for 1-bed apartments in JVC");
    const { offPlan, ready } = result.registrationSplit!;
    const html = report(result);
    expect(SPLIT.exec(html)![0]).toContain("Median per sq ft");
    expect(rowsOf(html).map((row) => row[1])).toEqual([dirhams(offPlan.median), dirhams(ready.median)]);
    expect(buildWhatsAppSummary(result, agent)).toContain(ready.line);
  });

  it("are shown in Arabic", async () => {
    const result = await ask("What did 1-bed apartments in JVC sell for?", "ar");
    setLanguage("ar");
    const { offPlan, ready } = result.registrationSplit!;
    const html = report(result);
    expect(rowsOf(html)).toEqual([["على الخارطة", aed(offPlan.median), num(offPlan.count)], ["جاهز", aed(ready.median), num(ready.count)]]);
    const text = buildWhatsAppSummary(result, agent);
    for (const part of [offPlan.line, ready.line, "على الخارطة وجاهز معًا:"]) expect(text).toContain(part);
    for (const output of [html, text]) expect(output).not.toMatch(/Off-plan|Ready|together/);
  });

  it.each(["ready 1-bed apartments in JVC", "off-plan 1-bed apartments in JVC", "is 1.2M a fair price for a 1-bed apartment in JVC"])("aren't split for: %s", async (question) => {
    const result = await ask(question);
    expect(reportKind(result)).toBe("sales");
    expect(report(result)).not.toContain("data-report-split");
    for (const output of [report(result), buildWhatsAppSummary(result, agent)]) expect(output).not.toContain("Off-plan and ready together");
  });
});
