// The background of the small map on the area pages, one picture for each theme. Its colours are
// the theme's (web/src/index.css). Run it again after changing them or the map's shapes:
//
//   npm run data:map-pictures
//
// © OpenStreetMap contributors, Open Database License: https://www.openstreetmap.org/copyright

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PICTURE } from "../server/mapFrame";
import shapes from "../server/mapShapes.json";

const css = readFileSync(new URL("../web/src/index.css", import.meta.url), "utf8");

export const pictureFile = (theme: "light" | "dark") => fileURLToPath(new URL(`../web/src/assets/map-${theme}.svg`, import.meta.url));

export function mapPicture(theme: "light" | "dark"): string {
  const colours = theme === "dark" ? css.slice(css.indexOf(':root[data-theme="dark"]')) : css;
  const colour = (name: string) => new RegExp(`--map-${name}: (#[0-9a-f]{6})`).exec(colours)![1];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${PICTURE.x} ${PICTURE.y} ${PICTURE.width} ${PICTURE.height}"><!-- © OpenStreetMap contributors, Open Database License -->`
    + `<path d="${shapes.land}" fill="${colour("land")}" fill-rule="evenodd" stroke="${colour("coast")}" stroke-width="1.6"/>`
    + `<path d="${shapes.roads}" fill="none" stroke="${colour("road")}" stroke-width="2.6" stroke-linejoin="round"/></svg>\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) for (const theme of ["light", "dark"] as const) writeFileSync(pictureFile(theme), mapPicture(theme));
