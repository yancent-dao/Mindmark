import { fixtures } from "@mindmark/protocol/fixtures";
import { describe, expect, it } from "vitest";
import { parseDocument } from "./parseDocument.js";
import { serializeDocument } from "./serializeDocument.js";
import { stripVolatile } from "./stripVolatile.js";

describe("serialization round-trip", () => {
  it.each(Object.entries(fixtures))(
    "%s: parseDocument(serializeDocument(d)) deepEquals stripVolatile(d)",
    (_name, doc) => {
      const md = serializeDocument(doc);
      const parsed = parseDocument(md);
      expect(parsed).toEqual(stripVolatile(doc));
    },
  );

  it("ai-pending blocks are dropped on serialize", () => {
    const md = serializeDocument(fixtures.withPendingBlock);
    expect(md).not.toContain("ai-pending");
    expect(md).not.toContain("AI proposed this");
  });

  it("ai-accepted block ids appear in frontmatter list", () => {
    const md = serializeDocument(fixtures.withAcceptedBlock);
    expect(md).toMatch(/ai_accepted_block_ids:\s*\n\s*-\s*blk-3/);
  });

  it("block-id comments appear in body", () => {
    const md = serializeDocument(fixtures.minimalBlog);
    expect(md).toContain("<!-- block-id: blk-1 -->");
    expect(md).toContain("<!-- block-id: blk-2 -->");
  });

  it("excludedMetaKeys round-trip via ai_excluded_fields", () => {
    const md = serializeDocument(fixtures.excludedMeta);
    const parsed = parseDocument(md);
    expect(parsed.excludedMetaKeys).toEqual(["emotional_tone", "data_sourcing"]);
  });
});
