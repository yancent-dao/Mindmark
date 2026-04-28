import {
  streamChat,
  type ChatMessage,
  type ToolDefinition,
} from "../llm/openrouter.js";

export interface ContinueOptions {
  apiKey: string;
  model: string;
  /** Preceding document text used as continuation context. */
  context: string;
  /** Optional meta hints (audience, tone, length, etc.) flattened to text. */
  metaHints?: string;
  signal?: AbortSignal;
  tools?: ToolDefinition[];
}

/**
 * Stream a natural continuation of `context`.
 *
 * Per ARCHITECTURE §4.8, prompt structure goes: system → meta → section intent
 * → context → instruction. For S2 we keep it minimal — meta+section will be
 * folded in once OutlineAgent and MetaPanel land (S5/S6).
 */
export async function* continueWriting(
  opts: ContinueOptions,
): AsyncIterable<string> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You are a writing assistant continuing the user's document.",
        "- Continue naturally from where the user left off.",
        "- Match their language, tone, and pacing.",
        "- Output ONLY the continuation. Do not repeat the user's text.",
        "- Output ONE paragraph (~2-4 sentences) unless the context demands otherwise.",
        "- ABSOLUTELY no Markdown markers. No `#`, `##`, `**`, `*`, `-`, `>`, `` ` ``, `---`, or numbered list prefixes.",
        "- No code fences. No headings. No bullet lists.",
        "- Just plain prose, with normal punctuation.",
        opts.metaHints ? `\nUser context:\n${opts.metaHints}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    },
    {
      role: "user",
      content: `Continue this writing:\n\n${opts.context}`,
    },
  ];

  yield* streamChat({
    apiKey: opts.apiKey,
    model: opts.model,
    messages,
    temperature: 0.7,
    appName: "Mindmark",
    ...(opts.signal && { signal: opts.signal }),
    ...(opts.tools && { tools: opts.tools }),
  });
}
