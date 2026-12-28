import { afterEach, describe, expect, it, vi } from "vitest";
import { keepPart } from "../web/src/keepPart";

afterEach(() => vi.unstubAllGlobals());

/** A page whose #faq is 1,800 px down, opened in a given way. */
function open({ hash = "#faq", scrollY = 0, top = 1800, type = "navigate" } = {}) {
  const scrollIntoView = vi.fn();
  const listeners = new Map<string, () => void>();
  let loaded = () => {};
  vi.stubGlobal("window", { location: { hash }, scrollY, addEventListener: (name: string, run: () => void) => listeners.set(name, run), removeEventListener: (name: string) => listeners.delete(name) });
  vi.stubGlobal("document", { getElementById: (id: string) => (id === "faq" ? { getBoundingClientRect: () => ({ top }), scrollIntoView } : null), fonts: { ready: new Promise<void>((done) => { loaded = done; }) } });
  vi.stubGlobal("getComputedStyle", () => ({ scrollMarginTop: "128px" }));
  vi.stubGlobal("performance", { getEntriesByType: () => [{ type }] });
  return { scrollIntoView, listeners, fontsLoaded: async () => { loaded(); await Promise.resolve(); await Promise.resolve(); } };
}

describe("opening a page at a part of it", () => {
  it("goes there once the page is drawn, and again when the fonts are in", async () => {
    const { scrollIntoView, listeners, fontsLoaded } = open();
    const drawn = keepPart();
    expect(scrollIntoView).not.toHaveBeenCalled();
    drawn();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    await fontsLoaded();
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(listeners.size).toBe(0);
  });

  it("stays there if the browser had already scrolled to it", () => {
    const { scrollIntoView } = open({ scrollY: 1672, top: 128 });
    keepPart()();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("never moves a visitor who has scrolled, reloaded or gone back", async () => {
    for (const visit of [{ scrollY: 600, top: 1200 }, { type: "reload" }, { type: "back_forward" }, { hash: "" }, { hash: "#homes=villas" }]) {
      const { scrollIntoView } = open(visit);
      keepPart()();
      expect(scrollIntoView, JSON.stringify(visit)).not.toHaveBeenCalled();
    }
    const { scrollIntoView, listeners, fontsLoaded } = open();
    const drawn = keepPart();
    listeners.get("wheel")!();
    drawn();
    await fontsLoaded();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
