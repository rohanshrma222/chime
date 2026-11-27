import { Text } from "ink";
import { parseMarkdown } from "../markdown.ts";
import { renderBlocksToInk } from "./markdown-ink.tsx";

/**
 * While a round is still streaming, show the cheapest possible growing raw text — no
 * parsing, no re-render cost per chunk. Once settled, replace it with a full markdown
 * render. See the UI plan's "Streaming vs. settled markdown" decision for why: re-
 * parsing on every streamed chunk is O(n^2) over a long reply and visibly flickers.
 */
export function MessageView({ text, settled }: { text: string; settled: boolean }) {
  if (!settled) {
    return <Text>{text || " "}</Text>;
  }
  return <>{renderBlocksToInk(parseMarkdown(text))}</>;
}
