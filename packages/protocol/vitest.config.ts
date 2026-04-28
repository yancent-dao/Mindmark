import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.spec.ts", "__fixtures__/**/*.spec.ts"],
    passWithNoTests: true,
  },
});
