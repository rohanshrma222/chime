import { beforeAll, describe, expect, it, vi } from "vitest";

// cli-highlight colors via its own internal chalk@4 instance, which auto-detects color
// support once, when it's first constructed at module-load time — *before* any test
// hook runs, since ESM imports are hoisted above everything else in a file. Setting
// FORCE_COLOR in a static top-level import would be too late. Forcing it on via
// resetModules + a dynamic import (after setting the env var) re-triggers that
// detection, which is what makes this assertion deterministic under CI/non-TTY.
let highlightCode: typeof import("./highlight.ts").highlightCode;

describe("highlightCode", () => {
  beforeAll(async () => {
    process.env.FORCE_COLOR = "1";
    vi.resetModules();
    ({ highlightCode } = await import("./highlight.ts"));
  });

  it("produces ANSI escape codes for a known language", () => {
    const result = highlightCode("const x = 1;", "typescript");
    expect(result).toContain("\x1b[");
    expect(result).toContain("1"); // content survives
  });

  it("falls back to plain code, without throwing, for an unknown language", () => {
    expect(() => highlightCode("some code", "not-a-real-language")).not.toThrow();
    expect(highlightCode("some code", "not-a-real-language")).toBe("some code");
  });

  it("auto-detects a language when none is given, without throwing", () => {
    expect(() => highlightCode("function f() { return 1; }")).not.toThrow();
  });
});
