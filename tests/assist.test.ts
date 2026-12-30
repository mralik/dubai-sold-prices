import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../server/app";
import { AI_HELPED, ask, NOT_IN_THE_RECORDS } from "../server/ask";
import { demoPlan, unusedPhrases } from "../server/demoPlanner";
import { amountsIn, plainQuestion, readForm, useAssistant, type AssistForm } from "../server/assist";

// Sample data runs from January 2024 to October 2026. No test calls a real model.
const FORM: AssistForm = { answerable: true, other_place: "", subject: "price", type: "any", bedrooms: "any", status: "any", trend: "none", from: "", to: "", budget: 0, asking: 0, asking_monthly: false, size_sqft: 0 };
const replyWith = (form: Partial<AssistForm>) => ({ choices: [{ message: { content: JSON.stringify({ ...FORM, ...form }) } }] });
function model(reply: unknown) {
  const run = vi.fn(async (_model: string, _input: object) => reply);
  useAssistant(run);
  return run;
}
const sent = (run: ReturnType<typeof model>) => (run.mock.calls[0]![1] as { messages: { content: string }[] }).messages.at(-1)!.content;
const JVC = "Jumeirah Village Circle";
const UNCLEAR = "Has the shine come off JVC studios?";

afterEach(() => { useAssistant(null); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("AI backup", () => {
  it("isn't asked when the built-in reader understands the question, or is sure it can't be answered", async () => {
    const run = model(replyWith({}));
    for (const question of ["1-bed apartments in JVC", "Will prices in JLT go up next year?", "Should I buy in JVC?", "Flat prices in Sharjah"]) await ask(question);
    expect(run).not.toHaveBeenCalled();
  });

  it("reads an unclear question, and the page says so", async () => {
    const run = model(replyWith({ bedrooms: "studio", trend: "month" }));
    const result = await ask(UNCLEAR);
    expect(result).toMatchObject({ question: UNCLEAR, unsupported: null, planner: { mode: "assisted" }, plan: { areas: [JVC], rooms: "studio", groupBy: "month" } });
    expect(result.warnings).toContain(AI_HELPED);
    expect(result.summary!.count).toBe((await ask("JVC studios month by month")).summary!.count);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("never sends the place name, and keeps the place code found", async () => {
    const run = model(replyWith({ trend: "month" }));
    await ask(UNCLEAR);
    expect(sent(run)).toContain("PLACE1");
    expect(sent(run)).not.toMatch(/JVC/i);
  });

  it("sends the visitor's own words, not the corrected ones", async () => {
    const run = model(replyWith({ subject: "sales_count" }));
    await ask("JVC sparkle: are homes shifting?");
    expect(sent(run)).toBe("Question: PLACE1 sparkle: are homes shifting?");
  });

  it("keeps details the built-in reader found for certain", async () => {
    model(replyWith({ bedrooms: "3", type: "villa", from: "2024-01", to: "2024-12" }));
    const { plan } = await ask("My cousin just closed on a 1 bed apartment in JVC in 2025, reasonable?");
    expect(plan).toMatchObject({ rooms: "1", propertyType: "apartment", dateFrom: "2025-01", dateTo: "2025-12" });
  });

  it("keeps an amount, and whether it's yearly, when code already read it", async () => {
    model(replyWith({ subject: "rent", asking: 78_000, asking_monthly: true }));
    const { plan } = await ask("Landlord in JVC wants 78k rent for my one bed, daylight robbery?");
    expect(plan.rentCheck ?? { amount: 78_000, monthly: false }).toMatchObject({ amount: 78_000, monthly: false });
  });

  it("refuses an amount that isn't in the question", async () => {
    model(replyWith({ asking: 950_000 }));
    const result = await ask(UNCLEAR);
    expect(result.planner.mode).toBe("demo");
    expect(result.plan.asking).toBeUndefined();
  });

  it("doesn't drop an amount the visitor gave", async () => {
    model(replyWith({ bedrooms: "studio" }));
    const result = await ask("how many JVC homes sparkle 750k");
    expect(result.planner.mode).toBe("demo");
    expect(result.unsupported).toContain("750k");
  });

  it("never turns an unknown name into an answer for all of Dubai", async () => {
    model(replyWith({}));
    expect((await ask("Binghatti Skyflame 1")).unsupported).toContain("I don't recognise");
    model(replyWith({ bedrooms: "1", budget: 900_000 }));
    expect((await ask("sparkly 1 beds in Zanzibar Gardens under 900k")).planner.mode).toBe("demo");
  });

  it("lists areas for a budget with no place", async () => {
    model(replyWith({ type: "townhouse", budget: 3_500_000 }));
    expect(await ask("we could stretch to 3.5M dirhams for a townhouse, ideas?")).toMatchObject({ planner: { mode: "assisted" }, plan: { areas: [], budget: 3_500_000 } });
  });

  it("doesn't answer for another place when it finds a name code doesn't know", async () => {
    model(replyWith({ other_place: "Narnia Heights" }));
    const result = await ask("Prices in Narnia Heights");
    expect(result.unsupported).toContain("I don't recognise 'Narnia Heights' yet.");
    expect(result.planner.mode).toBe("demo");
  });

  it("says when the records can't answer", async () => {
    model(replyWith({ answerable: false }));
    const result = await ask("Quietest street in JVC");
    expect(result).toMatchObject({ unsupported: NOT_IN_THE_RECORDS, sql: null });
  });

  it("gives the built-in answer when the model fails, and doesn't let it be cached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const alone = await ask(UNCLEAR);
    const down = async () => { throw new Error("4006: daily free allocation used"); };
    for (const run of [down, async () => ({}), async () => ({ response: "Sure! Prices are up 20%." }), async () => replyWith({ subject: "gossip" as never })]) {
      useAssistant(run);
      const result = await ask(UNCLEAR);
      expect({ ...result, timingMs: 0, planner: null }).toEqual({ ...alone, timingMs: 0, planner: null });
      expect(result.planner).toMatchObject({ mode: "demo", retry: run === down });
    }
    useAssistant(down);
    const response = await app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: UNCLEAR }) });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("stops waiting for a slow model", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    useAssistant(() => new Promise(() => {}));
    const asked = ask(UNCLEAR);
    await vi.advanceTimersByTimeAsync(6_000);
    expect((await asked).planner).toMatchObject({ mode: "demo", retry: true });
  });

  it("answers in Arabic, and sends the visitor's own Arabic without the place", async () => {
    const run = model(replyWith({ trend: "month" }));
    const question = "هل راحت هيبة قرية جميرا الدائرية؟";
    const result = await ask(question, "ar");
    expect(sent(run)).toContain("Arabic question: هل راحت هيبة PLACE1؟\n");
    expect(sent(run)).not.toMatch(/جميرا|JVC|jumeirah/i);
    expect(result.plan).toMatchObject({ areas: [JVC], groupBy: "month" });
    expect(result.warnings.join(" ")).toContain("ساعد نموذج ذكاء اصطناعي");
    model(replyWith({ answerable: false }));
    expect((await ask(question, "ar")).unsupported).toBe("لا تجيب سجلات البيع والإيجار عن هذا السؤال.");
  });
});

describe("place names in an Arabic question", () => {
  const contentFor = async (question: string) => {
    const run = model(replyWith({}));
    await ask(question, "ar");
    expect(run, question).toHaveBeenCalledTimes(1);
    return sent(run);
  };

  it.each([
    ["with a letter joined on", "هل راحت هيبة شقق بدبي مارينا؟", /مارينا|marina/i],
    ["two places", "هل راحت هيبة دبي مارينا أو الخليج التجاري؟", /مارينا|marina|الخليج|business/i],
    ["the same place twice", "دبي مارينا هل راحت هيبة دبي مارينا؟", /مارينا|marina/i],
    ["in English letters", "هل راحت هيبة Dubai Marina؟", /marina/i],
    ["misspelled in English letters", "هل راحت هيبة Dubai Marena؟", /mar[ei]na/i],
  ])("are never sent: %s", async (_case, question, name) => {
    const content = await contentFor(question);
    expect(content).toContain("PLACE1");
    expect(content).not.toMatch(name);
  });
});

describe("the form", () => {
  it.each([
    [{ subject: "rent", bedrooms: "2" }, ["jvc"], "rent for 2 bed in jvc"],
    [{ subject: "yield", bedrooms: "studio", status: "ready" }, ["jvc"], "rental yield for studio in jvc"],
    [{ type: "villa", from: "2024-01", to: "2025-12", trend: "year" }, ["jvc"], "median price for villas in jvc year by year from 2024 to 2025"],
    [{ subject: "sales_count", from: "2026-03", to: "2026-05" }, ["jvc"], "number of sales for homes in jvc from March 2026 to May 2026"],
    [{ bedrooms: "2", asking: 2_400_000 }, ["jvc"], "is aed 2400000 a fair price for 2 bed in jvc"],
    [{ subject: "rent", bedrooms: "1", asking: 7_000, asking_monthly: true }, ["jvc"], "is aed 7000 a month a fair rent for 1 bed in jvc"],
    [{ bedrooms: "1", budget: 900_000 }, [], "1 bed in dubai under aed 900000"],
    [{ bedrooms: "1" }, ["jvc", "jlt"], "median price for 1 bed jvc vs jlt"],
  ] as [Partial<AssistForm>, string[], string][])("%j", (form, places, question) => {
    expect(plainQuestion({ ...FORM, ...form }, places)).toBe(question);
  });

  it("always turns into a question the built-in reader fully understands", () => {
    const wrong: string[] = [];
    let tried = 0;
    for (const subject of ["price", "price_per_sqft", "sales_count", "rent", "yield"] as const) for (const type of ["any", "apartment", "villa", "townhouse"] as const) for (const bedrooms of ["any", "studio", "1", "5+"] as const)
      for (const status of ["any", "off-plan", "ready"] as const) for (const trend of ["none", "month", "year"] as const) for (const [from, to] of [["", ""], ["2025-01", "2025-12"], ["2024-01", "2025-12"], ["2026-01", "2026-10"], ["2026-03", "2026-05"], ["2026-10", "2026-10"]] as const)
        for (const money of [{}, { budget: 900_000 }, { asking: 1_500_000 }, { asking: 1_500_000, size_sqft: 800 }]) {
          const form = { ...FORM, subject, type, bedrooms, status, trend, from, to, ...money };
          const question = plainQuestion(form, ["jvc"]);
          // A price check needs bedrooms or a size, and a rent check needs bedrooms. The answer asks for them.
          if ("asking" in money && bedrooms === "any" && (subject === "rent" || !("size_sqft" in money))) continue;
          const plan = demoPlan(question);
          tried++;
          const asksPrice = subject !== "rent" && subject !== "yield";
          const right = plan.status === "ok" && unusedPhrases(question).length === 0 && plan.areas.join() === JVC
            && plan.rooms === bedrooms && (plan.propertyType === type || (type === "any" && bedrooms === "studio"))
            && (!asksPrice || plan.registration === status)
            && (subject !== "rent" || plan.rentals === "rent") && (subject !== "yield" || plan.rentals === "yield")
            && (from === "" || form.asking > 0 || (plan.dateFrom === from && plan.dateTo.replace("2026-12", "2026-10") === to))
            && (!(asksPrice && form.asking) || plan.asking?.price === form.asking) && (!(asksPrice && form.budget) || plan.budget === form.budget);
          if (!right) wrong.push(`${question} => ${plan.unsupportedReason || JSON.stringify(plan)}`);
        }
    expect(tried).toBe(15_984);
    expect([wrong.length, ...wrong.slice(0, 6)]).toEqual([0]);
  });

  it("is only accepted when every field is valid", () => {
    expect(readForm(replyWith({}))).toEqual(FORM);
    expect(readForm({ response: FORM })).toEqual(FORM);
    for (const bad of [{ from: "2026-13" }, { budget: -1 }, { bedrooms: "9" }, { answerable: "yes" }]) expect(readForm(replyWith(bad as never)), JSON.stringify(bad)).toBeNull();
    for (const reply of [null, "", {}, { response: "{" }, { response: null }]) expect(readForm(reply)).toBeNull();
  });

  it("finds the amounts written in a question", () => {
    expect(amountsIn("is 2.4m or 1,900 a foot or 85k ok")).toEqual([2.4, 2_400_000, 1900, 85, 85_000]);
  });
});
