import type {
  Block,
  BlockType,
  Document,
  MetaField,
  Origin,
  Section,
} from "@mindmark/protocol";
import yaml from "js-yaml";
import type { Root, RootContent } from "mdast";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import { newId } from "../lib/newId.js";

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

function splitFrontmatter(md: string): {
  data: Record<string, unknown>;
  content: string;
} {
  const match = md.match(FRONTMATTER_RE);
  if (!match) return { data: {}, content: md };
  const [, yamlText, body] = match;
  const parsed = yaml.load(yamlText ?? "") as Record<string, unknown> | null;
  return { data: parsed ?? {}, content: body ?? "" };
}

const RESERVED_KEYS = new Set([
  "id",
  "ai_accepted_meta_keys",
  "ai_accepted_block_ids",
  "ai_excluded_fields",
  "created_at",
  "updated_at",
  "outline",
]);

const BLOCK_ID_COMMENT = /^<!--\s*block-id:\s*(\S+)\s*-->$/;

const processor = unified()
  .use(remarkParse)
  .use(remarkStringify, {
    bullet: "-",
    listItemIndent: "one",
    fences: true,
    rule: "-",
  });

function nodeToMarkdown(node: RootContent): string {
  return processor
    .stringify({ type: "root", children: [node] } as Root)
    .trimEnd();
}

function mapBlockType(astType: string, lang?: string | null): BlockType {
  if (astType === "code" && lang === "mermaid") return "mermaid";
  if (astType === "blockquote") return "quote";
  if (astType === "paragraph") return "paragraph";
  if (astType === "heading") return "heading";
  if (astType === "list") return "list";
  if (astType === "code") return "code";
  return "paragraph";
}

/**
 * Parse a Markdown file (frontmatter + body) back to a Document.
 * Inverse of serializeDocument modulo stripVolatile (see stripVolatile.ts).
 */
export function parseDocument(md: string): Document {
  const parsed = splitFrontmatter(md);
  const data = parsed.data;

  const acceptedBlockIds = new Set(
    (data.ai_accepted_block_ids as string[] | undefined) ?? [],
  );
  const acceptedMetaKeys = new Set(
    (data.ai_accepted_meta_keys as string[] | undefined) ?? [],
  );

  const meta: MetaField[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (RESERVED_KEYS.has(key)) continue;
    const origin: Origin = acceptedMetaKeys.has(key) ? "ai-accepted" : "user";
    meta.push({ key, value: String(value), origin });
  }

  const tree = processor.parse(parsed.content) as Root;
  const blocks: Block[] = [];
  let pendingId: string | undefined;

  for (const node of tree.children) {
    if (node.type === "html") {
      const m = node.value.match(BLOCK_ID_COMMENT);
      if (m) {
        pendingId = m[1];
        continue;
      }
    }
    const id = pendingId ?? newId();
    pendingId = undefined;

    const lang = node.type === "code" ? node.lang : null;
    const type = mapBlockType(node.type, lang);
    const origin: Origin = acceptedBlockIds.has(id) ? "ai-accepted" : "user";

    blocks.push({
      id,
      type,
      content: nodeToMarkdown(node),
      origin,
      sectionId: "default",
    });
  }

  const outline = parseOutline(data.outline);

  return {
    id: (data.id as string | undefined) ?? newId(),
    meta,
    outline,
    blocks,
    references: [],
    excludedMetaKeys: (data.ai_excluded_fields as string[] | undefined) ?? [],
    createdAt:
      (data.created_at as number | undefined) ?? Date.now(),
    updatedAt:
      (data.updated_at as number | undefined) ?? Date.now(),
  };
}

function parseOutline(raw: unknown): Section[] {
  if (!Array.isArray(raw)) return [];
  const out: Section[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const it = item as Record<string, unknown>;
    if (typeof it.title !== "string" || typeof it.intent !== "string") continue;
    const keyPoints = Array.isArray(it.key_points)
      ? (it.key_points as unknown[]).filter(
          (p): p is string => typeof p === "string",
        )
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
