import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { rewriteText } from "./rewriter.js";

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

describe("rewriteText", () => {
  it("yields tokens in order", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(["Short", " ", "version."]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const out: string[] = [];
    for await (const t of rewriteText({
      apiKey: "k",
      model: "m",
      original: "This sentence is unnecessarily long and could be shorter.",
      preset: "concise",
    })) {
      out.push(t);
    }
    expect(out.join("")).toBe("Short version.");
  });

  it("uses the concise preset instruction in the user message", async () => {
    let captured: { messages?: { role: string; content: string }[] } = {};
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        captured = (await request.json()) as typeof captured;
        return new HttpResponse(sseStream(["x"]), {
          headers: { "Content-Type": "text/event-stream" },
        });
      }),
    );
    for await (const _ of rewriteText({
      apiKey: "k",
      model: "m",
      original: "Some text",
      preset: "concise",
    })) {
      // drain
    }
    const userMsg = captured.messages?.find((m) => m.role === "user");
    expect(userMsg?.content).toContain("more concise");
    expect(userMsg?.content).toContain("Some text");
  });

  it("uses the detailed preset for detailed rewrites", async () => {
    let captured: { messages?: { role: string; content: string }[] } = {};
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        captured = (await request.json()) as typeof captured;
        return new HttpResponse(sseStream(["x"]), {
          headers: { "Content-Type": "text/event-stream" },
        });
      }),
    );
    for await (const _ of rewriteText({
      apiKey: "k",
      model: "m",
      original: "y",
      preset: "detailed",
    })) {
      // drain
    }
    const userMsg = captured.messages?.find((m) => m.role === "user");
    expect(userMsg?.content).toContain("more detail");
  });

  it("custom preset uses customInstruction when provided", async () => {
    let captured: { messages?: { role: string; content: string }[] } = {};
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        captured = (await request.json()) as typeof captured;
        return new HttpResponse(sseStream(["x"]), {
          headers: { "Content-Type": "text/event-stream" },
        });
      }),
    );
    for await (const _ of rewriteText({
      apiKey: "k",
      model: "m",
      original: "y",
      preset: "custom",
      customInstruction: "Translate to French.",
    })) {
      // drain
    }
    const userMsg = captured.messages?.find((m) => m.role === "user");
    expect(userMsg?.content).toContain("Translate to French");
  });
});
