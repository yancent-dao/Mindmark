/**
 * Strip common Markdown markers from text the user is supposed to see as
 * plain prose. Intended for `continueWriting` and `ghostWrite` outputs,
 * where the AI is told "no markdown" but sometimes slips.
 *
 * Rewrite mode preserves markdown intentionally (the user might have selected
 * a heading or list), so don't run this on rewrite output.
 */
export function stripInlineMarkdown(text: string): string {
  return (
    text
      // Heading markers at line start: `# `, `## `, ... up to 6
      .replace(/^#{1,6}\s+/gm, "")
      // Horizontal rules
      .replace(/^-{3,}\s*$/gm, "")
      .replace(/^\*{3,}\s*$/gm, "")
      // Bullet markers at line start
      .replace(/^[-*+]\s+/gm, "")
      // Numbered list markers at line start
      .replace(/^\d+\.\s+/gm, "")
      // Block-quote markers
      .replace(/^>\s?/gm, "")
      // Bold / italic — keep the inner text
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/__(.+?)__/g, "$1")
      .replace(/(?<!\*)\*(?!\*)([^*\n]+?)(?<!\*)\*(?!\*)/g, "$1")
      .replace(/(?<!_)_(?!_)([^_\n]+?)(?<!_)_(?!_)/g, "$1")
      // Inline code
      .replace(/`([^`]+)`/g, "$1")
      // Links: [text](url) → text
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
  );
}
