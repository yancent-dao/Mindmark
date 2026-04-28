import { describe, expect, it } from "vitest";
import { stripInlineMarkdown } from "./markdown-strip.js";

describe("stripInlineMarkdown", () => {
  it("removes heading markers", () => {
    expect(stripInlineMarkdown("## Hello")).toBe("Hello");
    expect(stripInlineMarkdown("###### Deep")).toBe("Deep");
  });

  it("removes bullets and numbered markers", () => {
    expect(stripInlineMarkdown("- item")).toBe("item");
    expect(stripInlineMarkdown("* item")).toBe("item");
    expect(stripInlineMarkdown("1. item")).toBe("item");
  });

  it("strips bold and italic but keeps content", () => {
    expect(stripInlineMarkdown("This is **bold** text")).toBe(
      "This is bold text",
    );
    expect(stripInlineMarkdown("Use *emphasis* here")).toBe("Use emphasis here");
    expect(stripInlineMarkdown("__also bold__")).toBe("also bold");
  });

  it("preserves prose with no markers", () => {
    expect(stripInlineMarkdown("Just normal text.")).toBe("Just normal text.");
  });

  it("strips inline code backticks", () => {
    expect(stripInlineMarkdown("Use `npm install` to begin.")).toBe(
      "Use npm install to begin.",
    );
  });

  it("strips link wrapper, keeps label", () => {
    expect(stripInlineMarkdown("see [the docs](https://example.com)")).toBe(
      "see the docs",
    );
  });

  it("removes block-quote markers", () => {
    expect(stripInlineMarkdown("> quoted\n> more")).toBe("quoted\nmore");
  });

  it("removes horizontal rules", () => {
    expect(stripInlineMarkdown("text\n---\nmore")).toBe("text\n\nmore");
  });
});
