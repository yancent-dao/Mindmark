import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { OpenRouterAuthError, OpenRouterRateLimitError, streamChat } from "./openrouter.js";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

function sseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const tok of chunks) {
        const payload = JSON.stringify({
          choices: [{ delta: { content: tok } }],
        });
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
      }
      controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
      controller.close();
    },
  });
}

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

async function collect(iter: AsyncIterable<string>): Promise<string[]> {
  const out: string[] = [];
  for await (const chunk of iter) out.push(chunk);
  return out;
}

describe("streamChat", () => {
  it("yields tokens in order from SSE chunks", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(["Hello", " ", "world", "."]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const tokens = await collect(
      streamChat({
        apiKey: "test-key",
        model: "test/model",
        messages: [{ role: "user", content: "hi" }],
      }),
    );
    expect(tokens.join("")).toBe("Hello world.");
  });

  it("ignores [DONE] sentinel and trailing whitespace", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(sseStream(["A", "B"]), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    const tokens = await collect(
      streamChat({
        apiKey: "k",
        model: "m",
        messages: [{ role: "user", content: "x" }],
      }),
    );
    expect(tokens).toEqual(["A", "B"]);
  });

  it("maps 401 to OpenRouterAuthError", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        HttpResponse.json({ error: { message: "Invalid key" } }, { status: 401 }),
      ),
    );
    await expect(
      collect(
        streamChat({
          apiKey: "bad",
          model: "m",
          messages: [{ role: "user", content: "x" }],
        }),
      ),
    ).rejects.toBeInstanceOf(OpenRouterAuthError);
  });

  it("maps 429 to OpenRouterRateLimitError", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        HttpResponse.json({ error: { message: "rate" } }, { status: 429 }),
      ),
    );
    await expect(
      collect(
        streamChat({
          apiKey: "k",
          model: "m",
          messages: [{ role: "user", content: "x" }],
        }),
      ),
    ).rejects.toBeInstanceOf(OpenRouterRateLimitError);
  });

  it("sends Authorization Bearer header and stream:true body", async () => {
    let captured: { auth?: string; body?: unknown } = {};
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        captured = {
          auth: request.headers.get("authorization") ?? undefined,
          body: await request.json(),
        };
        return new HttpResponse(sseStream(["ok"]), {
          headers: { "Content-Type": "text/event-stream" },
        });
      }),
    );
    await collect(
      streamChat({
        apiKey: "abc",
        model: "anthropic/test",
        messages: [{ role: "user", content: "hi" }],
      }),
    );
    expect(captured.auth).toBe("Bearer abc");
    expect(captured.body).toMatchObject({
      model: "anthropic/test",
      stream: true,
      messages: [{ role: "user", content: "hi" }],
    });
  });

  it("propagates AbortSignal to underlying fetch", async () => {
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        // Wait until the request is aborted
        await new Promise<never>((_, reject) => {
          request.signal.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        });
        return new HttpResponse("", { status: 200 });
      }),
    );
    const ctrl = new AbortController();
    const iter = streamChat({
      apiKey: "k",
      model: "m",
      messages: [{ role: "user", content: "x" }],
      signal: ctrl.signal,
    });
    setTimeout(() => ctrl.abort(), 10);
    await expect(collect(iter)).rejects.toThrow();
  });
});
