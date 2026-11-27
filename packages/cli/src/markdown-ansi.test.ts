import { beforeAll, describe, expect, it, vi } from "vitest";

let renderMarkdownToAnsi: typeof import("./markdown-ansi.ts").renderMarkdownToAnsi;

describe("renderMarkdownToAnsi", () => {
  beforeAll(async () => {
    // Same reasoning as highlight.test.ts: force color on via a fresh module load,
    // after setting the env var, rather than relying on it being read lazily per call.
    process.env.FORCE_COLOR = "1";
    vi.resetModules();
    ({ renderMarkdownToAnsi } = await import("./markdown-ansi.ts"));
  });

  it("passes text through completely unchanged when not a TTY", () => {
    const text = "# Heading\n\n**bold** and `code`";
    expect(renderMarkdownToAnsi(text, false)).toBe(text);
  });

  it("renders a heading with ANSI styling and keeps the text", () => {
    const rendered = renderMarkdownToAnsi("# Heading", true);
    expect(rendered).toContain("\x1b[");
    expect(rendered).toContain("Heading");
  });

  it("renders a plain paragraph unchanged (no markdown to style)", () => {
    expect(renderMarkdownToAnsi("Just text.", true)).toBe("Just text.");
  });

  it("renders list items with bullets", () => {
    expect(renderMarkdownToAnsi("- a\n- b", true)).toBe("• a\n• b");
  });

  it("renders an ordered list with numbers", () => {
    expect(renderMarkdownToAnsi("1. a\n2. b", true)).toBe("1. a\n2. b");
  });

  it("renders a code block's content through syntax highlighting", () => {
    const rendered = renderMarkdownToAnsi("```js\nconst x = 1;\n```", true);
    expect(rendered).toContain("x");
    expect(rendered).toContain("1");
  });

  it("renders multiple blocks separated by blank lines", () => {
    const rendered = renderMarkdownToAnsi("# Title\n\nBody text.", true);
    const [heading, body] = rendered.split("\n\n");
    expect(heading).toContain("Title");
    expect(body).toBe("Body text.");
  });
});
