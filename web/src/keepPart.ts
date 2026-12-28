// Opens a page at the part its address names, such as #faq.
//
// The browser looks for that part in the ready-made page. On a first visit it hasn't scrolled there
// yet when React draws the page again, and then it never does, because the part it found is gone.

const MOVES = ["wheel", "touchmove", "pointerdown", "keydown"] as const;

/** Call it before the page is drawn, and what it returns after. A visitor who has moved on is left alone. */
export function keepPart(): () => void {
  const id = window.location.hash.slice(1);
  const part = () => (id ? document.getElementById(id) : null);
  const before = part();
  // Where the browser stops, below the header.
  const atPart = before !== null && Math.abs(before.getBoundingClientRect().top - (parseFloat(getComputedStyle(before).scrollMarginTop) || 0)) < 8;
  const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  // After a reload or Back, the browser returns to where the visitor was.
  const returning = visit?.type === "reload" || visit?.type === "back_forward";
  if (!id || returning || (window.scrollY > 0 && !atPart)) return () => undefined;

  let moved = false;
  const stop = () => { moved = true; for (const name of MOVES) window.removeEventListener(name, stop); };
  for (const name of MOVES) window.addEventListener(name, stop, { passive: true });
  const go = () => { if (!moved) part()?.scrollIntoView({ block: "start", behavior: "instant" }); };
  return () => {
    go();
    // The fonts can change how long the text above is.
    void document.fonts.ready.then(() => { go(); stop(); });
  };
}
