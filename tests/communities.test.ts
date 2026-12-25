import { describe, expect, it } from "vitest";
import { canonicalCommunity, communityProjects, communityValues, COMMUNITY_DEFINITIONS } from "../server/communities";
import points from "../server/areaPoints.json";
import { arabicPlace } from "../server/arabic/names";

describe("community aliases", () => {
  it("maps JLT only to the confirmed JLT master community", () => {
    expect(canonicalCommunity("JLT")).toBe("JLT");
    expect(communityValues(["JLT"])).toEqual(["DMCC Master Community"]);
  });

  it("maps Al Furjan to its exact master project", () => {
    expect(canonicalCommunity("Al Furjan")).toBe("Al Furjan");
    expect(communityValues(["Al Furjan"])).toEqual(["Al Furjan"]);
  });

  it("uses the official spelling of each newer community", () => {
    expect(communityValues(["JBR"])).toEqual(["Jumeriah Beach Residence  - JBR"]);
    expect(canonicalCommunity("jumeirah beach residence")).toBe("JBR");
    expect(communityValues(["Arabian Ranches 2"])).toEqual(["Arabian Ranches II"]);
    // Emaar Beachfront is only part of Dubai Harbour, and Mira and Mira Oasis share a master project.
    expect(communityValues(["Emaar Beachfront"])).toEqual([]);
    expect(communityProjects(["Mira"]).filter((project) => communityProjects(["Mira Oasis"]).includes(project))).toEqual([]);
  });

  it("gives every community a map position, an Arabic name and its own nicknames", () => {
    const aliases = COMMUNITY_DEFINITIONS.flatMap((community) => community.aliases);
    expect(new Set(aliases).size).toBe(aliases.length);
    for (const { name } of COMMUNITY_DEFINITIONS) {
      expect(points.points, name).toHaveProperty([`community:${name}`]);
      expect(arabicPlace(name), name).toMatch(/[\u0600-\u06ff]/);
    }
  });

  it.each(["Damac Hills 2", "damac hills 2", "dh2", "akoya"])("maps %s only to DAMAC HILLS 2", (name) => {
    expect(canonicalCommunity(name)).toBe("Damac Hills 2");
    expect(communityValues(["Damac Hills 2"])).toEqual(["DAMAC HILLS 2"]);
  });
});
