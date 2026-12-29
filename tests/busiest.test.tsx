import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ask, type AskResult } from "../server/ask";
import { answerPreview } from "../server/answerPreview";
import { query } from "../server/database";
import { isUnusual } from "../server/unusual";
import { BusiestCard } from "../web/src/components/BusiestCard";
import { setLanguage } from "../web/src/language";
import { answerTitle } from "../web/src/report";
import { canShareCard, cardFigures, cardPlaces } from "../web/src/shareCard";

afterEach(() => setLanguage("en"));
const card = (result: AskResult) => renderToStaticMarkup(<BusiestCard result={result} onAsk={() => undefined} />);

describe("which area had the most sales", () => {
  it("counts the same sales as the records", async () => {
    const { busiest, plan } = await ask("Which area had the most villa sales last month?");
    const sales = (await query<{ transaction_id: string; area: string }>("SELECT transaction_id, area_name_en AS area FROM sales WHERE property_type = 'villa' AND substr(CAST(instance_date AS VARCHAR), 1, 7) = ?", [plan.dateTo])).filter((sale) => !isUnusual(sale.transaction_id));
    const counts = new Map<string, number>();
    for (const { area } of sales) counts.set(area, (counts.get(area) ?? 0) + 1);
    expect(plan.dateFrom).toBe(plan.dateTo);
    expect(busiest!.total).toBe(sales.length);
    expect(busiest!.areas).toBe(counts.size);
    expect(busiest!.rows.map((row) => row.count)).toEqual([...counts.values()].sort((a, b) => b - a).slice(0, 10));
  });

  it("leads each area to an answer with the same number, in both languages", async () => {
    for (const [language, question] of [["en", "busiest areas for 1-bed apartment sales in the last 3 months"], ["en", "Which area had the most sales?"], ["ar", "أي منطقة سجلت أكثر صفقات بيع الشقق الشهر الماضي؟"]] as const) {
      const { busiest } = await ask(question, language);
      for (const row of busiest!.rows.slice(0, 4)) {
        const answer = await ask(row.question, language);
        expect(answer.summary?.count, row.question).toBe(row.count);
        expect(answer.plan.metric).toBe("count");
        expect(answer.warnings, row.question).toEqual([]);
      }
    }
  });

  it("can be filtered and shared, and names itself", async () => {
    const result = await ask("Which area had the most sales?", "en", { type: "villa", period: "3m" });
    expect(result.plan).toMatchObject({ busiest: true, propertyType: "villa" });
    expect(Object.keys(result.filters!).sort()).toEqual(["beds", "period", "status", "type"]);
    expect(canShareCard(result)).toBe(true);
    expect(cardPlaces(result)).toEqual(["Areas with the most sales"]);
    expect(cardFigures(result)!.rows[0]!.value).toBe(String(result.busiest!.rows[0]!.count));
    expect(answerTitle(result)).toBe("Areas with the most sales · villas | Sold in Dubai");
    expect((await answerPreview("Which area had the most sales?", "en", {}, []))!.title).toContain("Areas with the most sales");
    expect(card(result)).toContain(result.busiest!.rows[0]!.name);
  });

  it("is all in Arabic on the Arabic page", async () => {
    setLanguage("ar");
    const result = await ask("ما هي المناطق الأكثر مبيعا في دبي؟", "ar");
    expect(result.busiest).toBeDefined();
    const text = [result.answer!.headline, ...result.answer!.details, ...result.interpretation, card(result).replace(/<[^>]+>/g, " ")].join(" ")
      // A name only the sample data has.
      .replaceAll("Burj Khalifa Area", "");
    expect(text.match(/[A-Za-z]{2,}/g)).toBeNull();
  });

  it("isn't an answer to other questions", async () => {
    for (const question of ["Which area has the highest prices?", "most popular areas to rent", "best areas", "Which developer sold the most?", "busiest month"]) {
      const result = await ask(question);
      expect(result.busiest, question).toBeUndefined();
      expect(result.answer, question).toBeNull();
    }
    expect((await ask("Which area had the most 1-bed sales under AED 1M?")).budget?.scope).toBe("city");
  });
});
