import type { Document } from "@mindmark/protocol";

/**
 * Strip fields that are intentionally not persisted (per ARCHITECTURE §7.1):
 * - ai-pending blocks (live only in memory + Tiptap mark)
 * - meta labels (display-only; UI re-derives from key)
 * - meta proposedBy (a transient signal, not part of the on-disk truth)
 * - block aiContext (in-memory provenance, not persisted)
 *
 * Round-trip identity holds modulo this transformation:
 *   parseDocument(serializeDocument(doc)) deepEquals stripVolatile(doc)
 */
export function stripVolatile(doc: Document): Document {
  return {
    ...doc,
    meta: doc.meta.map((m) => {
      const { label: _label, proposedBy: _proposedBy, ...rest } = m;
      return rest;
    }),
    blocks: doc.blocks
      .filter((b) => b.origin !== "ai-pending")
      .map((b) => {
        const { aiContext: _aiContext, ...rest } = b;
        return rest;
      }),
  };
}
