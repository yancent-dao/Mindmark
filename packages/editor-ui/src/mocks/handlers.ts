import { http, HttpResponse } from "msw";

/**
 * MSW handlers — the inner ring of the LLM testing strategy.
 *
 * Real Subagent handlers will live here. The smoke handler exists only to prove
 * the harness intercepts fetch in Vitest's jsdom environment.
 */
export const handlers = [
  http.get("https://msw-smoke.test/ping", () =>
    HttpResponse.json({ ok: true }),
  ),
];
