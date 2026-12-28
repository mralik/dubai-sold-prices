import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { buildingData } from "../server/buildingData";
import { getBuildingPages } from "../server/buildingPages";
import { officialProject, type OfficialFigures } from "../server/officialProjects";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { ConstructionCard, FinishedLine } from "../web/src/components/ConstructionCard";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const building: OfficialFigures = { asOf: "2026-12-01", state: "building", progress: 22, planned: "2027-05", past: false };
const finished: OfficialFigures = { asOf: "2026-12-01", state: "finished", finished: "2023-10" };
const card = (more: Partial<Extract<OfficialFigures, { state: "building" }>> = {}) => renderToStaticMarkup(<ConstructionCard project={{ ...building, ...more }} />);

describe("construction progress on a project's page", () => {
  it("shows progress, planned end and the source", () => {
    for (const text of ["22%", "width:22%", "May 2027", "1 Dec 2026", "https://data.dubai/en/l/467654"]) expect(card()).toContain(text);
    expect(card()).not.toContain("has passed");
  });

  it("says when the date has passed, is missing, or building has barely begun", () => {
    expect(card({ planned: "2025-12", past: true })).toContain("This date has passed");
    expect(card({ planned: null })).toContain("No date given");
    expect(card({ progress: 0 })).toContain("Less than 1%");
    expect(card({ progress: null })).not.toMatch(/null|%/);
  });

  it("gives a finished project one line, with its date only when there is one", () => {
    expect(renderToStaticMarkup(<ConstructionCard project={finished} />)).toBe("");
    expect(renderToStaticMarkup(<FinishedLine project={finished} />)).toContain("Finished in October 2023");
    expect(renderToStaticMarkup(<FinishedLine project={{ ...finished, finished: null }} />)).toMatch(/>Finished · /);
    expect(renderToStaticMarkup(<FinishedLine project={building} />)).toBe("");
  });

  it("leaves no English in Arabic", () => {
    setLanguage("ar");
    for (const html of [card(), card({ past: true, progress: 0 }), card({ planned: null }), renderToStaticMarkup(<FinishedLine project={finished} />)]) expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });

  it("finds a building's own project, and nothing for others", () => {
    const all = { asOf: "2026-12-01", projects: { "tower a|Marsa Dubai": { state: "finished" as const, finished: "2023-10" } } };
    expect(officialProject("tower a|Marsa Dubai", all)).toEqual(finished);
    expect(officialProject("tower a|Business Bay", all)).toBeNull();
    expect(officialProject("tower a|Marsa Dubai", null)).toBeNull();
  });

  it("is on the page, with a link from its menu", async () => {
    const [page] = await getBuildingPages();
    const data = await buildingData(page!.slug, "en") as AreaData & { building: typeof page };
    const html = (project: OfficialFigures | null) => renderToStaticMarkup(<AreaContent data={{ ...data, building: { ...data.building!, project } } as AreaData} />);
    expect(html(building)).toContain('href="#construction-heading"');
    expect(html(finished)).toContain("Finished in October 2023");
    expect(html(null)).not.toMatch(/construction-heading|Official project register/);
  });
});
