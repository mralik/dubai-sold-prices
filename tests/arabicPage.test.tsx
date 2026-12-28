import { readdirSync, readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { ARABIC } from "../web/src/arabic";
import { AnswerCard } from "../web/src/components/AnswerCard";
import { ShareAnswer } from "../web/src/components/ShareAnswer";
import { AgentReport } from "../web/src/components/AgentReport";
import { Footer } from "../web/src/components/Footer";
import { HowItWorks } from "../web/src/components/HowItWorks";
import { Interpretation } from "../web/src/components/Interpretation";
import { BudgetCard } from "../web/src/components/BudgetCard";
import { PriceCheckCard } from "../web/src/components/PriceCheckCard";
import { RentCard } from "../web/src/components/RentCard";
import { RentCheckCard } from "../web/src/components/RentCheckCard";
import { PriceCard } from "../web/src/components/PriceCard";
import { RecordsTable } from "../web/src/components/RecordsTable";
import ReportView from "../web/src/components/ReportView";
import { SearchBox } from "../web/src/components/SearchBox";
import { StatTiles } from "../web/src/components/StatTiles";
import { aed, dateShort, roomsLabel, salesCount } from "../web/src/format";
import { setLanguage, t } from "../web/src/language";
import { buildReportTitle, buildWhatsAppSummary } from "../web/src/report";
import { cardFilters, comparisonCallout } from "../web/src/shareCard";
import { answerPath } from "../web/src/shareLink";

const src = new URL("../web/src/", import.meta.url);
const sources = [...readdirSync(src), ...readdirSync(new URL("components/", src)).map((name) => `components/${name}`)]
  .filter((name) => /\.tsx?$/.test(name) && !/^(?:arabic|language)\.ts$/.test(name)).map((name) => readFileSync(new URL(name, src), "utf8"));

beforeEach(() => setLanguage("ar"));
afterEach(() => setLanguage("en"));

/** Text and labels a visitor would see, without markup, code or the data's own Latin names. */
function visible(element: ReactElement): string {
  const html = renderToStaticMarkup(element);
  const labels = [...html.matchAll(/(?:aria-label|placeholder|title)="([^"]*)"/g)].map((match) => match[1]);
  return [html.replace(/<pre[\s\S]*?<\/pre>/g, "").replace(/<[^>]+lang="en"[\s\S]*?<\/p>/g, "").replace(/<[^>]+>/g, " "), ...labels].join(" ");
}
const latin = (text: string) => (text.replace(/thealik\.com|soldindubai\.com/g, " ").replace(/&\w+;|&#\w+;/g, " ").match(/[A-Za-z]{3,}/g) ?? []).filter((word) => !/^(?:SQL|PDF|data|dubai|https?|Dubai|Sample|Tower)$/.test(word));

describe("the Arabic page", () => {
  it("has Arabic for every t(\"...\")", () => {
    const keys = sources.flatMap((source) => [...source.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)].map((match) => JSON.parse(`"${match[1]}"`) as string));
    expect(keys.length).toBeGreaterThan(150);
    expect([...new Set(keys)].filter((key) => !ARABIC[key])).toEqual([]);
  });

  it("keeps every {value} in the translation", () => {
    const values = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const [english, arabic] of Object.entries(ARABIC)) expect(values(arabic), english).toEqual(values(english));
  });

  it("uses only spacing classes that follow the reading direction", () => {
    const fixed = sources.flatMap((source) => source.match(/(?<=[\s"`:])(?:m[lr]|p[lr])-[\d[]\S*|(?<=[\s"`:])text-(?:left|right)\b|(?<=[\s"`:])border-[lr]\b/g) ?? []);
    expect(fixed).toEqual([]);
  });

  it("leaves no English on an answer", async () => {
    const result = await ask("بكم بيعت الشقق بغرفتي نوم في دبي مارينا؟", "ar");
    const compared = await ask("قارن بين دبي مارينا والخليج التجاري", "ar");
    const checked = await ask("هل 1.2 مليون سعر عادل لشقة غرفة وصالة في دبي مارينا؟", "ar");
    expect(checked.priceCheck).toBeDefined();
    const rent = await ask("هل 7000 درهم شهريا مناسب لشقة غرفة وصالة في دبي مارينا؟", "ar");
    expect(rent.rentCheck).toBeDefined();
    const areas = await ask("أين يمكنني شراء شقة غرفة وصالة بأقل من 1.5 مليون درهم؟", "ar");
    const within = await ask("شقق غرفة وصالة في دبي مارينا بأقل من 2 مليون درهم", "ar");
    expect([areas.budget?.scope, within.budget?.scope]).toEqual(["city", "places"]);
    const onAsk = () => undefined;
    const agent = { name: "ليلى", agency: "شركة", note: "ملاحظة" };
    const screens = [
      <AnswerCard result={result} />, <StatTiles result={result} />, <Interpretation result={result} />, <RecordsTable result={result} />, <AgentReport result={result} />,
      <ReportView result={result} agent={agent} onClose={() => undefined} />, <PriceCard result={result} variant="square" />, <PriceCard result={compared} variant="story" />,
      <AnswerCard result={checked} />, <PriceCheckCard result={checked} />, <StatTiles result={checked} />, <Interpretation result={checked} />, <ReportView result={checked} agent={agent} onClose={() => undefined} />, <PriceCard result={checked} variant="square" />, <PriceCard result={checked} variant="story" />,
      <AnswerCard result={rent} />, <RentCheckCard result={rent} />, <RentCard result={rent} />, <Interpretation result={rent} />,
      <AnswerCard result={areas} />, <BudgetCard result={areas} onAsk={onAsk} />, <ShareAnswer result={areas} shareHref="x" />, <Interpretation result={areas} />, <PriceCard result={areas} variant="square" />, <PriceCard result={areas} variant="story" />,
      <AnswerCard result={within} />, <BudgetCard result={within} onAsk={onAsk} />, <RecordsTable result={within} />, <ReportView result={within} agent={agent} onClose={() => undefined} />,
      <HowItWorks meta={null} />, <Footer meta={null} />, <SearchBox value="" onChange={() => undefined} onSubmit={() => undefined} loading={false} />,
    ];
    for (const screen of screens) expect(latin(visible(screen))).toEqual([]);
  });

  it("writes the report, WhatsApp text and share card in Arabic", async () => {
    const result = await ask("بكم بيعت الشقق بغرفتي نوم في دبي مارينا؟", "ar");
    expect(buildReportTitle(result.plan, result.placeLabels)).toMatch(/^بيانات البيع: شقق بغرفتي نوم في دبي مارينا، يناير 2024 – أكتوبر 2026$/);
    expect(latin(buildWhatsAppSummary(result, { name: "ليلى", agency: "" }))).toEqual([]);
    expect(cardFilters(result)).toBe("غرفتا نوم · شقق · على الخارطة وجاهز");
    const english = comparisonCallout(await ask("Compare Dubai Marina and Business Bay"));
    expect(english!.pctLabel).toMatch(/^[+−]\d+%$/);
    expect(comparisonCallout(await ask("قارن بين دبي مارينا والخليج التجاري", "ar"))!.pctLabel).toBe(english!.pctLabel);
  });

  it("formats money, dates and counts", () => {
    expect([aed(1_100_000), aed(950_000), dateShort("2026-11-30"), roomsLabel("2"), salesCount(2), salesCount(14)]).toEqual(["1.1 مليون درهم", "950 ألف درهم", "30 نوفمبر 2026", "غرفتا نوم", "صفقتا بيع", "14 صفقة بيع"]);
  });

  it("keeps the language in links, and goes back to English", () => {
    expect(answerPath("Villas in JVC", "2026-10", "ar")).toBe("/ar/answer?q=Villas+in+JVC&data=2026-10");
    setLanguage("en");
    expect(t("Median price")).toBe("Median price");
    expect(answerPath("Villas in JVC", "2026-10")).not.toContain("lang");
    expect(answerPath("فلل", "2026-10")).toContain("lang=en");
  });
});
