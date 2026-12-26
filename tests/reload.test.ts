import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!).find((text) => text.includes("vite:preloadError"))!;

/** Loads the page's reload script. `saved` lasts between loads, as sessionStorage does. */
function openPage(saved: Map<string, string> | null, now = 0) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const waits: number[] = [];
  const root = { firstChild: null, style: { cssText: "" }, textContent: "" };
  runInNewContext(script, {
    JSON, Date: { now: () => now }, location: { reload: () => undefined },
    sessionStorage: { getItem: (key: string) => { if (!saved) throw new Error("blocked"); return saved.get(key) ?? null; }, setItem: (key: string, value: string) => saved?.set(key, value) },
    setTimeout: (_reload: () => void, wait: number) => waits.push(wait),
    document: { getElementById: () => root, documentElement: { lang: "en", dataset: {} } },
    addEventListener: (name: string, listener: (event: unknown) => void) => { listeners[name] = listener; },
  });
  return { waits, root, fail: (src: string, tagName = "SCRIPT") => listeners.error!({ target: { tagName, src } }), failLater: () => listeners["vite:preloadError"]!({}) };
}

describe("reloading when a file is missing", () => {
  it("tries 3 times, then says what to do", () => {
    const saved = new Map<string, string>();
    const waits = [0, 1, 2].map(() => { const page = openPage(saved); page.fail("/static/index-a.js"); page.failLater(); return page.waits; });
    expect(waits).toEqual([[1500], [4000], [8000]]);
    const last = openPage(saved);
    last.fail("/static/index-a.js");
    expect(last.waits).toEqual([]);
    expect(last.root.textContent).toContain("Please reload");
  });

  it("starts counting again after a minute", () => {
    const saved = new Map([["reloads", JSON.stringify({ tries: 3, at: 0 })]]);
    const page = openPage(saved, 61_000);
    page.failLater();
    expect(page.waits).toEqual([1500]);
  });

  it("ignores other files, and never reloads when it can't count", () => {
    const page = openPage(new Map());
    page.fail("https://static.cloudflareinsights.com/beacon.min.js");
    page.fail("/static/photo.png", "IMG");
    expect(page.waits).toEqual([]);
    const blocked = openPage(null);
    blocked.fail("/static/index-a.js");
    expect(blocked.waits).toEqual([]);
    expect(blocked.root.textContent).toContain("Please reload");
  });
});
