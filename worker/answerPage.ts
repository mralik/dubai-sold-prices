// The page at /answer and /ar/answer: the home page, which then loads the answer, with a
// link preview about the question. The home page itself stays a plain file, so it's served
// even when the Worker isn't.

import { answerPreview } from "../server/answerPreview";
import { FILTER_KEYS, readFilters } from "../server/filters";
import type { Assets } from "./pages";

const SITE = "https://soldindubai.com";
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Null when the address isn't an answer's. `version` changes with the figures, because apps keep the pictures they have seen. */
export async function answerPage(request: Request, assets: Assets, areas: { slug: string; places: string[] }[], version: string): Promise<Response | null> {
  const url = new URL(request.url);
  const route = /^(\/ar)?\/answer\/?$/.exec(url.pathname);
  if (!route || (request.method !== "GET" && request.method !== "HEAD")) return null;
  const language = route[1] ? "ar" : "en";
  const home = language === "ar" ? "/ar" : "/";
  const question = url.searchParams.get("q")?.trim() ?? "";
  if (question.length < 3) return new Response(null, { status: 302, headers: { location: home } });
  const page = await assets.fetch(new Request(new URL(home, url)));
  if (!page.ok) return page;

  const headers = new Headers(page.headers);
  headers.delete("etag");
  headers.delete("content-length");
  if (request.method === "HEAD") return new Response(null, { headers });
  let html = await page.text();
  // A problem with the preview never stops the page.
  const preview = await answerPreview(question, language, readFilters(Object.fromEntries(url.searchParams)), areas).catch((error: unknown) => {
    console.error("answer preview failed:", error instanceof Error ? error.name : "unknown");
    return null;
  });
  if (preview) {
    const link = new URLSearchParams({ q: question });
    for (const key of ["data", "lang", ...FILTER_KEYS]) if (url.searchParams.has(key)) link.set(key, url.searchParams.get(key)!);
    const meta = (name: string, value: string) => { html = html.replace(new RegExp(`<meta property="${name}" content="[^"]*"`), () => `<meta property="${name}" content="${escapeHtml(value)}"`); };
    // Apps look up this address again, so it has to be the answer's own.
    meta("og:url", `${SITE}${route[1] ?? ""}/answer?${link}`);
    meta("og:title", preview.title);
    meta("og:description", preview.description);
    if (preview.page) {
      meta("og:image", `${SITE}/cards/${language}${preview.page}.jpg?v=${encodeURIComponent(version)}`);
      meta("og:image:alt", preview.title);
    }
  }
  return new Response(html, { headers });
}
