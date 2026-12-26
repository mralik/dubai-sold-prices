// Asks the browser for a page's main fonts straight away, before it has read the styles that name them.

import type { Plugin } from "vite";

/** The fonts at the top of a page in each language: the heading's, then the text's. */
const FIRST_FONTS = {
  en: ["plus-jakarta-sans-latin-wght-normal", "inter-latin-wght-normal"],
  ar: ["ibm-plex-sans-arabic-arabic-700-normal", "ibm-plex-sans-arabic-arabic-400-normal"],
};

/** Adds both languages' fonts to the built index.html. keepPreloads then leaves only the page's own. */
export function fontPreloads(): Plugin {
  return {
    name: "font-preloads",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (_html, { bundle }) => Object.entries(FIRST_FONTS).flatMap(([language, fonts]) => fonts.map((font) => {
        const file = Object.keys(bundle ?? {}).find((name) => name.includes(`/${font}-`) && name.endsWith(".woff2"));
        if (!file) throw new Error(`The build has no font file for ${font}.`);
        return { tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", href: `/${file}`, crossorigin: "", "data-fonts": language }, injectTo: "head-prepend" as const };
      })),
    },
  };
}

export const keepPreloads = (html: string, language: "en" | "ar"): string =>
  html.replace(/\s*<link rel="preload"[^>]*data-fonts="(\w+)"[^>]*>/g, (tag, fonts: string) => (fonts === language ? tag : ""));
