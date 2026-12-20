import { describe, expect, it } from "vitest";
import { formatHelp, formatSessionList, formatStatus, resolveLocalCommand } from "./local-commands.ts";

const status = {
  cwd: "D:/projects/chime",
  model: "openrouter/free",
  sessionId: "abc123",
  usage: { inputTokens: 0, outputTokens: 0 },
};

describe("formatHelp", () => {
  it("lists every known slash command and the Ctrl+J hint", () => {
    const text = formatHelp();
    expect(text).toContain("/help");
    expect(text).toContain("/clear");
    expect(text).toContain("/sessions");
    expect(text).toContain("/status");
    expect(text).toContain("/exit");
    expect(text).toContain("Ctrl+J");
  });
});

describe("formatStatus", () => {
  it("includes cwd, model, and session id", () => {
    const text = formatStatus(status);
    expect(text).toContain(status.cwd);
    expect(text).toContain(status.model);
    expect(text).toContain(status.sessionId);
  });

  it("includes token usage, and a dollar cost only when the provider reported one", () => {
    expect(formatStatus(status)).toContain("0 in / 0 out");
    expect(formatStatus(status)).not.toContain("$");

    const withCost = { ...status, usage: { inputTokens: 100, outputTokens: 20, costUsd: 0.0012 } };
    const text = formatStatus(withCost);
    expect(text).toContain("100 in / 20 out");
    expect(text).toContain("$0.0012");
  });
});

describe("formatSessionList", () => {
  it("reports no saved sessions when the list is empty", () => {
    expect(formatSessionList([])).toBe("No saved sessions.");
  });

  it("formats each session's id, message count, cwd, and update time", () => {
    const text = formatSessionList([
      {
        id: "s1",
        messageCount: 3,
        cwd: "D:/a",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    expect(text).toContain("s1");
    expect(text).toContain("3 msgs");
    expect(text).toContain("D:/a");
    expect(text).toContain("2026-01-01T00:00:00.000Z");
  });
});

describe("resolveLocalCommand", () => {
  it("returns clear for /clear", async () => {
    expect(await resolveLocalCommand("/clear", status)).toEqual({ kind: "clear" });
  });

  it("returns text for /help", async () => {
    const result = await resolveLocalCommand("/help", status);
    expect(result.kind).toBe("text");
  });

  it("returns text for /status", async () => {
    const result = await resolveLocalCommand("/status", status);
    expect(result.kind).toBe("text");
  });

  it("returns none for ordinary chat text, including text that merely starts with a slash command", async () => {
    expect(await resolveLocalCommand("hello", status)).toEqual({ kind: "none" });
    expect(await resolveLocalCommand("/help me debug this", status)).toEqual({ kind: "none" });
  });

  it("trims surrounding whitespace before matching", async () => {
    expect(await resolveLocalCommand("  /clear  ", status)).toEqual({ kind: "clear" });
  });
});
