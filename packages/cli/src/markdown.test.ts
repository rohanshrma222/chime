import { describe, expect, it } from "vitest";
import { parseMarkdown } from "./markdown.ts";

describe("parseMarkdown", () => {
  it("parses a heading", () => {
    expect(parseMarkdown("# Heading")).toEqual([{ type: "heading", depth: 1, text: "Heading" }]);
  });

  it("parses a plain paragraph", () => {
    expect(parseMarkdown("Just some text.")).toEqual([{ type: "paragraph", text: "Just some text." }]);
  });

  it("keeps inline emphasis as literal markdown text (documented limitation)", () => {
    expect(parseMarkdown("Some **bold** text.")).toEqual([{ type: "paragraph", text: "Some **bold** text." }]);
  });

  it("parses an unordered list into its items' text", () => {
    expect(parseMarkdown("- item 1\n- item 2")).toEqual([
      { type: "list", ordered: false, items: ["item 1", "item 2"] },
    ]);
  });

  it("parses an ordered list", () => {
    expect(parseMarkdown("1. first\n2. second")).toEqual([
      { type: "list", ordered: true, items: ["first", "second"] },
    ]);
  });

  it("parses a fenced code block with its language tag", () => {
    expect(parseMarkdown("```ts\nconst x = 1;\n```")).toEqual([{ type: "code", lang: "ts", code: "const x = 1;" }]);
  });

  it("parses a fenced code block with no language tag", () => {
    expect(parseMarkdown("```\nplain\n```")).toEqual([{ type: "code", lang: undefined, code: "plain" }]);
  });

  it("parses a blockquote", () => {
    expect(parseMarkdown("> a quote")).toEqual([{ type: "blockquote", text: "a quote" }]);
  });

  it("parses a horizontal rule", () => {
    expect(parseMarkdown("---")).toEqual([{ type: "hr" }]);
  });

  it("parses a realistic multi-block reply in document order", () => {
    const text = "# Title\n\nIntro paragraph.\n\n- a\n- b\n\n```js\nconsole.log(1);\n```\n";
    expect(parseMarkdown(text)).toEqual([
      { type: "heading", depth: 1, text: "Title" },
      { type: "paragraph", text: "Intro paragraph." },
      { type: "list", ordered: false, items: ["a", "b"] },
      { type: "code", lang: "js", code: "console.log(1);" },
    ]);
  });

  it("returns an empty array for empty input", () => {
    expect(parseMarkdown("")).toEqual([]);
  });
});
