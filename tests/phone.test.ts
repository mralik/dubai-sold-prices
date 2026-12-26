import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("web/src/index.css", "utf8");
const [light, dark] = [css.slice(css.indexOf("--night-950: #"), css.indexOf(':root[data-theme="dark"]')), css.slice(css.indexOf(':root[data-theme="dark"]'))] as [string, string];
const hex = (theme: string, name: string) => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(theme)![1]!;
const brightness = (colour: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [brightness(a), brightness(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
};

describe("text colours", () => {
  // 4.5 is the WCAG AA minimum for normal text.
  it.each([["light", light], ["dark", dark]])("are readable on every %s surface that holds text", (_name, theme) => {
    for (const text of ["ink-100", "ink-300", "ink-400", "ink-500", "gulf-300", "gold-300"]) {
      for (const surface of ["night-900", "night-850", "night-800"]) {
        expect(contrast(hex(theme, text), hex(theme, surface)), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
