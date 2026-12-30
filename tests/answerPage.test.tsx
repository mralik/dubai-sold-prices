import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { answerPreview } from "../server/answerPreview";
import { AreaListView, type PlaceRow } from "../web/src/components/AreaListView";
import { setLanguage } from "../web/src/language";
import { answerPath } from "../web/src/shareLink";
import { answerPage } from "../worker/answerPage";

const Q = "Is AED 1.2M fair for a 1-bed apartment in JVC?";
const AREAS = [{ slug: "jvc", places: ["area:Al Barsha South Fourth", "area:Jumeirah Village Circle", "area:JVC"] }];
const template = readFileSync("web/index.html", "utf8");
const opened: string[] = [];
const assets = { fetch: async (request: Request) => { opened.push(new URL(request.url).pathname); return new Response(template, { headers: { "content-type": "text/html", etag: "x", "x-frame-options": "DENY" } }); } };
const open = (path: string, init?: RequestInit) => answerPage(new Request(`https://soldindubai.com${path}`, init), assets, AREAS, "v1");
const og = (html: string, name: string) => new RegExp(`<meta property="og:${name}" content="([^"]*)"`).exec(html)?.[1];
afterEach(() => setLanguage("en"));

describe("a shared answer's link preview", () => {
  it("says what was asked, in the page's language", async () => {
    const html = await (await open(answerPath(Q, "2026-11")))!.text();
    expect(og(html, "title")).toContain("Asking price AED 1,200,000: ");
    expect(og(html, "title")).toContain("1-bedroom");
    expect(og(html, "url")).toMatch(/^https:\/\/soldindubai\.com\/answer\?q=.*&amp;data=2026-11$/);
    expect(html).toContain('<link rel="canonical" href="https://soldindubai.com/" />');
    const arabic = await (await open(answerPath(Q, "2026-11", "ar")))!.text();
    expect(opened.at(-1)).toBe("/ar");
    expect(og(arabic, "title")).toMatch(/[\u0621-\u064A]/);
    expect(og(arabic, "title")).not.toMatch(/[A-Za-z]{3,}/);
  });

  it("follows the filters in the link", async () => {
    expect((await answerPreview(Q, "en", { beds: "2" }, AREAS))!.title).toContain("2-bedroom");
  });

  it("never repeats what a visitor typed", async () => {
    for (const question of ["Is AED 1M fair for a 1-bed in JVC visit evil.com now", 'JVC "><script>alert(1)</script>', "who won the world cup"]) {
      const html = await (await open(`/answer?q=${encodeURIComponent(question)}`))!.text();
      expect(og(html, "title")).toBe(og(template, "title"));
      expect(html).toBe(template);
    }
    const kept = await (await open(`/answer?q=${encodeURIComponent(Q)}&extra="><script>x</script>`))!.text();
    expect(kept).not.toContain("<script>x");
  });

  it("keeps the page's safety headers, and leaves other addresses alone", async () => {
    const page = (await open(answerPath(Q, "2026-11")))!;
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    expect(page.headers.get("etag")).toBeNull();
    expect(await (await open(answerPath(Q, "2026-11"), { method: "HEAD" }))!.text()).toBe("");
    expect((await open("/ar/answer"))!.headers.get("location")).toBe("/ar");
    for (const path of ["/", "/answers/en-0.json", "/answer/x", "/areas/jvc"]) expect(await open(path)).toBeNull();
    expect(await open("/answer?q=abc", { method: "POST" })).toBeNull();
  });
});

describe("the list of buildings", () => {
  const row = (slug: string, value: number | null) => ({ slug, name: slug, fullName: null, subtitle: "JVC", sales: 50, home: "studio apartments", ready: 700_000, offPlan: 810_000, yield: value }) as unknown as PlaceRow;
  it("shows a yield where there is one, and no dash where there isn't", () => {
    for (const language of ["en", "ar"] as const) {
      setLanguage(language);
      const html = renderToStaticMarkup(<AreaListView kind="buildings" rows={[row("one", null), row("two", 6.54)]} meta={null} />);
      expect(html).not.toContain(">–<");
      expect(html.match(/data-yield/g)).toHaveLength(1);
      expect(html).toContain("6.5%");
    }
    expect(renderToStaticMarkup(<AreaListView rows={[row("one", 7)]} meta={null} />)).toContain("7.0%");
  });
});
