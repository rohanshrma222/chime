import { Box, Text } from "ink";
import type { MarkdownBlock } from "../markdown.ts";
import { highlightCode } from "../highlight.ts";

/**
 * Maps parsed markdown blocks to real Ink elements (Box/Text with Ink's own color/
 * border props) rather than feeding a whole-document ANSI string (e.g. from
 * marked-terminal) into a single <Text> — see the UI plan's "Markdown-in-Ink safety"
 * decision for why that would mean two layout engines fighting over the same
 * measurements. The one deliberate exception is a code block's own highlighted
 * content, which IS a single already-colored leaf string inside one <Text> — that's
 * the safe, standard Ink pattern (its width/wrap measurement is ANSI-aware).
 */
export function renderBlocksToInk(blocks: MarkdownBlock[]) {
  return (
    <>
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading":
            return (
              <Text key={i} bold color="cyan">
                {"#".repeat(block.depth)} {block.text}
              </Text>
            );
          case "paragraph":
            return <Text key={i}>{block.text}</Text>;
          case "list":
            return (
              <Box key={i} flexDirection="column">
                {block.items.map((item, j) => (
                  <Text key={j}>
                    {block.ordered ? `${j + 1}.` : "•"} {item}
                  </Text>
                ))}
              </Box>
            );
          case "blockquote":
            return (
              <Text key={i} dimColor italic>
                │ {block.text}
              </Text>
            );
          case "code":
            return (
              <Box key={i} flexDirection="column" borderStyle="round" borderColor="gray" paddingX={1}>
                <Text>{highlightCode(block.code, block.lang)}</Text>
              </Box>
            );
          case "hr":
            return (
              <Text key={i} dimColor>
                {"─".repeat(40)}
              </Text>
            );
        }
      })}
    </>
  );
}
