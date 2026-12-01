import { defineConfig } from "vitest/config";

const root = new URL("./", import.meta.url).pathname
  .replace(/^\/([A-Za-z]:)/, "$1")
  .replace(/\/$/, "");

export default defineConfig({
  resolve: {
    alias: {
      "@": root,
      "server-only": root + "/lib/global/assistant/tooling/__tests__/stubs/server-only.ts",
    },
  },
  test: {
    environment: "node",
    include: [
      "lib/global/assistant/tooling/__tests__/**/*.test.ts",
      "lib/global/assistant/guardrails/__tests__/**/*.test.ts",
      "lib/global/assistant/fast-path/__tests__/**/*.test.ts",
    ],
  },
});
