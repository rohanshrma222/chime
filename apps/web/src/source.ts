// The page shows the real file, not a copy, so it can't drift from what Chime actually runs.
import loopSource from "../../../packages/core/src/loop.ts?raw";

export const LOOP_LINES: string[] = loopSource.replace(/\r\n/g, "\n").trimEnd().split("\n");

/**
 * Steps point at code by its text rather than a line number, so editing loop.ts moves the
 * highlight along with it. source.test.ts fails if one of these stops matching.
 */
export const ANCHORS = {
  user: ['this.messages.push({ role: "user"', 1],
  budget: ["const context = this.options.compact", 9],
  stream: ["for await (const event of this.provider.stream(", 1],
  text: ['if (event.type === "text")', 3],
  collect: ["toolCalls.push(event.toolCall)", 1],
  announce: ["this.options.onToolCall?.(call)", 1],
  parallel: ["outputs = await Promise.all(", 1],
  sequential: ["for (const call of toolCalls) {", 3],
  results: ["toolCalls.forEach((call, i) =>", 3],
  confirm: ["const outcome = await this.options.confirm(", 1],
  aborted: ['if (outcome === "aborted")', 3],
  denied: ['if (outcome === "denied")', 3],
  execute: ["return await pre.tool.execute(", 1],
  done: ["if (toolCalls.length === 0)", 3],
} as const satisfies Record<string, readonly [string, number]>;

export type Anchor = keyof typeof ANCHORS;

/** Zero-based [first, last] line for an anchor, or null if loop.ts no longer contains it. */
export function anchorRange(anchor: Anchor): [number, number] | null {
  const [text, count] = ANCHORS[anchor];
  const first = LOOP_LINES.findIndex((line) => line.includes(text));
  return first === -1 ? null : [first, first + count - 1];
}

export interface Token {
  kind: "comment" | "string" | "keyword" | "plain";
  text: string;
}

const TOKEN =
  /(\/\/.*$|\/\*.*$|^\s*\*.*$)|("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|\b(import|export|from|type|interface|class|const|let|for|of|if|else|return|await|async|new|throw|try|catch|private|function|this|true|false|undefined|instanceof)\b/g;

export function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const match of line.matchAll(TOKEN)) {
    if (match.index > last) tokens.push({ kind: "plain", text: line.slice(last, match.index) });
    tokens.push({ kind: match[1] ? "comment" : match[2] ? "string" : "keyword", text: match[0] });
    last = match.index + match[0].length;
  }
  if (last < line.length) tokens.push({ kind: "plain", text: line.slice(last) });
  return tokens;
}
