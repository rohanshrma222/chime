import chalk from "chalk";
import { parseMarkdown } from "./markdown.ts";
import { highlightCode } from "./highlight.ts";

function renderBlock(block: ReturnType<typeof parseMarkdown>[number]): string {
  switch (block.type) {
    case "heading":
      return chalk.bold.cyan(`${"#".repeat(block.depth)} ${block.text}`);
    case "paragraph":
      return block.text;
    case "list":
      return block.items.map((item, i) => `${block.ordered ? `${i + 1}.` : "•"} ${item}`).join("\n");
    case "blockquote":
      return chalk.dim.italic(`│ ${block.text}`);
    case "code":
      return highlightCode(block.code, block.lang);
    case "hr":
      return chalk.dim("─".repeat(40));
  }
}

/**
 * One-shot markdown rendering for non-interactive output (chime research's answer) —
 * no Ink involved, since there's no ongoing render target for a command that computes
 * one string and exits. Shares parseMarkdown() with the Ink path: one source of truth
 * for "what is this markdown," two renderers for "how do I paint it."
 */
export function renderMarkdownToAnsi(text: string, isTTY: boolean = Boolean(process.stdout.isTTY)): string {
  if (!isTTY) return text;
  return parseMarkdown(text).map(renderBlock).join("\n\n");
}
