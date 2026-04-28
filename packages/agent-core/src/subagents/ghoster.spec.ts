import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ghostWrite } from "./ghoster.js";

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

describe("ghostWrite", () => {
  it("returns the concatenated completion as a single string", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(["hello", " ", "world"]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const result = await ghostWrite({
      apiKey: "k",
      model: "small",
      context: "Say something:",
    });
    expect(result).toBe("hello world");
  });

  it("trims trailing whitespace", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(["foo   ", "\n  "]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const result = await ghostWrite({
      apiKey: "k",
      model: "small",
      context: "x",
    });
    expect(result).toBe("foo");
  });

  it("returns '' on abort", async () => {
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        await new Promise<never>((_, reject) => {
          request.signal.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        });
        return new HttpResponse("", { status: 200 });
      }),
    );
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 10);
    await expect(
      ghostWrite({ apiKey: "k", model: "s", context: "x", signal: ctrl.signal }),
    ).rejects.toThrow();
  });
});
