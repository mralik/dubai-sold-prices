// Writes the browser and phone icons from the logo (web/src/logo.ts) to web/public. Needs Google Chrome, or CHROME_PATH.
//
//   npm run logo:icons

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { LOGO, LOGO_COLORS, SMALL_LOGO } from "../web/src/logo";

/** The logo on its tile. `pad` is the room around it, in the logo's units. Phones round the corners themselves. */
export function iconSvg(logo: typeof LOGO, pad: number, round: boolean): string {
  const size = 48 + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${size} ${size}"><rect x="${-pad}" y="${-pad}" width="${size}" height="${size}"${round ? ` rx="${size * 0.2}"` : ""} fill="${LOGO_COLORS.tile}"/><path fill="${LOGO_COLORS.arch}" d="${logo.arch}"/><path fill="${LOGO_COLORS.tower}" d="${logo.tower}"/></svg>\n`;
}
export const favicon = () => iconSvg(SMALL_LOGO, 5, true);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = (name: string) => fileURLToPath(new URL(`../web/public/${name}`, import.meta.url));
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const folder = mkdtempSync(join(tmpdir(), "logo-"));
  const draw = (name: string, svg: string, size: number) => {
    const page = join(folder, "icon.html");
    writeFileSync(page, `<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    execFileSync(chrome, ["--headless=new", "--hide-scrollbars", "--default-background-color=00000000", `--window-size=${size},${size}`, `--screenshot=${file(name)}`, `file://${page}`], { stdio: "ignore" });
  };
  writeFileSync(file("favicon.svg"), favicon());
  draw("favicon-48.png", favicon(), 48);
  draw("apple-touch-icon.png", iconSvg(LOGO, 11, false), 180);
  rmSync(folder, { recursive: true });
}
