/**
 * Minimal OpenRouter chat-completions client (~70 LOC).
 * Streams tokens as they arrive. Keeps no state; mockable via MSW.
 */

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export type ToolDefinition =
  | {
      /** Anthropic server-side web search; Claude decides when to invoke. */
      type: "web_search_20250305";
      name: "web_search";
      max_uses?: number;
    }
  | {
      /** Standard function tool; left here for future extensions. */
      type: "function";
      function: {
        name: string;
        description?: string;
        parameters: Record<string, unknown>;
      };
    };

export interface StreamChatOptions {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  signal?: AbortSignal;
  /** Used by OpenRouter for analytics; safe to omit. */
  appName?: string;
  appUrl?: string;
  /** Server tools the model can call mid-generation (e.g. web_search). */
  tools?: ToolDefinition[];
}

export function isClaudeModel(modelId: string): boolean {
  return modelId.startsWith("anthropic/");
}

export class OpenRouterAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpenRouterAuthError";
  }
}

export class OpenRouterRateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpenRouterRateLimitError";
  }
}

export class OpenRouterError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "OpenRouterError";
  }
}

export async function* streamChat(
  opts: StreamChatOptions,
): AsyncIterable<string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${opts.apiKey}`,
    "Content-Type": "application/json",
  };
  if (opts.appUrl) headers["HTTP-Referer"] = opts.appUrl;
  if (opts.appName) headers["X-Title"] = opts.appName;

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: opts.model,
      messages: opts.messages,
      stream: true,
      ...(opts.temperature !== undefined && { temperature: opts.temperature }),
      ...(opts.tools && opts.tools.length > 0 && { tools: opts.tools }),
    }),
    signal: opts.signal ?? null,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (res.status === 401) throw new OpenRouterAuthError(text || "unauthorized");
    if (res.status === 429) throw new OpenRouterRateLimitError(text || "rate limited");
    throw new OpenRouterError(text || res.statusText, res.status);
  }

  const body = res.body;
  if (!body) return;

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let nl: number;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") return;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: { delta?: { content?: string } }[];
          };
          const token = parsed.choices?.[0]?.delta?.content;
          if (token) yield token;
        } catch {
          // ignore non-JSON heartbeat lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
