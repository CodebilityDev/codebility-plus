import { defineConfig } from "vitest/config";

const root = new URL("./", import.meta.url).pathname
  .replace(/^\/([A-Za-z]:)/, "$1")
  .replace(/\/$/, "");

export default defineConfig({
  oxc: {
    jsx: {
      runtime: "automatic",
    },
  },
  resolve: {
    alias: {
      "@": root,
      "server-only": root + "/lib/global/assistant/tooling/__tests__/stubs/server-only.ts",
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          testTimeout: 20_000,
          include: [
            "actions/**/__tests__/**/*.test.{ts,tsx}",
            "components/**/__tests__/**/*.test.ts",
            "constants/**/__tests__/**/*.test.{ts,tsx}",
            "lib/**/__tests__/**/*.test.{ts,tsx}",
            "utils/**/__tests__/**/*.test.{ts,tsx}",
          ],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          testTimeout: 20_000,
          setupFiles: ["./vitest.setup.ts"],
          include: [
            "components/**/__tests__/**/*.test.tsx",
            "hooks/**/__tests__/**/*.test.{ts,tsx}",
            "providers/**/__tests__/**/*.test.{ts,tsx}",
          ],
        },
      },
    ],
  },
});
