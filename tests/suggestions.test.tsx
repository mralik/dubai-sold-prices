import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { demoPlan } from "../server/demoPlanner";
import { packSuggestions, searchable, suggest, unpackSuggestions, withPlace, type Searchable, type Suggestion } from "../server/suggestionRows";
import { findSuggestions } from "../server/suggestions";
import { SearchBox } from "../web/src/components/SearchBox";

const place = (name: string, more: Partial<Suggestion> = {}): Suggestion => ({ name, arabicName: name, ask: name, arabicAsk: name, kind: "building", sales: 1, ...more });
const PLACES = searchable([
  place("JVC", { kind: "area", arabicName: "قرية جميرا الدائرية", arabicAsk: "قرية جميرا الدائرية", others: ["Jumeirah Village Circle"], sales: 900 }),
  place("Dubai Marina", { kind: "area", arabicName: "دبي مارينا", arabicAsk: "دبي مارينا", sales: 800 }),
  place("Marina Star", { sales: 50, within: ["Dubai Marina", "دبي مارينا"] }),
  place("Marina Shores", { sales: 90 }),
  place("Shoreline Apartments", { sales: 30, arabicName: "شقق شورلاين", arabicAsk: "شقق شورلاين" }),
  place("Al Hallawi", { sales: 9, part: ["Shoreline Apartments", "شقق شورلاين"], known: ["Shoreline 14", "شورلاين 14"], within: ["Palm Jumeirah", "نخلة جميرا"] }),
  place("Villa Nova"), place("Apex Tower"), place("Bedaya"), place("15 Northside"),
]);
const names = (text: string) => suggest(PLACES, text)?.items.map((item) => item.name) ?? [];

describe("places offered while typing", () => {
  it("finds a place by the start of its name, inside a question too", () => {
    expect(names("jv")).toEqual(["JVC"]);
    expect(names("jumeirah vill")).toEqual(["JVC"]);
    expect(names("Is AED 1.2M fair for a 1-bed in jv")).toEqual(["JVC"]);
    expect(names("compare JVC and mar")).toEqual(["Dubai Marina", "Marina Shores", "Marina Star"].sort((a, b) => names("mar").indexOf(a) - names("mar").indexOf(b)));
    expect(names("15 nor")).toEqual(["15 Northside"]);
  });

  it("lists a project first, then its towers, by any of their names", () => {
    expect(names("2-bed in shore")).toEqual(["Shoreline Apartments", "Al Hallawi", "Marina Shores"]);
    expect(names("hallawi")).toEqual(["Al Hallawi"]);
    expect(names("shoreline 14")).toEqual(["Al Hallawi"]);
    expect(names("شقق في شور")).toEqual(["Shoreline Apartments", "Al Hallawi"]);
  });

  it.each(["", "j", "1-bed", "2-bed ap", "2 bed", "villa", "what did homes", "homes under 15", "zzz", "Al Hallawi"])("offers nothing for \"%s\"", (text) => expect(names(text)).toEqual([]));

  it("puts the place in the question, keeping the rest", () => {
    const pick = (text: string) => { const found = suggest(PLACES, text)!; return withPlace(text, found.from, found.items[0]!); };
    expect(pick("2-bed in shore")).toEqual({ text: "2-bed in Shoreline Apartments", complete: true });
    expect(pick("شقق في شور")).toEqual({ text: "شقق في شقق شورلاين", complete: true });
    expect(pick("compare jv")).toEqual({ text: "compare JVC and ", complete: false });
    expect(pick("compare Dubai Marina and jv").complete).toBe(true);
  });
});

describe("the suggestions file", () => {
  let items: Suggestion[];
  beforeAll(async () => { items = await findSuggestions(); });

  it("has areas and buildings, and every one is read as a single place", () => {
    expect(items.some((item) => item.kind === "area")).toBe(true);
    expect(items.some((item) => item.kind === "building")).toBe(true);
    for (const { ask } of items) {
      const plan = demoPlan(`2-bed in ${ask}`);
      expect(plan.status, ask).toBe("ok");
      expect(plan.areas.length + plan.communities.length + (plan.buildings?.length ?? 0), ask).toBe(1);
    }
  });

  it("comes back the same after packing", () => {
    const order = (list: Suggestion[]) => list.map((item) => JSON.stringify(Object.entries(item).sort())).sort();
    expect(order(unpackSuggestions(JSON.parse(JSON.stringify(packSuggestions(items)))))).toEqual(order(items));
  });
});

describe("the list under the search box", () => {
  const box = (value: string, places: Searchable[] | null = PLACES) => renderToStaticMarkup(<SearchBox value={value} onChange={() => {}} onSubmit={() => {}} loading={false} initialPlaces={places} startOpen />);

  it("shows the name, the project and the area", () => {
    const html = box("hallawi");
    expect(html).toContain('role="listbox"');
    expect(html).toContain('aria-expanded="true"');
    for (const text of ["Al Hallawi", "Shoreline 14", "Shoreline Apartments", "Palm Jumeirah", "Building"]) expect(html).toContain(text);
  });

  it("is absent without a match or without the file", () => {
    expect(box("zzz")).not.toContain("listbox\"");
    expect(box("hallawi", null)).toContain('aria-expanded="false"');
  });
});
