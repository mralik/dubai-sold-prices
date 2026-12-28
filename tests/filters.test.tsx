import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../server/app";
import { ask, type AskResult } from "../server/ask";
import { FILTER_KEYS, readFilters, withFilter, type Filters } from "../server/filters";
import { useAssistant } from "../server/assist";
import { AnswerFilters } from "../web/src/components/AnswerFilters";
import { Interpretation } from "../web/src/components/Interpretation";
import { AnswerCard } from "../web/src/components/AnswerCard";
import { setLanguage } from "../web/src/language";
import { answerPath, readAnswerSearch, readFilterSearch } from "../web/src/shareLink";

// Sample data runs from January 2024 to October 2026.
afterEach(() => { setLanguage("en"); useAssistant(null); });

const figures = ({ plan, answer, summary, sql, history, rent, priceCheck, rentCheck, budget, unsupported }: AskResult) => ({ plan, answer, summary, sql, history, rent, priceCheck, rentCheck, budget, unsupported });
const Q = "1-bed apartments in JVC";

describe("filters give the same answer as asking", () => {
  it.each([
    [Q, { beds: "2" }, "2-bed apartments in JVC"],
    [Q, { beds: "any", type: "villa" }, "villas in JVC"],
    [Q, { status: "ready" }, "ready 1-bed apartments in JVC"],
    [Q, { status: "off-plan", show: "sales" }, "number of off-plan sales for 1-bed apartments in JVC"],
    [Q, { show: "psf" }, "price per sq ft for 1-bed apartments in JVC"],
    [Q, { show: "rent" }, "rent for 1-bed apartments in JVC"],
    [Q, { show: "yield" }, "rental yield for 1-bed apartments in JVC"],
    [Q, { period: "2025" }, "1-bed apartments in JVC in 2025"],
    [Q, { period: "3m" }, "1-bed apartments in JVC in the last 3 months"],
    [Q, { period: "6m", beds: "studio" }, "studio apartments in JVC in the last 6 months"],
    ["studios in JVC in 2025", { period: "latest" }, "studios in JVC"],
    ["Compare JVC and JLT 1-bed prices", { beds: "2" }, "Compare JVC and JLT 2-bed prices"],
    ["Rent for a 2-bed apartment in JLT", { show: "price" }, "2-bed apartments in JLT"],
    ["Is AED 1.2M fair for a 1-bed apartment in JVC?", { beds: "2" }, "Is AED 1.2M fair for a 2-bed apartment in JVC?"],
    ["Is AED 85K a fair rent for a 1-bed in JVC?", { beds: "2" }, "Is AED 85K a fair rent for a 2-bed in JVC?"],
    ["1-bed in JVC under 1.2M", { beds: "studio" }, "studio in JVC under 1.2M"],
  ] as [string, Filters, string][])("%s %j", async (question, filters, words) => {
    const [filtered, asked] = [await ask(question, "en", filters), await ask(words)];
    expect(asked.unsupported).toBeNull();
    expect(figures(filtered)).toEqual(figures(asked));
    expect(filtered).toMatchObject({ question, filtered: true });
  });
});

describe("filters", () => {
  it("always show the change that was made", async () => {
    const wrong: string[] = [];
    for (const question of [Q, "Compare JVC and JLT 1-bed prices", "Rent for a 2-bed in JLT", "Rental yield for studios in Dubai Marina", "JVC prices month by month", "How have JVC prices changed since 2024?", "Is AED 1.2M fair for a 1-bed apartment in JVC?", "Is AED 85K a fair rent for a 1-bed in JVC?", "1-bed in JVC under 1.2M", "Where can I buy a 1-bed apartment under AED 1M?"]) {
      const { filters: shown } = await ask(question);
      for (const key of FILTER_KEYS) for (const option of shown![key]?.options ?? []) {
        const { filters } = await ask(question, "en", { [key]: option });
        if (filters?.[key]?.value !== option) wrong.push(`${question} ${key}=${option} shows ${filters?.[key]?.value}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("offer only what fits the question", async () => {
    const offered = async (question: string) => (await ask(question)).filters!;
    expect((await offered("Rent for a 2-bed in JLT")).status).toBeUndefined();
    const check = await offered("Is AED 1.2M fair for a 1-bed apartment in JVC?");
    expect(check.show).toBeUndefined();
    expect(check.beds!.options).not.toContain("any");
    expect((await offered("Where can I buy a 1-bed apartment under AED 1M?")).period).toBeUndefined();
    expect((await ask("Should I buy in JVC?")).filters).toBeUndefined();
  });

  it("ignore a change that doesn't fit", async () => {
    const question = "Is AED 1.2M fair for a 1-bed apartment in JVC?";
    expect(figures(await ask(question, "en", { beds: "any", show: "rent", period: "2025" }))).toEqual(figures(await ask(question)));
  });

  it("drop the words a filter replaces", async () => {
    const { plan, warnings } = await ask("JVC 1-bed monthly rent", "en", { show: "price" });
    expect(plan.rentals).toBeUndefined();
    expect(warnings.join(" ")).not.toMatch(/rent/i);
  });

  it("let the newest choice win between studios and villas", () => {
    const shown = { beds: { value: "studio", options: [] }, type: { value: "apartment", options: [] } };
    expect(withFilter({}, shown, "type", "villa")).toEqual({ beds: "any", type: "villa" });
    expect(withFilter({ type: "villa" }, {}, "beds", "studio")).toEqual({ beds: "studio", type: "apartment" });
  });

  it("accept only known values", () => {
    expect(readFilters({ show: "rent", beds: "2", status: "sold", period: "1999", type: ["villa"], extra: "x" })).toEqual({ beds: "2", show: "rent" });
    for (const bad of [null, "beds", 3, [], { beds: "2; DROP TABLE sales" }, { __proto__: { beds: "2" } }]) expect(readFilters(bad)).toEqual({});
  });

  it("work through the API, and with the AI backup", async () => {
    const response = await app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: Q, filters: { beds: "2", nonsense: "1" } }) });
    expect(await response.json()).toMatchObject({ plan: { rooms: "2" }, filtered: true });
    const form = { answerable: true, other_place: "", subject: "price", type: "any", bedrooms: "studio", status: "any", trend: "none", from: "", to: "", budget: 0, asking: 0, asking_monthly: false, size_sqft: 0 };
    useAssistant(vi.fn(async () => ({ response: form })));
    expect(await ask("Has the shine come off JVC studios?", "en", { beds: "1" })).toMatchObject({ planner: { mode: "assisted" }, plan: { rooms: "1" } });
  });
});

describe("an answer", () => {
  it("names the official source, and rents' own", async () => {
    const result = { ...await ask(Q), dataAttribution: "Source: Dubai Land Department" };
    const card = (item: AskResult) => renderToStaticMarkup(<AnswerCard result={item} />);
    expect(card(result)).toContain('href="https://data.dubai/en/l/470061"');
    expect(card({ ...result, plan: { ...result.plan, rentals: "rent" } as AskResult["plan"] })).toContain('href="https://data.dubai/en/l/468586"');
    // The sample data isn't the department's.
    expect(card(await ask(Q))).not.toContain("data.dubai");
  });

  it("folds away how the question was read, unless an AI model helped", async () => {
    const result = await ask(Q);
    expect(renderToStaticMarkup(<Interpretation result={result} />)).toMatch(/^<details(?![^>]* open)/);
    expect(renderToStaticMarkup(<Interpretation result={{ ...result, planner: { ...result.planner, mode: "assisted" } }} />)).toMatch(/^<details[^>]* open/);
  });
});

describe("filters on the page", () => {
  const draw = (result: AskResult, filters: Filters = {}, busy = false) => renderToStaticMarkup(<AnswerFilters result={result} filters={filters} busy={busy} onChange={() => undefined} />);

  it("show how the question was read, and offer a reset once changed", async () => {
    const result = await ask(Q);
    const html = draw(result);
    expect([...html.matchAll(/<option value="([^"]*)" selected=""/g)].map((match) => match[1])).toEqual(["price", "1", "apartment", "any", "latest"]);
    expect(html).not.toContain("Reset");
    expect(draw(await ask(Q, "en", { beds: "2" }), { beds: "2" })).toContain("Reset");
    expect(draw(result, { beds: "3" }, true)).toContain('<option value="3" selected=""');
  });

  it("are as wide on phones as the choice itself", async () => {
    const html = draw(await ask(Q));
    for (const label of ["Sale price", "Apartments", "Off-plan and ready", "Latest figures"]) expect(html).toMatch(new RegExp(`whitespace-nowrap[^>]*>${label}</span>`));
  });

  it("show a period of the question's own", async () => {
    expect(draw(await ask("JVC prices from March 2026 to May 2026"))).toContain("Mar 2026 – May 2026");
  });

  it("have no English in Arabic", async () => {
    setLanguage("ar");
    for (const question of ["شقق غرفة في قرية جميرا الدائرية", "إيجار شقة غرفتين في أبراج بحيرات جميرا"]) {
      const result = await ask(question, "ar", { beds: "2" });
      expect(result.unsupported).toBeNull();
      const words = renderToStaticMarkup(<><AnswerFilters result={result} filters={{ beds: "2" }} busy={false} onChange={() => undefined} /><AnswerCard result={result} /></>).replace(/<[^>]+>/g, " ");
      expect(words).not.toMatch(/[A-Za-z]{2,}/);
    }
    // Labels in attributes too.
    expect(draw(await ask(Q, "ar")).match(/aria-label="[^"]*[A-Za-z][^"]*"/)).toBeNull();
  });

  it("stay in a link", () => {
    const search = answerPath(Q, "2026-10", "ar", { beds: "5+", show: "rent" }).slice("/ar/answer".length);
    expect(readFilterSearch(search)).toEqual({ beds: "5+", show: "rent" });
    expect(readAnswerSearch(search).question).toBe(Q);
    expect(readFilterSearch("?q=x&beds=99&lang=ar")).toEqual({});
  });
});
