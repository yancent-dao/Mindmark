import type { CoherenceIssue } from "@mindmark/protocol";
import {
  streamChat,
  type ChatMessage,
  type ToolDefinition,
} from "../llm/openrouter.js";

export interface CoherenceOptions {
  apiKey: string;
  model: string;
  /** Full document body (frontmatter stripped). */
  body: string;
  /** Meta fields as "key: value" lines. */
  metaSummary: string;
  /** Outline as "title — intent" lines. */
  outlineSummary: string;
  signal?: AbortSignal;
  tools?: ToolDefinition[];
}

const VALID_TYPES = new Set([
  "tone-drift",
  "argument-conflict",
  "outline-deviation",
  "meta-mismatch",
]);

/**
 * Full-document coherence check (PRD §4.7). Returns a list of issues —
 * a single LLM call against the large model is enough for MVP.
 */
export async function coherenceCheck(
  opts: CoherenceOptions,
): Promise<CoherenceIssue[]> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You audit a writing document for coherence problems.",
        "Categories:",
        "  tone-drift: a passage's tone clashes with the meta tone.",
        "  argument-conflict: two passages contradict each other.",
        "  outline-deviation: a passage doesn't match its section's stated intent.",
        "  meta-mismatch: a passage violates a stated meta requirement (audience, length, etc).",
        "",
        "Return ONLY JSON:",
        '{"issues":[{"type":"...","block_id":"unknown","message":"...","suggested_fix":"..."}]}',
        "",
        "If you genuinely find no issues, return {\"issues\":[]}. Don't fabricate problems.",
        "Be specific: quote the offending phrase in `message`. `suggested_fix` is optional.",
        "Match the user's language.",
        "If you can't identify a block id, use 'unknown'.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        "## Meta",
        opts.metaSummary || "(none)",
        "",
        "## Outline",
        opts.outlineSummary || "(none)",
        "",
        "## Body",
        opts.body,
      ].join("\n"),
    },
  ];

  let raw = "";
  for await (const tok of streamChat({
    apiKey: opts.apiKey,
    model: opts.model,
    messages,
    temperature: 0.2,
    appName: "Mindmark",
    ...(opts.signal && { signal: opts.signal }),
    ...(opts.tools && { tools: opts.tools }),
  })) {
    if (opts.signal?.aborted) return [];
    raw += tok;
  }

  return parseIssues(raw);
}

function parseIssues(raw: string): CoherenceIssue[] {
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
    !Array.isArray((parsed as { issues?: unknown }).issues)
  ) {
    return [];
  }
  const out: CoherenceIssue[] = [];
  for (const item of (parsed as { issues: unknown[] }).issues) {
    if (!item || typeof item !== "object") continue;
    const it = item as Record<string, unknown>;
    if (
      typeof it.type !== "string" ||
      !VALID_TYPES.has(it.type) ||
      typeof it.message !== "string"
    )
      continue;
    const issue: CoherenceIssue = {
      type: it.type as CoherenceIssue["type"],
      blockId: typeof it.block_id === "string" ? it.block_id : "unknown",
      message: it.message,
    };
    if (typeof it.suggested_fix === "string") issue.suggestedFix = it.suggested_fix;
    out.push(issue);
  }
  return out;
}
