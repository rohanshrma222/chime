import { marked } from "marked";
import type { MarkedToken } from "marked";

export type MarkdownBlock =
  | { type: "heading"; depth: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "blockquote"; text: string }
  | { type: "code"; lang?: string; code: string }
  | { type: "hr" };

/**
 * Reduces marked's own lexer tokens (which carry marked-internal shapes/fields we don't
 * want every caller coupled to) into a small, stable block union. Both the Ink renderer
 * and the plain-ANSI renderer (used by `chime research`) consume this same shape — one
 * source of truth for "what is this markdown," two renderers for "how do I paint it."
 *
 * Only block-level structure is modeled. Inline emphasis (**bold**, `code` inside a
 * paragraph) stays as literal markdown text in `.text` — a documented limitation, not an
 * oversight; see the UI plan's "Known limitations."
 */
export function parseMarkdown(text: string): MarkdownBlock[] {
  const tokens = marked.lexer(text);
  const blocks: MarkdownBlock[] = [];

  for (const token of tokens as MarkedToken[]) {
    switch (token.type) {
      case "heading":
        blocks.push({ type: "heading", depth: token.depth, text: token.text });
        break;
      case "paragraph":
        blocks.push({ type: "paragraph", text: token.text });
        break;
      case "list":
        blocks.push({
          type: "list",
          ordered: token.ordered,
          items: token.items.map((item) => item.text),
        });
        break;
      case "blockquote":
        blocks.push({ type: "blockquote", text: token.text });
        break;
      case "code":
        blocks.push({ type: "code", lang: token.lang || undefined, code: token.text });
        break;
      case "hr":
        blocks.push({ type: "hr" });
        break;
      case "space":
        break; // blank-line separators between blocks — not meaningful content
      default:
        // Anything not explicitly modeled (tables, html, def, etc.) is shown as its
        // own raw text rather than silently dropped.
        if ("raw" in token && typeof token.raw === "string" && token.raw.trim() !== "") {
          blocks.push({ type: "paragraph", text: token.raw.trim() });
        }
    }
  }

  return blocks;
}
