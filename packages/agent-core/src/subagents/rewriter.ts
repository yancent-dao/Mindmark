import {
  streamChat,
  type ChatMessage,
  type ToolDefinition,
} from "../llm/openrouter.js";

export type RewritePreset = "concise" | "detailed" | "custom";

export interface RewriteOptions {
  apiKey: string;
  model: string;
  original: string;
  preset: RewritePreset;
  /** Required when preset === "custom"; ignored otherwise. */
  customInstruction?: string;
  metaHints?: string;
  signal?: AbortSignal;
  tools?: ToolDefinition[];
}

const PRESET_INSTRUCTIONS: Record<Exclude<RewritePreset, "custom">, string> = {
  concise:
    "Rewrite to be markedly more concise. Keep the meaning but cut filler, redundancy, and weak modifiers. Aim for ~60-70% of the original length.",
  detailed:
    "Rewrite with more detail and depth. Add concrete specifics, examples, or precision where the original is vague. Stay on-topic and do not invent claims that contradict the original.",
};

function instructionFor(opts: RewriteOptions): string {
  if (opts.preset === "custom") {
    return opts.customInstruction?.trim() ||
      "Rewrite the text, improving clarity and flow.";
  }
  return PRESET_INSTRUCTIONS[opts.preset];
}

/**
 * Stream a rewrite of `original` per the chosen preset.
 *
 * The model is instructed to emit ONLY the rewritten passage so callers can
 * splice it directly into the editor without trimming.
 */
export async function* rewriteText(
  opts: RewriteOptions,
): AsyncIterable<string> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You rewrite the user's selected passage per their instruction.",
        "- Match the original language (Chinese in, Chinese out).",
        "- Output ONLY the rewritten passage. No preamble, no explanation, no quotes.",
        "- Preserve any inline Markdown formatting present in the original (links, bold, code) where natural.",
        opts.metaHints ? `\nUser context:\n${opts.metaHints}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    },
    {
      role: "user",
      content: [
        `Instruction: ${instructionFor(opts)}`,
        "",
        "Original:",
        opts.original,
      ].join("\n"),
    },
  ];

  yield* streamChat({
    apiKey: opts.apiKey,
    model: opts.model,
    messages,
    temperature: 0.5,
    appName: "Mindmark",
    ...(opts.signal && { signal: opts.signal }),
    ...(opts.tools && { tools: opts.tools }),
  });
}
