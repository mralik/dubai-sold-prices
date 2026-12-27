import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { mapPicture, pictureFile } from "../data/mapPictures";
import { getAreaPages } from "../server/areaPages";
import { areaSpot } from "../server/areaSpot";
import { SPOT_VIEW } from "../server/mapFrame";
import { AreaSpotMap } from "../web/src/components/AreaSpotMap";
import { setLanguage } from "../web/src/language";
import { LINE_COLORS } from "../web/src/lineColors";

afterEach(() => setLanguage("en"));

describe("the small map on an area page", () => {
  it("has the area in the middle, and only places that fit beside it", async () => {
    const pages = await getAreaPages();
    const spots = pages.map((page) => ({ page, spot: areaSpot(page, pages, "en") })).filter(({ spot }) => spot);
    expect(spots.length).toBeGreaterThan(5);
    for (const { page, spot } of spots) {
      expect(spot!.near.length).toBeLessThanOrEqual(3);
      for (const place of spot!.near) {
        expect(place.name).not.toBe(page.name);
        expect(Math.abs(place.x - spot!.x)).toBeLessThan(SPOT_VIEW.width / 2);
        expect(Math.abs(place.y - spot!.y)).toBeLessThan(SPOT_VIEW.height / 2);
      }
    }
  });

  it("opens the full map in the page's language, and credits OpenStreetMap", () => {
    setLanguage("ar");
    const html = renderToStaticMarkup(<AreaSpotMap spot={{ x: 400, y: 500, near: [] }} name="دبي مارينا" />);
    expect(html).toContain('href="/ar/areas/map"');
    expect(html).toContain("دبي مارينا على خريطة دبي");
    expect(html).toMatch(/<text[^>]*>[^<]*دبي\sمارينا/);
    expect(html).toContain("openstreetmap.org/copyright");
  });

  it("has a background in the theme's colours. If this fails, run npm run data:map-pictures", () => {
    for (const theme of ["light", "dark"] as const) expect(readFileSync(pictureFile(theme), "utf8") === mapPicture(theme), theme).toBe(true);
    expect(mapPicture("dark")).not.toBe(mapPicture("light"));
  });
});

describe("chart lines in the dark theme", () => {
  it("stand out from the card behind them", () => {
    const light = (hex: string) => [0.2126, 0.7152, 0.0722].reduce((sum, share, i) => {
      const value = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return sum + share * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    }, 0);
    for (const color of LINE_COLORS.dark) expect((light(color) + 0.05) / (light("#0b1120") + 0.05), color).toBeGreaterThan(4.5);
  });
});
