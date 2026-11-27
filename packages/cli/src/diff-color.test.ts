import { describe, expect, it } from "vitest";
import { colorizeDiff } from "./diff-color.ts";

describe("colorizeDiff", () => {
  it("colors + and - lines, leaves the header alone", () => {
    const input = "Edit foo.ts\n- old line\n+ new line";
    expect(colorizeDiff(input)).toEqual([
      { text: "Edit foo.ts" },
      { text: "- old line", color: "red" },
      { text: "+ new line", color: "green" },
    ]);
  });

  it("colors the preview's own '... (N more lines)' continuation line, since it also carries the +/- prefix", () => {
    const input = "Edit foo.ts\n+ line1\n+ ... (40 more lines)";
    expect(colorizeDiff(input)).toEqual([
      { text: "Edit foo.ts" },
      { text: "+ line1", color: "green" },
      { text: "+ ... (40 more lines)", color: "green" },
    ]);
  });

  it("does not touch unrelated text", () => {
    expect(colorizeDiff("Create new.ts\n+ hello")).toEqual([
      { text: "Create new.ts" },
      { text: "+ hello", color: "green" },
    ]);
  });
});
