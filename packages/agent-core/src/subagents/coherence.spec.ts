import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { coherenceCheck } from "./coherence.js";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

function sseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const tok of chunks) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ choices: [{ delta: { content: tok } }] })}\n\n`,
          ),
        );
      }
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
}

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("coherenceCheck", () => {
  it("parses canonical issue list", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            '{"issues":[{"type":"tone-drift","block_id":"blk-3","message":"too casual","suggested_fix":"tighten"}]}',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const issues = await coherenceCheck({
      apiKey: "k",
      model: "m",
      body: "x",
      metaSummary: "",
      outlineSummary: "",
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.type).toBe("tone-drift");
    expect(issues[0]?.blockId).toBe("blk-3");
    expect(issues[0]?.suggestedFix).toBe("tighten");
  });

  it("filters out invalid issue types", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            '{"issues":[{"type":"bogus","message":"x"},{"type":"tone-drift","message":"y"}]}',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const issues = await coherenceCheck({
      apiKey: "k",
      model: "m",
      body: "x",
      metaSummary: "",
      outlineSummary: "",
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.type).toBe("tone-drift");
  });

  it("returns [] when model finds nothing", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(['{"issues":[]}']), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const issues = await coherenceCheck({
      apiKey: "k",
      model: "m",
      body: "x",
      metaSummary: "",
      outlineSummary: "",
    });
    expect(issues).toEqual([]);
  });

  it("uses 'unknown' when block_id is missing", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream(['{"issues":[{"type":"meta-mismatch","message":"x"}]}']),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const issues = await coherenceCheck({
      apiKey: "k",
      model: "m",
      body: "x",
      metaSummary: "",
      outlineSummary: "",
    });
    expect(issues[0]?.blockId).toBe("unknown");
  });
});
