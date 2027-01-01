import type { ReactElement } from "react";
import { ResponsiveContainer } from "recharts";
import { usePrinting } from "../theme";

/** About the width of an A4 page inside its margins. index.css then stretches the drawing to the space it has. */
const PAPER_WIDTH = 680;

/** A chart as wide as its box. On paper it's drawn for the page, not for the screen it was opened on. */
export function ChartSize({ children }: { children: ReactElement }) {
  const printing = usePrinting();
  return <ResponsiveContainer width={printing ? PAPER_WIDTH : "100%"} height="100%">{children}</ResponsiveContainer>;
}
