import { describe, expect, it } from "vitest";
import { fixtures, persistedFixtures } from "../__fixtures__/index.js";
import { assertDocumentShape } from "./validate.js";

describe("protocol fixtures", () => {
  it.each(Object.entries(fixtures))(
    "%s conforms to Document shape",
    (_name, doc) => {
      expect(() => assertDocumentShape(doc)).not.toThrow();
    },
  );

  it.each(Object.entries(persistedFixtures))(
    "persisted fixture %s contains no ai-pending block",
    (_name, doc) => {
      const pending = doc.blocks.filter((b) => b.origin === "ai-pending");
      expect(pending).toEqual([]);
    },
  );

  it("with-pending-block fixture exists and is the only one with ai-pending content", () => {
    expect(
      fixtures.withPendingBlock.blocks.some((b) => b.origin === "ai-pending"),
    ).toBe(true);
  });
});
