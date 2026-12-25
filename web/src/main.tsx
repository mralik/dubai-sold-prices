import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { readAreaRoute } from "./areaRoute";
import { ThemeProvider } from "./theme";
import "./index.css";

const show = (page: ReactNode) => createRoot(document.getElementById("root")!).render(<StrictMode><ThemeProvider>{page}</ThemeProvider></StrictMode>);

const area = readAreaRoute(window.location.pathname);
if (area) {
  // The ready-made page stays on screen until its code has loaded.
  void import("./AreaApp").then(({ default: AreaApp, embeddedAreaData }) => show(<AreaApp route={area} initial={embeddedAreaData()} />));
} else {
  show(<App />);
}
