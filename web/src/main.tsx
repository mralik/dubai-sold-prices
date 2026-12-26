import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { readAreaRoute } from "./areaRoute";
import { ThemeProvider } from "./theme";
import "./index.css";
import { getLanguage } from "./language";

const show = (page: ReactNode) => createRoot(document.getElementById("root")!).render(<StrictMode><ThemeProvider>{page}</ThemeProvider></StrictMode>);

// The "not found" page can be at any address, but always has its data in it.
const area = readAreaRoute(window.location.pathname) ?? (document.getElementById("area-data") ? { section: "areas" as const, language: getLanguage(), slug: null } : null);
if (area) {
  // The ready-made page stays on screen until its code has loaded.
  void import("./AreaApp").then(({ default: AreaApp, embeddedAreaData }) => show(<AreaApp route={area} initial={embeddedAreaData()} />));
} else {
  show(<App />);
}
