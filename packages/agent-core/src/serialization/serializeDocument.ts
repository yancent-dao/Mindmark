import type { Document } from "@mindmark/protocol";
import yaml from "js-yaml";

/**
 * Serialize a Document to a Markdown file (frontmatter + body).
 *
 * Persistence rules (ARCHITECTURE §7.1):
 *   - ai-pending blocks are dropped
 *   - ai-accepted block ids are listed in frontmatter `ai_accepted_block_ids`
 *   - each persisted block is preceded by `<!-- block-id: xxx -->` line comment
 *   - meta fields are flattened: `key: value`
 *   - labels / proposedBy / aiContext are not persisted (they are UI-only)
 */
export function serializeDocument(doc: Document): string {
  const acceptedBlockIds = doc.blocks
    .filter((b) => b.origin === "ai-accepted")
    .map((b) => b.id);

  const persistedMeta = doc.meta.filter((m) => m.origin !== "ai-pending");
  const acceptedMetaKeys = persistedMeta
    .filter((m) => m.origin === "ai-accepted")
    .map((m) => m.key);

  const frontmatter: Record<string, unknown> = {
    id: doc.id,
  };
  for (const m of persistedMeta) {
    frontmatter[m.key] = m.value;
  }
  frontmatter.ai_accepted_meta_keys = acceptedMetaKeys;
  frontmatter.ai_accepted_block_ids = acceptedBlockIds;
  frontmatter.ai_excluded_fields = doc.excludedMetaKeys;
  frontmatter.created_at = doc.createdAt;
  frontmatter.updated_at = doc.updatedAt;

  if (doc.outline.length > 0) {
    frontmatter.outline = doc.outline.map((s) => {
      const out: Record<string, unknown> = {
        title: s.title,
        intent: s.intent,
        key_points: s.keyPoints,
      };
      if (s.estimatedWords !== undefined) out.estimated_words = s.estimatedWords;
      return out;
    });
  }

  const yamlBody = yaml.dump(frontmatter, {
    sortKeys: false,
    lineWidth: -1,
    noRefs: true,
  });

  const persistedBlocks = doc.blocks.filter((b) => b.origin !== "ai-pending");
  const body = persistedBlocks
    .map((b) => `<!-- block-id: ${b.id} -->\n${b.content.trimEnd()}`)
    .join("\n\n");

  return `---\n${yamlBody}---\n\n${body}${body ? "\n" : ""}`;
}
