import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import app from "../server/app";
import { ask } from "../server/ask";
import { arabicCount, arabicMoney, hasArabic, matchKey } from "../server/arabic/letters";
import { arabicPlace } from "../server/arabic/names";
import { readArabic } from "../server/arabic/read";
import { arabicSentence } from "../server/arabic/write";
import { AREAS } from "../server/areas";
import { demoPlan } from "../server/demoPlanner";
import { tidyArabicArea, usableArabicName } from "../data/arabicNames";

const load = (name: string) => (JSON.parse(readFileSync(new URL(`../evals/${name}.json`, import.meta.url), "utf8")) as { q: string }[]).map(({ q }) => q);
const planOf = (question: string) => demoPlan(readArabic(question)?.english ?? question);
/** Every figure in a sentence, whatever the words around it. */
const figures = (text: string) => (text.replace(/\((?:Jan[^)]*|يناير[^)]*)\)/g, "").match(/\d[\d,.]*\d|\d/g) ?? []).sort();

describe("reading Arabic questions", () => {
  it.each([
    ["كم سعر شقة غرفة وصالة في قرية جميرا الدائرية؟", "What did 1-bed apartments in JVC sell for?"],
    ["أسعار الفلل في نخلة جميرا آخر ٦ أشهر", "Villa prices in Palm Jumeirah in the last 6 months"],
    ["قارن بين دبي مارينا والخليج التجاري", "Compare Dubai Marina and Business Bay"],
    ["سعر القدم المربعة في الربع الأول من عام 2026 في دبي هيلز", "Price per sq ft in Dubai Hills in Q1 2026"],
    ["كم عدد الصفقات على الخارطة في دبي الجنوب العام الماضي", "How many off-plan sales in Dubai South last year?"],
    ["بكم الشقة غرفتين بالمارينا", "2-bed apartments in Dubai Marina"],
  ])("%s", (arabic, english) => {
    expect(planOf(arabic)).toEqual(demoPlan(english));
  });

  it("finds every area by its Arabic name", () => {
    for (const { name } of AREAS) expect(planOf(`شقق في ${arabicPlace(name)}`).areas).toEqual([name]);
  });

  it("ignores spelling differences", () => {
    expect(matchKey("الإمارات")).toBe(matchKey("الامارات"));
    expect(matchKey("شُقَّة")).toBe(matchKey("شقه"));
    expect(matchKey("دبى")).toBe(matchKey("دبي"));
    expect(readArabic("شقق في JVC منذ ٢٠٢٥")!.english).toContain("2025");
  });

  it("never drops a word it doesn't know", async () => {
    const answer = await ask("شقق مفروشة في دبي مارينا", "ar");
    expect([answer.unsupported, ...answer.warnings].join(" ")).toContain("«مفروشة»");
    expect((await ask("أسعار الشقق في الشارقة", "ar")).unsupported).toContain("«الشارقة»");
  });

  it("quotes the visitor's own words in a refusal", async () => {
    expect((await ask("أغلى فيلا في نخلة جميرا", "ar")).unsupported).toContain("«أغلى»");
  });

  it("never quotes English back at an Arabic question", async () => {
    for (const question of load("arabic")) {
      const answer = await ask(question, "ar");
      expect([answer.unsupported ?? "", ...answer.warnings].join(" ").match(/[A-Za-z]{2,}/g) ?? [], question).toEqual([]);
    }
  });

  it("leaves English questions alone", () => {
    expect(readArabic("1-bed apartments in JVC")).toBeNull();
  });
});

describe("writing Arabic answers", () => {
  const questions = [...load("questions"), ...load("holdout"), "Rental yield in JVC", "1-bed prices in JVC since 2024", "Villas in JLT in January 2025",
    "Is AED 1,325,000 fair for a 1-bed in JVC?", "Is 9M fair for a 1-bed in JVC?", "Is 100k ok for a 1-bed in JVC?", "Is 1,500 per sq ft good for a 1-bed in JVC?", "Is 1.2M ok for a 1-bed of 800 sq ft in JVC?", "Is 1.2M ok for a 1-bed of 9,000 sq ft in JVC?",
    "Is 3M fair for a 3-bed in Dubai Hills?", "Is 1.3M fair for a 1 bed?", "Is 1M fair for a 1 bed in JVC and JLT", "Is AED 1,200 fair for a 1 bed in JVC", "Is 1M fair for a 5 bed villa in JLT",
    "Where can I buy a 1-bed under AED 1M?", "ready 2-bed apartments under 1,234,567 last 3 months", "4-bed villas under 200k", "studio under 420k", "What can I get for 1M?", "1-bed under 40k", "5 bed townhouse under 300k",
    "1-bed in JVC vs JLT under 1M", "1-bed price trend in JVC under 1M", "villas in Dubai Hills under 5M", "1-bed rent under 80k in JVC", "studio villas under 1M",
    "2-bed over 2 million", "villas between 3M and 3.005M", "villas over 90M", "apartments 800 to 1,000 sq ft in JVC under 1.2M", "2-bed over 1,000 sq ft in Dubai Marina vs JLT", "apartments over 1,000 sq ft",
    "1-bed rent between 70k and 90k", "1-bed rent under 80k", "2-bed under 15k a month", "studio rent under 11k", "rent under 100k", "rent under 90k in JVC and JLT", "1-bed rent over 90k", "Compare Dubai Marina, JLT and JVC", "Compare studios and 1-beds in JVC",
    "1 to 3 bed price trend in Dubai Marina", "studio and 1-bed rent in JVC and JLT", "yield for studios vs 1-bed in JVC", "1-3 bed in JVC and JLT", "1-bed and 2-bed in JVC since 2024", "1-bed and 2-bed in JVC under 1M", "1-bed under 1M or 2M in JVC"];

  it("has Arabic for every sentence, with the same figures", async () => {
    for (const question of questions) {
      const english = await ask(question);
      const arabic = await ask(question, "ar");
      const pairs: [string, string][] = [
        ...(english.answer ? [[english.answer.headline, arabic.answer!.headline] as [string, string]] : []),
        ...(english.answer?.details ?? []).map((line, i): [string, string] => [line, arabic.answer!.details[i]!]),
        ...english.warnings.map((line, i): [string, string] => [line, arabic.warnings[i]!]),
        ...(english.registrationSplit ? [[english.registrationSplit.ready.line, arabic.registrationSplit!.ready.line], [english.registrationSplit.offPlan.line, arabic.registrationSplit!.offPlan.line]] as [string, string][] : []),
      ];
      for (const [from, to] of pairs) {
        expect(to, from).not.toBe(from);
        // 1 and 2 are words in Arabic ("صفقتان"), and so are bedroom counts.
        const missing = figures(from).filter((figure) => figure.length > 1 && !to.includes(figure));
        expect(missing, `${from} -> ${to}`).toEqual([]);
      }
      if (english.unsupported) expect(hasArabic(arabic.unsupported!), english.unsupported).toBe(true);
      for (const label of [...arabic.interpretation, ...arabic.placeLabels]) expect(hasArabic(label), label).toBe(true);
      // The figures themselves are untouched, and chart lines still match their data.
      expect(arabic.summary).toEqual(english.summary);
      for (const key of arabic.seriesKeys) expect(arabic.series.every((point) => key in point)).toBe(true);
    }
  });

  it("changes the noun with the number", () => {
    expect([1, 2, 3, 10, 11, 100, 103, 5414].map((count) => arabicCount(count, "contract"))).toEqual(["عقد واحد", "عقدين", "3 عقود", "10 عقود", "11 عقدًا", "100 عقد", "103 عقود", "5,414 عقدًا"]);
    expect(arabicSentence("There were 2 sales of villas in JLT in November 2026.")).toContain("سُجلت صفقتا بيع");
  });

  it("writes money the Arabic way", () => {
    expect([arabicMoney("AED 1.1M"), arabicMoney("AED 950K"), arabicMoney("AED 76,072")]).toEqual(["1.1 مليون درهم", "950 ألف درهم", "76,072 درهم"]);
  });

  it("gives examples and home page questions that read back to the same plan", async () => {
    const meta = await (await app.request("/api/meta")).json() as { examples: string[]; arabicExamples: string[] };
    const [english, arabic] = await Promise.all(["/api/snapshot", "/api/snapshot?lang=ar"].map(async (url) => (await app.request(url)).json())) as Record<"busiest" | "rising" | "falling" | "launches", { question: string }[]>[];
    const pairs = meta.examples.map((question, i): [string, string] => [question, meta.arabicExamples[i]!]);
    for (const list of ["busiest", "rising", "falling", "launches"] as const) english![list].forEach((item, i) => pairs.push([item.question, arabic![list][i]!.question]));
    expect(pairs.length).toBeGreaterThan(8);
    for (const [from, to] of pairs) {
      expect(hasArabic(to), from).toBe(true);
      const { unsupportedReason: _a, ...want } = demoPlan(from);
      const { unsupportedReason: _b, ...got } = planOf(to);
      expect(got, `${from} -> ${to}`).toEqual(want);
    }
  });

  it("answers through the API in the language asked for", async () => {
    const post = async (body: object) => (await app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json() as Promise<{ question: string; answer: { headline: string } }>;
    const arabic = await post({ question: "أسعار الشقق في دبي مارينا", language: "ar" });
    expect(arabic.question).toBe("أسعار الشقق في دبي مارينا");
    expect(arabic.answer.headline).toContain("دبي مارينا");
    expect((await post({ question: "أسعار الشقق في دبي مارينا" })).answer.headline).toContain("Dubai Marina");
  });
});

describe("official Arabic names", () => {
  it("skips damaged and unmatched ones", () => {
    expect(usableArabicName("Binghatti Views", "بن غاطي ??ل ف?وز")).toBeNull();
    expect(usableArabicName("Ciel", "Ciel")).toBeNull();
    expect(usableArabicName("Marina Tower 2", "برج المارينا 1")).toBeNull();
    expect(usableArabicName("Princess Tower", " برج  الأميرة ")).toBe("برج الأميرة");
  });

  it("tidies area spelling", () => {
    expect(["البرشاء الاولى", "محيصنه الثانيه", "الخليج التجارى", "جبل على الأولى"].map(tidyArabicArea)).toEqual(["البرشاء الأولى", "محيصنة الثانية", "الخليج التجاري", "جبل علي الأولى"]);
  });
});
