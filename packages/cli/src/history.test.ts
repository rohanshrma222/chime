import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendHistory, loadHistory, trimHistory } from "./history.ts";

describe("trimHistory", () => {
  it("keeps everything when under the cap", () => {
    expect(trimHistory(["a", "b"], 5)).toEqual(["a", "b"]);
  });

  it("keeps only the most recent N entries when over the cap", () => {
    expect(trimHistory(["a", "b", "c", "d"], 2)).toEqual(["c", "d"]);
  });
});

describe("loadHistory / appendHistory", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "chime-history-test-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns an empty array when no history file exists yet", async () => {
    expect(await loadHistory(dir)).toEqual([]);
  });

  it("round-trips single-line entries, oldest first", async () => {
    await appendHistory("first", dir);
    await appendHistory("second", dir);
    await appendHistory("third", dir);
    expect(await loadHistory(dir)).toEqual(["first", "second", "third"]);
  });

  it("round-trips a multi-line entry without splitting it into several entries", async () => {
    await appendHistory("```\nconst x = 1;\nconst y = 2;\n```", dir);
    await appendHistory("after", dir);
    expect(await loadHistory(dir)).toEqual(["```\nconst x = 1;\nconst y = 2;\n```", "after"]);
  });

  it("caps what's loaded to the most recent 500 entries", async () => {
    for (let i = 0; i < 510; i++) {
      await appendHistory(`line-${i}`, dir);
    }
    const loaded = await loadHistory(dir);
    expect(loaded).toHaveLength(500);
    expect(loaded[0]).toBe("line-10");
    expect(loaded.at(-1)).toBe("line-509");
  });
});
