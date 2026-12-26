// Draws a page to HTML for the ready-made files.

import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";

/** What React writes in place of a part whose code wasn't loaded yet. */
const UNFINISHED = /<!--\$!-->|server rendering aborted/;

/**
 * The charts load their code separately, and React can't wait for it here: the first page to
 * need one gets an error message instead. By the next try the code is there.
 */
export async function renderPage(page: ReactElement): Promise<string> {
  for (let tries = 0; tries < 100; tries++) {
    const html = renderToString(page);
    if (!UNFINISHED.test(html)) return html;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Part of the page never finished loading.");
}

/** The same for any built file. Scripts may mention "file://" or "/home/" in their own code, so only real folders count there. */
export function checkFile(text: string, path: string): void {
  if (path.endsWith(".html")) return checkPage(text, path);
  const folder = /\/(?:Users|home)\/[\w.-]+\/[^\s"'`<&]*/.exec(text)?.[0] ?? (text.includes(process.cwd()) ? process.cwd() : null);
  if (folder) throw new Error(`${path} shows a folder on this computer: ${folder}`);
}

/** Stops the build if a page would publish an error message or a folder on this computer. */
export function checkPage(html: string, path: string): void {
  if (UNFINISHED.test(html)) throw new Error(`${path} has a part that didn't finish drawing.`);
  const folder = /(?:\/Users\/|\/home\/|file:\/\/|[A-Z]:\\)[^\s"<&]*/.exec(html)?.[0] ?? (html.includes(process.cwd()) ? process.cwd() : null);
  if (folder) throw new Error(`${path} shows a folder on this computer: ${folder}`);
}
