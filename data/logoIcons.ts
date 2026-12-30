// Writes the browser and phone icons from the logo (web/src/logo.ts) and the home page's preview pictures to web/public,
// and the logo for GitHub and social profiles to docs. Needs Google Chrome, or CHROME_PATH.
//
//   npm run logo:icons

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ARABIC } from "../web/src/arabic";
import { CARD_HEIGHT, CARD_WIDTH } from "../web/src/components/PlaceCard";
import { FONTS } from "./drawCards";
import { SITE } from "./pageFile";
import { LOGO, LOGO_COLORS, SMALL_LOGO } from "../web/src/logo";

/** The logo on its tile. `pad` is the room around it, in the logo's units. Phones round the corners themselves. */
export function iconSvg(logo: typeof LOGO, pad: number, round: boolean): string {
  const size = 48 + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${size} ${size}"><rect x="${-pad}" y="${-pad}" width="${size}" height="${size}"${round ? ` rx="${size * 0.2}"` : ""} fill="${LOGO_COLORS.tile}"/><path fill="${LOGO_COLORS.arch}" d="${logo.arch}"/><path fill="${LOGO_COLORS.tower}" d="${logo.tower}"/></svg>\n`;
}
/** The picture shown when someone shares a link to the home page. */
function homeCard(arabic: boolean): string {
  const text = (english: string) => (arabic ? ARABIC[english]! : english);
  const face = arabic ? '"IBM Plex Sans Arabic"' : '"Plus Jakarta Sans"';
  return `<div dir="${arabic ? "rtl" : "ltr"}" lang="${arabic ? "ar" : "en"}" class="card"><style>${FONTS}
.card { box-sizing: border-box; width: ${CARD_WIDTH}px; height: ${CARD_HEIGHT}px; padding: 64px 76px 56px; display: flex; flex-direction: column; color: #f7f3ec; font: 500 27px ${arabic ? face : '"Inter"'}; background: radial-gradient(900px 620px at ${arabic ? 8 : 92}% 0%, #12382f 0%, transparent 70%), #070b16; }
.card .brand { display: flex; align-items: center; gap: 18px; font: 700 32px ${face}; }
.card svg { width: 56px !important; height: 59px !important; }
.card h1 { margin: ${arabic ? "34px 0 0" : "56px 0 0"}; font: ${arabic ? 700 : 800} 92px/${arabic ? 1.28 : 1.05} ${face}; letter-spacing: ${arabic ? 0 : "-0.035em"}; }
.card h1 span { display: block; color: #d0ae68; }
.card .ask { align-self: flex-start; margin-top: 30px; padding: 18px 32px; border: 2px solid #3fd3bd; border-radius: 22px; font-size: 30px; }
.card .foot { margin-top: auto; display: flex; justify-content: space-between; color: #aab3c8; }
.card b { font: 600 28px "Inter"; color: #3fd3bd; }</style>
<div class="brand"><svg viewBox="4 2 40 42"><path fill="${LOGO_COLORS.arch}" d="${LOGO.arch}"/><path fill="${LOGO_COLORS.tower}" d="${LOGO.tower}"/></svg>${text("Sold in Dubai")}</div>
<h1>${text("What did Dubai homes")} <span>${text("actually sell for?")}</span></h1>
<div class="ask">${arabic ? "بكم بيعت شقق بغرفة نوم واحدة في قرية جميرا الدائرية؟" : "What did 1-bed apartments in JVC sell for?"}</div>
<div class="foot">${arabic ? "من سجلات دائرة الأراضي والأملاك في دبي" : "From Dubai Land Department sales records"}<b dir="ltr">${new URL(SITE).host}</b></div></div>`;
}
export const favicon = () => iconSvg(SMALL_LOGO, 5, true);

/** The 48px picture as an .ico file. Crawlers and older browsers ask for /favicon.ico without reading the page. */
export function icoFile(png: Buffer): Buffer {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // an icon
  head.writeUInt16LE(1, 4); // with one picture
  head.set([48, 48], 6);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12); // bits for each dot
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(head.length, 18); // where the picture starts
  return Buffer.concat([head, png]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = (name: string) => fileURLToPath(new URL(`../${name}`, import.meta.url));
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const folder = mkdtempSync(join(tmpdir(), "logo-"));
  const draw = (name: string, svg: string, size: number, height = size) => {
    const page = join(folder, "icon.html");
    writeFileSync(page, `<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style><meta charset="utf-8">${svg}`);
    execFileSync(chrome, ["--headless=new", "--hide-scrollbars", "--default-background-color=00000000", "--virtual-time-budget=3000", `--window-size=${size},${height}`, `--screenshot=${file(name)}`, `file://${page}`], { stdio: "ignore" });
  };
  writeFileSync(file("web/public/favicon.svg"), favicon());
  draw("web/public/favicon-48.png", favicon(), 48);
  writeFileSync(file("web/public/favicon.ico"), icoFile(readFileSync(file("web/public/favicon-48.png"))));
  draw("web/public/apple-touch-icon.png", iconSvg(LOGO, 11, false), 180);
  writeFileSync(file("docs/logo.svg"), iconSvg(LOGO, 9, true));
  // Room for the round crop most sites use.
  draw("docs/logo-profile.png", iconSvg(LOGO, 16, false), 1024);
  draw("web/public/og.png", homeCard(false), CARD_WIDTH, CARD_HEIGHT);
  draw("web/public/og-ar.png", homeCard(true), CARD_WIDTH, CARD_HEIGHT);
  rmSync(folder, { recursive: true });
}
