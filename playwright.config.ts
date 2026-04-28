import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config — runs PRD §5 user-scenario E2E specs.
 * Per the TDD plan, real-LLM specs are tagged @real-llm and excluded from default runs.
 * MSW intercepts LLM calls inside the tested page; Playwright does not need to know.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.spec.ts",
  retries: 0,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  grepInvert: process.env.CI ? /@real-llm/ : undefined,
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
