import {
  streamChat,
  type ChatMessage,
  type ToolDefinition,
} from "../llm/openrouter.js";

export interface ProposedMetaField {
  key: string;
  value: string;
  reason: string;
}

export interface ProposeMetaOptions {
  apiKey: string;
  model: string;
  /** A summary or excerpt of the document body. Caller should keep this short. */
  documentExcerpt: string;
  /** Currently set meta keys (whether origin user or ai-accepted). */
  existingKeys: string[];
  /** Keys the user has explicitly excluded — never propose these again. */
  excludedKeys: string[];
  /** Don't propose more than this. The store also enforces cap=10 globally. */
  maxProposals?: number;
  signal?: AbortSignal;
  tools?: ToolDefinition[];
}

/**
 * Ask the model for new meta fields it thinks would help anchor the document
 * (PRD §4.3). Returns a structured JSON list. The caller is responsible for
 * applying anti-bloat rules (cap=10, excluded list). We pass excluded keys
 * into the prompt as a soft hint, but enforcement happens server-side here.
 */
export async function proposeMetaFields(
  opts: ProposeMetaOptions,
): Promise<ProposedMetaField[]> {
  const max = opts.maxProposals ?? 3;
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You analyze a writing document and suggest meta fields that would anchor it.",
        "Examples of meta fields: audience, tone, length, data_sourcing, structure_style, voice_perspective.",
        `Suggest at most ${max} new fields (fewer is fine).`,
        "DO NOT propose any key from `existing_keys` or `excluded_keys`.",
        "Match the document's language for the value (Chinese in → Chinese values).",
        "",
        "Return ONLY a JSON object of the shape:",
        '{"fields":[{"key":"snake_case_english","value":"...","reason":"why this matters"}]}',
        "If you have nothing useful to add, return {\"fields\":[]}.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `existing_keys: ${JSON.stringify(opts.existingKeys)}`,
        `excluded_keys: ${JSON.stringify(opts.excludedKeys)}`,
        "",
        "document_excerpt:",
        opts.documentExcerpt,
      ].join("\n"),
    },
  ];

  let raw = "";
  for await (const tok of streamChat({
    apiKey: opts.apiKey,
    model: opts.model,
    messages,
    temperature: 0.3,
    appName: "Mindmark",
    ...(opts.signal && { signal: opts.signal }),
    ...(opts.tools && { tools: opts.tools }),
  })) {
    if (opts.signal?.aborted) return [];
    raw += tok;
  }

  return parseProposedFields(raw, opts.existingKeys, opts.excludedKeys, max);
}

function parseProposedFields(
  raw: string,
  existingKeys: string[],
  excludedKeys: string[],
  max: number,
): ProposedMetaField[] {
  // Models sometimes wrap JSON in code fences or add prose. Pull out the first
  // {...} block.
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return [];
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray((parsed as { fields?: unknown }).fields)
  ) {
    return [];
  }
  const existing = new Set(existingKeys);
  const excluded = new Set(excludedKeys);
  const seen = new Set<string>();
  const out: ProposedMetaField[] = [];
  for (const item of (parsed as { fields: unknown[] }).fields) {
    if (!item || typeof item !== "object") continue;
    const it = item as Record<string, unknown>;
    if (
      typeof it.key !== "string" ||
      typeof it.value !== "string" ||
      typeof it.reason !== "string"
    )
      continue;
    const key = it.key.trim();
    if (!key || existing.has(key) || excluded.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, value: it.value, reason: it.reason });
    if (out.length >= max) break;
  }
  return out;
}
