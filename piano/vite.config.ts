import { defineConfig } from "vitest/config";

// Keep Vitest and CSS processing local even when News has no dependencies installed.
export default defineConfig({
  css: { postcss: { plugins: [] } },
  test: { include: ["src/**/*.test.ts"] },
});
