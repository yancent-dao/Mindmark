import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { proposeMetaFields } from "./meta.js";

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

describe("proposeMetaFields", () => {
  it("parses canonical JSON output", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            '{"fields":[{"key":"audience","value":"developers","reason":"r1"},{"key":"tone","value":"calm","reason":"r2"}]}',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const fields = await proposeMetaFields({
      apiKey: "k",
      model: "m",
      documentExcerpt: "x",
      existingKeys: [],
      excludedKeys: [],
    });
    expect(fields).toHaveLength(2);
    expect(fields[0]?.key).toBe("audience");
  });

  it("filters out keys already present", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            '{"fields":[{"key":"audience","value":"a","reason":"r"},{"key":"tone","value":"b","reason":"r"}]}',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const fields = await proposeMetaFields({
      apiKey: "k",
      model: "m",
      documentExcerpt: "x",
      existingKeys: ["audience"],
      excludedKeys: [],
    });
    expect(fields.map((f) => f.key)).toEqual(["tone"]);
  });

  it("filters out excluded keys", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            '{"fields":[{"key":"emotional_tone","value":"x","reason":"r"},{"key":"tone","value":"y","reason":"r"}]}',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const fields = await proposeMetaFields({
      apiKey: "k",
      model: "m",
      documentExcerpt: "x",
      existingKeys: [],
      excludedKeys: ["emotional_tone"],
    });
    expect(fields.map((f) => f.key)).toEqual(["tone"]);
  });

  it("respects maxProposals", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            '{"fields":[{"key":"a","value":"1","reason":"r"},{"key":"b","value":"2","reason":"r"},{"key":"c","value":"3","reason":"r"}]}',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const fields = await proposeMetaFields({
      apiKey: "k",
      model: "m",
      documentExcerpt: "x",
      existingKeys: [],
      excludedKeys: [],
      maxProposals: 2,
    });
    expect(fields).toHaveLength(2);
  });

  it("tolerates JSON wrapped in prose / code fences", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(
          sseStream([
            'Sure, here are some suggestions:\n```json\n{"fields":[{"key":"x","value":"y","reason":"r"}]}\n```\nHope it helps!',
          ]),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
      ),
    );
    const fields = await proposeMetaFields({
      apiKey: "k",
      model: "m",
      documentExcerpt: "x",
      existingKeys: [],
      excludedKeys: [],
    });
    expect(fields.map((f) => f.key)).toEqual(["x"]);
  });

  it("returns [] on malformed output", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(["not json at all"]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const fields = await proposeMetaFields({
      apiKey: "k",
      model: "m",
      documentExcerpt: "x",
      existingKeys: [],
      excludedKeys: [],
    });
    expect(fields).toEqual([]);
  });
});
