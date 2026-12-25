import { describe, expect, it } from "vitest";
import { compactTurns } from "./compaction.ts";
import { ANCHORS, anchorRange, LOOP_LINES, tokenize, type Anchor } from "./source.ts";

describe("loop.ts anchors", () => {
  it.each(Object.keys(ANCHORS) as Anchor[])("%s still exists in the real loop.ts", (anchor) => {
    expect(anchorRange(anchor)).not.toBeNull();
  });

  it("points 'sequential' at the execution loop, not some earlier for-loop", () => {
    const [first] = anchorRange("sequential")!;
    expect(LOOP_LINES[first + 1]).toContain("runPreflighted");
  });
});

describe("tokenize", () => {
  it("never loses or reorders text", () => {
    for (const line of LOOP_LINES) {
      expect(
        tokenize(line)
          .map((token) => token.text)
          .join(""),
      ).toBe(line);
    }
  });
});

describe("compactTurns", () => {
  it("folds nothing while the conversation fits", () => {
    expect(compactTurns([1000, 2000], { system: 300, summary: 200, budget: 8000 })).toEqual({ folded: 0, total: 3300 });
  });

  it("folds the oldest turns first and stays under budget", () => {
    const result = compactTurns([3000, 3000, 3000], { system: 300, summary: 200, budget: 8000 });
    expect(result).toEqual({ folded: 1, total: 6500 });
  });

  it("never folds the latest turn, even when it alone is over budget", () => {
    expect(compactTurns([1000, 9000], { system: 300, summary: 200, budget: 8000 }).folded).toBe(1);
  });
});
