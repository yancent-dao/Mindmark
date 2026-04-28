import { describe, expect, it } from "vitest";

describe("MSW harness smoke", () => {
  it("intercepts a registered URL with the canned response", async () => {
    const res = await fetch("https://msw-smoke.test/ping");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
