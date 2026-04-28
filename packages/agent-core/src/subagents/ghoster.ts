import { streamChat, type ChatMessage } from "../llm/openrouter.js";

export interface GhostOptions {
  apiKey: string;
  /** Small/cheap model — ghost is high frequency. */
  model: string;
  /** Preceding text up to cursor. */
  context: string;
  signal?: AbortSignal;
}

/**
 * Short inline completion (~5–15 words) for Cursor-style ghost text.
 * Returns the full string (caller doesn't need streaming for such short output).
 */
export async function ghostWrite(opts: GhostOptions): Promise<string> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You complete the user's current sentence inline.",
        "- Output 5-15 words AT MOST. Never more.",
        "- Match the original language.",
        "- Output ONLY the completion. No quotes, explanation, or new paragraphs.",
        "- If the cursor is mid-word, complete that word first. If at sentence end, suggest a natural next clause.",
        "- ABSOLUTELY no Markdown markers. No `#`, `**`, `*`, `-`, `>`, backticks, or list prefixes. Plain prose only.",
      ].join("\n"),
    },
    {
      role: "user",
      content: opts.context,
    },
  ];

  let result = "";
  for await (const token of streamChat({
    apiKey: opts.apiKey,
    model: opts.model,
    messages,
    temperature: 0.3,
    appName: "Mindmark",
    ...(opts.signal && { signal: opts.signal }),
  })) {
    if (opts.signal?.aborted) return "";
    result += token;
  }
  return result.trim();
}
