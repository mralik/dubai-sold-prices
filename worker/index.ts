// The Cloudflare Worker: serves the API. Static files (the web app) are served
// by Workers Static Assets before this code runs, with headers from dist/_headers.

import "./setup";
import { AsyncLocalStorage } from "node:async_hooks";
import app from "../server/app";
import { useAssistant } from "../server/assist";
import { readFilters } from "../server/filters";
import { useDatabase } from "../server/database";
import { countRows, d1Backend, type D1Database } from "./d1";
import { hasHumanPass, verifyHuman } from "./human";
import { answerPage } from "./answerPage";
import { missingPage, type Assets } from "./pages";
import { addOne, countedAs } from "./searchCounts";
import { withinLimit, type RateLimiter } from "./rateLimit";
import { warmUp } from "./warmUp";
import build from "./generated/build.json";
import meta from "./generated/meta.json";
import snapshot from "./generated/snapshot.json";
import arabicSnapshot from "./generated/snapshot.ar.json";

interface Env {
  DB: D1Database;
  /** The website's files. */
  ASSETS: Assets;
  /** Workers AI, the backup reader. Without it the built-in reader works alone. */
  AI?: { run(model: string, input: object): Promise<unknown> };
  /** Questions per visitor per minute, shared by the Worker's copies. Optional. */
  ASK_LIMIT?: RateLimiter;
  /** Cloudflare Turnstile keys. With no site key there's no human check (local runs). */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

const humanCheckOn = (env: Env) => Boolean(env.TURNSTILE_SITE_KEY?.trim());
/**
 * A site key without a usable secret is a setup mistake. Fail closed: refuse
 * questions rather than let bots through without a check.
 */
const humanCheckBroken = (env: Env) => humanCheckOn(env) && !env.TURNSTILE_SECRET_KEY?.trim();
const UNAVAILABLE = { error: "Questions are paused for a moment while the site is being set up. Please try again soon." };

interface Context {
  waitUntil(promise: Promise<unknown>): void;
}

declare const caches: { default: { match(key: Request): Promise<Response | undefined>; put(key: Request, response: Response): Promise<void> } };

const DAY = 86_400;

await warmUp();

// Hono's own ExecutionContext type is wider than the parts used here.
type HonoContext = Parameters<typeof app.fetch>[2];

const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

function withHeaders(response: Response, extra: Record<string, string> = {}): Response {
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries({ ...SECURITY_HEADERS, ...extra })) out.headers.set(name, value);
  return out;
}

function json(body: unknown, maxAge: number): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${maxAge}` },
  });
}

/** The request being answered. Several can be in progress at once, and each has its own context. */
const contexts = new AsyncLocalStorage<Context>();

/**
 * The AI backup's reply to the same question, kept for a day. Changing a filter asks the
 * question again, so this keeps the reading the same and saves the free allowance.
 */
async function cachedRun(ai: NonNullable<Env["AI"]>, model: string, input: object): Promise<unknown> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([model, input])));
  const key = new Request(`https://cache.dubai-sold-prices/ai?h=${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`);
  const hit = await caches.default.match(key);
  if (hit) return hit.json();
  const reply = await ai.run(model, input);
  contexts.getStore()?.waitUntil(caches.default.put(key, json(reply, DAY)));
  return reply;
}

/**
 * Answers are cached for a day, keyed by the exact question, the filters, the language and the build,
 * so a repeated question costs no database reads.
 */
async function cachedAsk(request: Request, env: Env, ctx: Context): Promise<Response> {
  const body = await request.text();
  let question = "";
  let language = "en";
  let filters = "";
  try {
    const sent = JSON.parse(body) as { question?: unknown; language?: unknown; filters?: unknown };
    if (sent.language === "ar") language = "ar";
    filters = new URLSearchParams(readFilters(sent.filters)).toString();
    question = String(sent.question ?? "").trim().replace(/\s+/g, " ");
  } catch {
    // Invalid JSON: the app returns the error.
  }
  const count = (response: Response) => {
    for (const kind of countedAs(response, filters !== "")) ctx.waitUntil(addOne(env.DB, kind));
  };
  const forward = () => app.fetch(new Request(request.url, { method: "POST", headers: request.headers, body }), env, ctx as unknown as HonoContext);
  if (question.length < 3 || question.length > 300) return forward();

  const key = new Request(`https://cache.dubai-sold-prices/ask?v=${encodeURIComponent(build.id)}&lang=${language}&f=${encodeURIComponent(filters)}&q=${encodeURIComponent(question)}`);
  const hit = await caches.default.match(key);
  if (hit) {
    count(hit);
    return withHeaders(hit, { "x-answer-cache": "hit" });
  }

  const { result: response, rowsRead } = await contexts.run(ctx, () => countRows(async () => forward()));
  count(response);
  if (response.status === 200 && response.headers.get("cache-control") !== "no-store") {
    const copy = new Response(response.clone().body, response);
    copy.headers.set("cache-control", `public, max-age=${DAY}`);
    ctx.waitUntil(caches.default.put(key, copy));
  }
  // Never the question itself: people type addresses and prices they're considering.
  console.log(JSON.stringify({ language, filtered: filters !== "", rowsRead }));
  return withHeaders(response, { "x-answer-cache": "miss" });
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    useDatabase(d1Backend(env.DB));
    useAssistant(env.AI ? (model, input) => cachedRun(env.AI!, model, input) : null);
    const { pathname, searchParams } = new URL(request.url);
    // Monitors and link checkers ask with HEAD, which gets the same headers without the content.
    const reading = request.method === "GET" || request.method === "HEAD";
    const ready = (body: unknown) => {
      const response = json(body, 300);
      return withHeaders(request.method === "HEAD" ? new Response(null, response) : response);
    };
    if (reading && pathname === "/api/meta") return ready({ ...meta, turnstileSiteKey: humanCheckOn(env) ? env.TURNSTILE_SITE_KEY : null });
    // Short browser cache, so a redeploy shows up within minutes.
    if (reading && pathname === "/api/snapshot") return ready(searchParams.get("lang") === "ar" ? arabicSnapshot : snapshot);
    if (pathname === "/api/human" || pathname === "/api/ask") {
      if (humanCheckBroken(env)) {
        console.error("TURNSTILE_SECRET_KEY is missing or empty, so questions are refused until it is set.");
        return withHeaders(Response.json(UNAVAILABLE, { status: 503 }), { "cache-control": "no-store", "retry-after": "300" });
      }
    }
    if (request.method === "POST" && pathname === "/api/human") {
      if (!humanCheckOn(env)) return withHeaders(new Response(null, { status: 204 }));
      const cookie = await verifyHuman(request, env.TURNSTILE_SECRET_KEY!);
      if (!cookie) return withHeaders(Response.json({ error: "The human check didn't pass. Please try again." }, { status: 403 }));
      return withHeaders(new Response(null, { status: 204 }), { "set-cookie": cookie, "cache-control": "no-store" });
    }
    if (request.method === "POST" && pathname === "/api/ask") {
      // Every question, cached or not, needs a passed human check, so bots can't use the API.
      if (humanCheckOn(env) && !(await hasHumanPass(request, env.TURNSTILE_SECRET_KEY!))) {
        return withHeaders(Response.json({ error: "Please confirm you're human first.", needsHumanCheck: true }, { status: 401 }), { "cache-control": "no-store" });
      }
      if (!(await withinLimit(request, env.ASK_LIMIT))) {
        return withHeaders(Response.json({ error: "Too many questions. Please wait a minute and try again." }, { status: 429 }), { "cache-control": "no-store", "retry-after": "60" });
      }
      return cachedAsk(request, env, ctx);
    }
    // Sent by the page when a client report is opened. Nothing comes with it.
    if (request.method === "POST" && pathname === "/api/report-opened") {
      if (request.headers.get("sec-fetch-site") === "same-origin" && (await withinLimit(request, env.ASK_LIMIT))) ctx.waitUntil(addOne(env.DB, "report"));
      return withHeaders(new Response(null, { status: 204 }), { "cache-control": "no-store" });
    }
    return await answerPage(request, env.ASSETS, meta.areaPages, build.id) ?? await missingPage(request, env.ASSETS) ?? withHeaders(await app.fetch(request, env, ctx as unknown as HonoContext));
  },
};
