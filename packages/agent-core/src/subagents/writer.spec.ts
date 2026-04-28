import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { continueWriting } from "./writer.js";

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

describe("continueWriting", () => {
  it("yields tokens from the model in order", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(["The ", "user ", "kept ", "writing."]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const out: string[] = [];
    for await (const t of continueWriting({
      apiKey: "k",
      model: "m",
      context: "Hello, this is a paragraph.",
    })) {
      out.push(t);
    }
    expect(out.join("")).toBe("The user kept writing.");
  });

  it("includes the preceding context in the user message", async () => {
    let captured: { messages?: { role: string; content: string }[] } = {};
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        captured = (await request.json()) as typeof captured;
        return new HttpResponse(sseStream(["ok"]), {
          headers: { "Content-Type": "text/event-stream" },
        });
      }),
    );
    for await (const _ of continueWriting({
      apiKey: "k",
      model: "m",
      context: "Once upon a time, in a small village,",
    })) {
      // drain
    }
    const userMsg = captured.messages?.find((m) => m.role === "user");
    expect(userMsg?.content).toContain("Once upon a time");
  });

  it("folds metaHints into the system prompt", async () => {
    let captured: { messages?: { role: string; content: string }[] } = {};
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        captured = (await request.json()) as typeof captured;
        return new HttpResponse(sseStream(["x"]), {
          headers: { "Content-Type": "text/event-stream" },
        });
      }),
    );
    for await (const _ of continueWriting({
      apiKey: "k",
      model: "m",
      context: "anything",
      metaHints: "audience: developers\ntone: pragmatic",
    })) {
      // drain
    }
    const sysMsg = captured.messages?.find((m) => m.role === "system");
    expect(sysMsg?.content).toContain("audience: developers");
    expect(sysMsg?.content).toContain("tone: pragmatic");
  });
});
