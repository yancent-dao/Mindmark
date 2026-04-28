import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.spec.ts", "src/**/*.spec.tsx"],
    passWithNoTests: true,
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
  },
});
