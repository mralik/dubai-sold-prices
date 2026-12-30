import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { AreaListView, type PlaceRow } from "../web/src/components/AreaListView";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const rows = (count: number) => Array.from({ length: count }, (_, i) => ({ slug: `place-${i + 1}`, name: `Place ${i + 1}`, fullName: null, subtitle: null, sales: 500 - i, ready: 1_000_000, offPlan: 1_160_000, home: "1-bed apartments", yield: 6 })) as unknown as PlaceRow[];
const html = (count: number, kind: "areas" | "buildings" = "areas") => renderToStaticMarkup(<AreaListView kind={kind} rows={rows(count)} meta={null} />);
const items = (page: string) => page.match(/<li[^>]*><a href="[^"]*place-\d+"/g) ?? [];

describe("the lists of areas and buildings", () => {
  it("show 25 rows first, and keep the links to all 100 areas in the page", () => {
    const page = html(100);
    expect(items(page)).toHaveLength(100);
    expect(items(page).filter((item) => !item.includes("hidden"))).toHaveLength(25);
    expect(page).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Show all 100</);
  });

  it("don't put hundreds of hidden buildings in the page", () => {
    const page = html(400, "buildings");
    expect(items(page)).toHaveLength(100);
    expect(page).toContain("Show all 400");
  });

  it("have no button when everything already shows", () => {
    const page = html(25);
    expect(items(page).some((item) => item.includes("hidden"))).toBe(false);
    expect(page).not.toContain("Show all");
  });

  it("have the button in Arabic too", () => {
    setLanguage("ar");
    expect(html(100)).toContain("عرض الكل (100)");
  });
});
