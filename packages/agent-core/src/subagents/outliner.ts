import type { Section } from "@mindmark/protocol";
import {
  streamChat,
  type ChatMessage,
  type ToolDefinition,
} from "../llm/openrouter.js";
import { newId } from "../lib/newId.js";

export interface InitOutlineOptions {
  apiKey: string;
  model: string;
  topic: string;
  docType: string;
  audience: string;
  /** Optional skill body (custom genre instructions) injected as system prompt. */
  skillPrompt?: string;
  signal?: AbortSignal;
  tools?: ToolDefinition[];
}

export interface RefineOutlineOptions {
  apiKey: string;
  model: string;
  currentOutline: Section[];
  /** What kind of refinement? Free text, e.g. "更详细" / "合并 1 和 2 节". */
  instruction: string;
  signal?: AbortSignal;
  tools?: ToolDefinition[];
}

export interface RefineSectionOptions {
  apiKey: string;
  model: string;
  currentSection: Section;
  /** Sibling sections, summarized; helps the model preserve coherence. */
  siblings: { title: string; intent: string }[];
  instruction: string;
  signal?: AbortSignal;
  tools?: ToolDefinition[];
}

/**
 * Generate the initial document outline (PRD §4.4): sections with title,
 * intent, key points, and estimated words. Two-level (H1 + H2) per
 * ARCHITECTURE §3.1.
 */
export async function initOutline(
  opts: InitOutlineOptions,
): Promise<Section[]> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You design document outlines for the user.",
        "Output ONLY a JSON object of the shape:",
        '{"sections":[{"title":"...","intent":"...","key_points":["...","..."],"estimated_words":300}]}',
        "- 4 to 8 sections.",
        "- Each section's `intent` is ONE sentence describing what that section is for.",
        "- key_points: 2-4 short bullets.",
        "- estimated_words: integer.",
        "- Match the user's language.",
        opts.skillPrompt ? `\nGenre guidelines:\n${opts.skillPrompt}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    },
    {
      role: "user",
      content: [
        `topic: ${opts.topic}`,
        `doc_type: ${opts.docType}`,
        `audience: ${opts.audience}`,
      ].join("\n"),
    },
  ];

  let raw = "";
  for await (const tok of streamChat({
    apiKey: opts.apiKey,
    model: opts.model,
    messages,
    temperature: 0.4,
    appName: "Mindmark",
    ...(opts.signal && { signal: opts.signal }),
    ...(opts.tools && { tools: opts.tools }),
  })) {
    if (opts.signal?.aborted) return [];
    raw += tok;
  }

  return parseSections(raw);
}

/**
 * Refine the entire outline per the user's instruction. Returns a fresh
 * `Section[]` to replace the current one. Section ids are regenerated.
 */
export async function refineOutline(
  opts: RefineOutlineOptions,
): Promise<Section[]> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You revise an existing document outline per the user's instruction.",
        "Output ONLY a JSON object with the same shape as the input outline:",
        '{"sections":[{"title":"...","intent":"...","key_points":["..."],"estimated_words":300}]}',
        "- 4-10 sections.",
        "- `intent` is one sentence.",
        "- key_points: 2-4 short bullets.",
        "- Match the user's language.",
        "- Apply the instruction faithfully — if they say 'merge 1 and 2', do it.",
        "- If the instruction is vague (e.g. 'better'), use your judgment to improve clarity, ordering, and intent specificity.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        "## Current outline",
        JSON.stringify(
          {
            sections: opts.currentOutline.map((s) => ({
              title: s.title,
              intent: s.intent,
              key_points: s.keyPoints,
              ...(s.estimatedWords !== undefined && {
                estimated_words: s.estimatedWords,
              }),
            })),
          },
          null,
          2,
        ),
        "",
        "## Instruction",
        opts.instruction,
      ].join("\n"),
    },
  ];

  let raw = "";
  for await (const tok of streamChat({
    apiKey: opts.apiKey,
    model: opts.model,
    messages,
    temperature: 0.4,
    appName: "Mindmark",
    ...(opts.signal && { signal: opts.signal }),
    ...(opts.tools && { tools: opts.tools }),
  })) {
    if (opts.signal?.aborted) return [];
    raw += tok;
  }

  return parseSections(raw);
}

/**
 * Refine a single section in the context of its siblings. Returns a single
 * Section (or null if parse failed). The id is preserved by the caller.
 */
export async function refineSection(
  opts: RefineSectionOptions,
): Promise<Section | null> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You refine ONE section of a document outline per the user's instruction.",
        "Output ONLY a JSON object:",
        '{"title":"...","intent":"...","key_points":["..."],"estimated_words":300}',
        "- `intent`: one sentence.",
        "- key_points: 2-5 short bullets.",
        "- Stay coherent with the surrounding sections (don't duplicate their territory).",
        "- Match the user's language.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        "## Surrounding sections (for context — do NOT rewrite these)",
        opts.siblings.length > 0
          ? opts.siblings.map((s) => `- ${s.title}: ${s.intent}`).join("\n")
          : "(none)",
        "",
        "## Section to refine",
        JSON.stringify(
          {
            title: opts.currentSection.title,
            intent: opts.currentSection.intent,
            key_points: opts.currentSection.keyPoints,
            ...(opts.currentSection.estimatedWords !== undefined && {
              estimated_words: opts.currentSection.estimatedWords,
            }),
          },
          null,
          2,
        ),
        "",
        "## Instruction",
        opts.instruction,
      ].join("\n"),
    },
  ];

  let raw = "";
  for await (const tok of streamChat({
    apiKey: opts.apiKey,
    model: opts.model,
    messages,
    temperature: 0.4,
    appName: "Mindmark",
    ...(opts.signal && { signal: opts.signal }),
    ...(opts.tools && { tools: opts.tools }),
  })) {
    if (opts.signal?.aborted) return null;
    raw += tok;
  }
  return parseSingleSection(raw, opts.currentSection.id);
}

function parseSingleSection(raw: string, preserveId: string): Section | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const it = parsed as Record<string, unknown>;
  if (typeof it.title !== "string" || typeof it.intent !== "string")
    return null;
  const keyPoints = Array.isArray(it.key_points)
    ? (it.key_points as unknown[]).filter(
        (p): p is string => typeof p === "string",
      )
    : [];
  const section: Section = {
    id: preserveId,
    title: it.title,
    intent: it.intent,
    keyPoints,
    blockIds: [],
  };
  if (typeof it.estimated_words === "number") {
    section.estimatedWords = it.estimated_words;
  }
  return section;
}

function parseSections(raw: string): Section[] {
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
    !Array.isArray((parsed as { sections?: unknown }).sections)
  ) {
    return [];
  }
  const out: Section[] = [];
  for (const item of (parsed as { sections: unknown[] }).sections) {
    if (!item || typeof item !== "object") continue;
    const it = item as Record<string, unknown>;
    if (typeof it.title !== "string" || typeof it.intent !== "string") continue;
    const keyPoints = Array.isArray(it.key_points)
      ? (it.key_points as unknown[]).filter((p): p is string => typeof p === "string")
      : [];
    const section: Section = {
      id: newId(),
      title: it.title,
      intent: it.intent,
      keyPoints,
      blockIds: [],
    };
    if (typeof it.estimated_words === "number") {
      section.estimatedWords = it.estimated_words;
    }
    out.push(section);
  }
  return out;
}
