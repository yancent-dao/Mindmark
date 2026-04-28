import type { Document } from "./document.js";

const VALID_ORIGINS = new Set(["user", "ai-pending", "ai-accepted"]);
const VALID_BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "list",
  "code",
  "quote",
  "mermaid",
]);

export function assertDocumentShape(value: unknown): asserts value is Document {
  if (!value || typeof value !== "object") throw new Error("not an object");
  const d = value as Record<string, unknown>;

  if (typeof d.id !== "string") throw new Error("id must be string");
  if (!Array.isArray(d.meta)) throw new Error("meta must be array");
  if (!Array.isArray(d.outline)) throw new Error("outline must be array");
  if (!Array.isArray(d.blocks)) throw new Error("blocks must be array");
  if (!Array.isArray(d.references)) throw new Error("references must be array");
  if (!Array.isArray(d.excludedMetaKeys))
    throw new Error("excludedMetaKeys must be array");
  if (typeof d.createdAt !== "number") throw new Error("createdAt must be number");
  if (typeof d.updatedAt !== "number") throw new Error("updatedAt must be number");

  for (const b of d.blocks as Array<Record<string, unknown>>) {
    if (typeof b.id !== "string") throw new Error("block.id must be string");
    if (!VALID_BLOCK_TYPES.has(b.type as string))
      throw new Error(`block.type invalid: ${String(b.type)}`);
    if (typeof b.content !== "string")
      throw new Error("block.content must be string");
    if (!VALID_ORIGINS.has(b.origin as string))
      throw new Error(`block.origin invalid: ${String(b.origin)}`);
    if (typeof b.sectionId !== "string")
      throw new Error("block.sectionId must be string");
  }

  for (const m of d.meta as Array<Record<string, unknown>>) {
    if (typeof m.key !== "string") throw new Error("meta.key must be string");
    if (m.label !== undefined && typeof m.label !== "string")
      throw new Error("meta.label must be string when present");
    if (typeof m.value !== "string") throw new Error("meta.value must be string");
    if (!VALID_ORIGINS.has(m.origin as string))
      throw new Error(`meta.origin invalid: ${String(m.origin)}`);
  }
}
