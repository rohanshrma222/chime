import { describe, expect, it } from "vitest";
import { emptyInputBuffer, pushLine } from "./input-buffer.ts";

describe("pushLine", () => {
  it("submits an ordinary single line immediately, trimmed", () => {
    expect(pushLine(emptyInputBuffer, "  hello  ")).toEqual({ state: emptyInputBuffer, submit: "hello" });
  });

  it("submits nothing for a blank line", () => {
    expect(pushLine(emptyInputBuffer, "   ")).toEqual({ state: emptyInputBuffer });
  });

  it("buffers between two ``` fences and submits the joined block, fences included", () => {
    let result = pushLine(emptyInputBuffer, "```");
    expect(result.submit).toBeUndefined();
    expect(result.state.openFence).toBe(true);

    result = pushLine(result.state, "const x = 1;");
    expect(result.submit).toBeUndefined();

    result = pushLine(result.state, "const y = 2;");
    expect(result.submit).toBeUndefined();

    result = pushLine(result.state, "```");
    expect(result).toEqual({ state: emptyInputBuffer, submit: "```\nconst x = 1;\nconst y = 2;\n```" });
  });

  it("toggles on a fence with a language tag, matching only the leading backticks", () => {
    let result = pushLine(emptyInputBuffer, "```ts");
    expect(result.state.openFence).toBe(true);
    result = pushLine(result.state, "const x = 1;");
    result = pushLine(result.state, "```");
    expect(result.submit).toBe("```ts\nconst x = 1;\n```");
  });

  it("continues a trailing-backslash line onto the next, then submits both without the backslash", () => {
    let result = pushLine(emptyInputBuffer, "first part\\");
    expect(result.submit).toBeUndefined();
    result = pushLine(result.state, "second part");
    expect(result).toEqual({ state: emptyInputBuffer, submit: "first part\nsecond part" });
  });

  it("does not treat a trailing backslash as continuation while already inside a fence", () => {
    let result = pushLine(emptyInputBuffer, "```");
    result = pushLine(result.state, "line with backslash\\");
    result = pushLine(result.state, "```");
    expect(result.submit).toBe("```\nline with backslash\\\n```");
  });

  it("closes on a closing fence even with leading whitespace on that line; trailing whitespace on the whole submission is trimmed", () => {
    let result = pushLine(emptyInputBuffer, "```");
    result = pushLine(result.state, "x");
    result = pushLine(result.state, "   ```   ");
    expect(result.submit).toBe("```\nx\n   ```");
  });
});
