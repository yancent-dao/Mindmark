import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { initOutline } from "./outliner.js";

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

describe("initOutline", () => {
  it("parses canonical JSON output into Section[]", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            '{"sections":[{"title":"Intro","intent":"Set the stage","key_points":["a","b"],"estimated_words":200},{"title":"Body","intent":"Argue","key_points":["c"],"estimated_words":600}]}',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const sections = await initOutline({
      apiKey: "k",
      model: "m",
      topic: "t",
      docType: "blog",
      audience: "devs",
    });
    expect(sections).toHaveLength(2);
    expect(sections[0]?.title).toBe("Intro");
    expect(sections[0]?.intent).toBe("Set the stage");
    expect(sections[0]?.keyPoints).toEqual(["a", "b"]);
    expect(sections[0]?.estimatedWords).toBe(200);
    expect(sections[0]?.id).toMatch(/.+/);
  });

  it("tolerates JSON inside prose / code fences", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            'Here is the outline:\n```json\n{"sections":[{"title":"X","intent":"Y","key_points":[]}]}\n```',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const sections = await initOutline({
      apiKey: "k",
      model: "m",
      topic: "t",
      docType: "x",
      audience: "y",
    });
    expect(sections).toHaveLength(1);
    expect(sections[0]?.title).toBe("X");
  });

  it("returns [] on malformed output", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(["nope"]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const sections = await initOutline({
      apiKey: "k",
      model: "m",
      topic: "t",
      docType: "x",
      audience: "y",
    });
    expect(sections).toEqual([]);
  });

  it("skips sections missing title or intent", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            '{"sections":[{"title":"OK","intent":"X","key_points":[]},{"title":"NoIntent"},{"intent":"NoTitle"}]}',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const sections = await initOutline({
      apiKey: "k",
      model: "m",
      topic: "t",
      docType: "x",
      audience: "y",
    });
    expect(sections.map((s) => s.title)).toEqual(["OK"]);
  });
});
