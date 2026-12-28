import { StrictMode, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import App, { preloadHome } from "./App";
import { readAreaRoute } from "./areaRoute";
import { ThemeProvider } from "./theme";
import "./index.css";
import { embeddedHomeData } from "./homeData";
import { getLanguage } from "./language";
import { keepPart } from "./keepPart";
import { isPopoverOpen } from "./popover";

const root = document.getElementById("root")!;
const show = (page: ReactNode) => {
  const menuOpen = isPopoverOpen(document.getElementById("main-menu"));
  const group = [...document.querySelectorAll("header details")].findIndex((item) => (item as HTMLDetailsElement).open);
  const openPart = keepPart();
  // Drawn at once, so a ready-made home page this visitor shouldn't see is gone before index.html's cover comes off.
  flushSync(() => createRoot(root).render(<StrictMode><ThemeProvider>{page}</ThemeProvider></StrictMode>));
  delete document.documentElement.dataset.wait;
  openPart();
  // The menus can be opened before this code has loaded.
  if (group >= 0) document.querySelectorAll<HTMLDetailsElement>("header details")[group]!.open = true;
  if (menuOpen) document.getElementById("main-menu")?.showPopover();
};

// The "not found" page can be at any address, but always has its data in it.
const area = readAreaRoute(window.location.pathname) ?? (document.getElementById("area-data") ? { section: "areas" as const, language: getLanguage(), slug: null } : null);
const home = area ? null : embeddedHomeData();
if (area) {
  // The ready-made page stays on screen until its code has loaded.
  void import("./AreaApp").then(({ default: AreaApp, embeddedAreaData }) => show(<AreaApp route={area} initial={embeddedAreaData()} />));
} else if (home && document.documentElement.dataset.wait === undefined) {
  // The same for the home page, keeping anything typed in the meantime.
  void preloadHome().catch(() => undefined).then(() => {
    const box = document.getElementById("question") as HTMLInputElement | null;
    const typing = box !== null && document.activeElement === box;
    show(<App home={home} typed={box?.value ?? ""} typing={typing} />);
  });
} else {
  show(<App home={home} />);
}
