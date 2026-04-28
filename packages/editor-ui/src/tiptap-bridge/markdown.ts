import { marked } from "marked";
import TurndownService from "turndown";

const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
  emDelimiter: "*",
});

/** Convert raw Markdown body to HTML for Tiptap initial content. */
export function markdownToHtml(md: string): string {
  return marked.parse(md, { async: false, gfm: true }) as string;
}

/** Convert Tiptap's getHTML() output back to Markdown body. */
export function htmlToMarkdown(html: string): string {
  return turndown.turndown(html).trim();
}
