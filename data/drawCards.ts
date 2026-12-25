// Draws the preview pictures of the area and building pages with the Chrome on this computer.
// Finished pictures are kept in data/cards/ under a name made from their content, so a build
// draws only the ones that changed.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CARD_CSS, CARD_HEIGHT, CARD_WIDTH } from "../web/src/components/PlaceCard";

const KEPT = fileURLToPath(new URL("./cards/", import.meta.url));
const TABS = 8;
const QUALITY = 86;
/** The site's own fonts, from the same place (web/index.html). */
const FONTS = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=block";
const NEEDED = ['500 20px "Inter"', '600 20px "Inter"', '800 20px "Plus Jakarta Sans"', '500 20px "IBM Plex Sans Arabic"', '700 20px "IBM Plex Sans Arabic"'];

/** Puts a card on the page, and makes a long name smaller until it fits its space. */
const FIT = `function show(html) {
  document.body.innerHTML = html;
  const title = document.querySelector(".title"), name = document.querySelector(".name");
  // Line boxes, not scrollHeight: Arabic letters are taller than their line, and that isn't an overflow.
  const tall = () => [...title.children].reduce((sum, el) => sum + el.offsetHeight + parseFloat(getComputedStyle(el).marginTop), 0) > title.clientHeight;
  let size = 92;
  while (size > 36 && (tall() || name.scrollWidth > name.clientWidth)) name.style.fontSize = (size -= 4) + "px";
  for (const value of document.querySelectorAll(".value")) { let at = 50; while (at > 28 && value.scrollWidth > value.clientWidth) value.style.fontSize = (at -= 2) + "px"; }
  const bottom = (selector) => document.querySelector(selector).getBoundingClientRect().bottom;
  const wide = [name, ...document.querySelectorAll(".value, .label, .home, .foot")].some((el) => el.scrollWidth > el.clientWidth + 1);
  return tall() || wide || document.querySelector(".foot").getBoundingClientRect().top < bottom(".figures") + 8 || bottom(".foot") > ${CARD_HEIGHT - 30};
}`;

/** The picture's name: it changes when the figures or the design do. */
export const cardKey = (html: string): string => createHash("sha256").update(JSON.stringify([html, CARD_CSS, FIT, FONTS, QUALITY])).digest("hex").slice(0, 16);

export interface CardJob { html: string; /** Where to put the finished picture. */ file: string }

function findChrome(): string {
  const places = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"];
  const found = places.find((path) => path && existsSync(path));
  if (!found) throw new Error("The preview pictures are drawn with Google Chrome, which wasn't found. Install it, or set CHROME_PATH to its program file.");
  return found;
}

/** Talks to one tab. */
async function openTab(port: string) {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json() as { webSocketDebuggerUrl: string };
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error("Chrome didn't answer.")); });
  let last = 0;
  const waiting = new Map<number, { resolve: (value: Record<string, unknown>) => void; reject: (reason: Error) => void; timer: NodeJS.Timeout }>();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as { id?: number; error?: { message: string }; result?: Record<string, unknown> };
    const call = message.id === undefined ? undefined : waiting.get(message.id);
    if (!call) return;
    waiting.delete(message.id!);
    clearTimeout(call.timer);
    if (message.error) call.reject(new Error(message.error.message));
    else call.resolve(message.result ?? {});
  };
  const send = (method: string, params: object = {}) => new Promise<Record<string, unknown>>((resolve, reject) => {
    const id = ++last;
    waiting.set(id, { resolve, reject, timer: setTimeout(() => reject(new Error(`Chrome took too long: ${method}`)), 30_000) });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expression: string): Promise<unknown> => {
    const reply = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }) as { result: { value?: unknown }; exceptionDetails?: { text: string } };
    if (reply.exceptionDetails) throw new Error(`Drawing a picture failed: ${reply.exceptionDetails.text}`);
    return reply.result.value;
  };
  await send("Emulation.setDeviceMetricsOverride", { width: CARD_WIDTH, height: CARD_HEIGHT, deviceScaleFactor: 1, mobile: false });
  const loaded = await run(`(async () => {
    const style = document.createElement("style"); style.textContent = ${JSON.stringify(CARD_CSS)};
    const fonts = Object.assign(document.createElement("link"), { rel: "stylesheet", href: ${JSON.stringify(FONTS)} });
    const ready = new Promise((resolve) => { fonts.onload = () => resolve(true); fonts.onerror = () => resolve(false); });
    document.head.append(style, fonts);
    const script = document.createElement("script"); script.textContent = ${JSON.stringify(FIT)}; document.head.append(script);
    if (!await ready) return false;
    const sets = await Promise.all(${JSON.stringify(NEEDED)}.map((font) => document.fonts.load(font, "Aa1 دبي")));
    return sets.every((set) => set.length > 0);
  })()`);
  // Without them Chrome would quietly draw every picture in another typeface.
  if (loaded !== true) throw new Error("The site's fonts didn't load, so no preview pictures were drawn. Check the internet connection and build again.");
  return async (html: string): Promise<{ picture: Buffer; overflows: boolean }> => {
    const overflows = await run(`(async () => { show(${JSON.stringify(html)}); await document.fonts.ready; return show(${JSON.stringify(html)}); })()`) === true;
    const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: QUALITY }) as { data: string };
    return { picture: Buffer.from(data, "base64"), overflows };
  };
}

async function startChrome(folder: string): Promise<{ chrome: ChildProcess; port: string }> {
  const chrome = spawn(findChrome(), ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${folder}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
  const file = join(folder, "DevToolsActivePort");
  for (let i = 0; i < 100; i++) {
    const port = existsSync(file) ? readFileSync(file, "utf8").split("\n")[0] : "";
    if (port) return { chrome, port };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  chrome.kill();
  throw new Error("Chrome didn't start.");
}

async function draw(cards: Map<string, CardJob>): Promise<string[]> {
  const folder = mkdtempSync(join(tmpdir(), "cards-"));
  const { chrome, port } = await startChrome(folder);
  const queue = [...cards];
  const tooLong: string[] = [];
  try {
    await Promise.all(Array.from({ length: Math.min(TABS, queue.length) }, async () => {
      const picture = await openTab(port);
      for (let next = queue.pop(); next; next = queue.pop()) {
        const [key, job] = next;
        const drawn = await picture(job.html);
        if (drawn.overflows) tooLong.push(job.file);
        // Renamed when complete, so a stopped build never leaves half a picture.
        writeFileSync(join(KEPT, `${key}.part`), drawn.picture);
        renameSync(join(KEPT, `${key}.part`), join(KEPT, `${key}.jpg`));
      }
    }));
  } finally {
    const closed = new Promise((resolve) => chrome.once("exit", resolve));
    chrome.kill();
    await closed;
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return tooLong;
}

/** Puts every picture in place, drawing the ones not kept from an earlier build. */
export async function drawCards(jobs: CardJob[]): Promise<{ drawn: number; bytes: number; tooLong: string[] }> {
  mkdirSync(KEPT, { recursive: true });
  const keys = new Map(jobs.map((job) => [cardKey(job.html), job]));
  const missing = new Map([...keys].filter(([key]) => !existsSync(join(KEPT, `${key}.jpg`))));
  const tooLong = missing.size ? await draw(missing) : [];
  let bytes = 0;
  for (const job of jobs) {
    const kept = join(KEPT, `${cardKey(job.html)}.jpg`);
    mkdirSync(dirname(job.file), { recursive: true });
    copyFileSync(kept, job.file);
    bytes += readFileSync(kept).length;
  }
  // Pictures of older figures.
  for (const file of readdirSync(KEPT)) if (!keys.has(file.replace(/\.\w+$/, ""))) rmSync(join(KEPT, file));
  return { drawn: missing.size, bytes, tooLong };
}
