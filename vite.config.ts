/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontPreloads } from "./data/fontPreloads";

// The web app lives in web/. API calls go to the local Hono server on port 8787.
export default defineConfig({
  root: "web",
  plugins: [react(), tailwindcss(), fontPreloads()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8787", "/records": "http://localhost:8787", "/building-names.json": "http://localhost:8787", "/suggestions.json": "http://localhost:8787" },
  },
  build: { assetsDir: "static", outDir: "../dist", emptyOutDir: true },
  // Tests use the local sql.js database. Building its sample data takes several seconds on GitHub's slower machine.
  test: { root: ".", testTimeout: 30_000, hookTimeout: 30_000, include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"], setupFiles: ["./server/db.ts"] },
});
