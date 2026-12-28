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
    testTimeout: 20_000,
    include: [
      "lib/global/assistant/tooling/__tests__/**/*.test.ts",
      "lib/global/assistant/navigation/__tests__/**/*.test.ts",
      "lib/global/assistant/guardrails/__tests__/**/*.test.ts",
      "lib/global/assistant/fast-path/__tests__/**/*.test.ts",
      "lib/global/assistant/__tests__/**/*.test.ts",
      "lib/global/assistant/knowledge/__tests__/**/*.test.ts",
      "lib/global/kanban/__tests__/**/*.test.ts",
      "components/global/assistant/__tests__/**/*.test.ts",
      "components/global/assistant/slime/__tests__/**/*.test.ts",
      "utils/**/__tests__/**/*.test.ts",
      "utils/home/kanban/*.test.ts",
    ],
  },
});
