import { describe, expect, it } from "vitest";
import { compactToBudget, estimateTokens, trimToBudget } from "./context-manager.ts";
import type { Message } from "./types.ts";
import type { Provider } from "./provider.ts";
import type { StreamEvent } from "./types.ts";

describe("estimateTokens", () => {
  it("is roughly proportional to length", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcd")).toBe(1);
    expect(estimateTokens("abcdefgh")).toBe(2);
    expect(estimateTokens("abcde")).toBe(2); // rounds up
  });
});

function user(content: string): Message {
  return { role: "user", content };
}
function assistant(content: string): Message {
  return { role: "assistant", content };
}
function toolResult(content: string): Message {
  return { role: "tool", content, toolCallId: "x" };
}

describe("trimToBudget", () => {
  it("returns everything when under budget", () => {
    const messages = [{ role: "system", content: "sys" } as Message, user("hi"), assistant("hello")];
    expect(trimToBudget(messages, 1000)).toEqual(messages);
  });

  it("drops the oldest complete turns first, always keeping the system message", () => {
    const messages: Message[] = [
      { role: "system", content: "sys" },
      user("turn1 question " + "x".repeat(100)),
      assistant("turn1 answer " + "x".repeat(100)),
      user("turn2 question " + "x".repeat(100)),
      assistant("turn2 answer " + "x".repeat(100)),
      user("turn3 question " + "x".repeat(100)),
      assistant("turn3 answer " + "x".repeat(100)),
    ];

    const trimmed = trimToBudget(messages, 60); // small enough to force dropping

    expect(trimmed[0]).toEqual(messages[0]); // system always first
    expect(trimmed.some((m) => m.content.includes("turn1"))).toBe(false);
    expect(trimmed.some((m) => m.content.includes("turn3"))).toBe(true); // most recent kept
  });

  it("never drops the single most recent turn, even if it alone exceeds budget", () => {
    const messages: Message[] = [
      { role: "system", content: "sys" },
      user("x".repeat(10_000)),
    ];
    const trimmed = trimToBudget(messages, 10);
    expect(trimmed).toEqual(messages);
  });

  it("keeps a tool-call/tool-result pair together instead of splitting a turn", () => {
    const messages: Message[] = [
      { role: "system", content: "sys" },
      user("turn1 " + "x".repeat(200)),
      { role: "assistant", content: "", toolCalls: [{ id: "1", name: "echo", input: { text: "hi" } }] },
      toolResult("echo: hi " + "x".repeat(200)),
      assistant("turn1 done"),
      user("turn2"),
      assistant("turn2 done"),
    ];

    const trimmed = trimToBudget(messages, 30);

    // either the whole turn1 (3 messages) is present or none of it is — never a partial tool pair
    const hasToolCall = trimmed.some((m) => m.toolCalls?.length);
    const hasToolResult = trimmed.some((m) => m.role === "tool");
    expect(hasToolCall).toBe(hasToolResult);
  });
});

function summarizingProvider(summary: string, usage?: StreamEvent & { type: "usage" }): { provider: Provider; calls: { count: number } } {
  const calls = { count: 0 };
  const provider: Provider = {
    async *stream() {
      calls.count += 1;
      yield { type: "text", text: summary };
      if (usage) yield usage;
    },
  };
  return { provider, calls };
}

describe("compactToBudget", () => {
  it("is a no-op — no model call, same array — when already under budget", async () => {
    const messages = [{ role: "system", content: "sys" } as Message, user("hi"), assistant("hello")];
    const { provider, calls } = summarizingProvider("should never be used");

    const result = await compactToBudget(provider, messages, 1000);

    expect(result).toEqual(messages);
    expect(calls.count).toBe(0);
  });

  it("replaces the dropped turns with one synthetic summary message, keeping the most recent turn intact", async () => {
    const messages: Message[] = [
      { role: "system", content: "sys" },
      user("turn1 question " + "x".repeat(100)),
      assistant("turn1 answer " + "x".repeat(100)),
      user("turn2 question " + "x".repeat(100)),
      assistant("turn2 answer " + "x".repeat(100)),
    ];
    const { provider, calls } = summarizingProvider("the earlier topic was X.");

    const result = await compactToBudget(provider, messages, 60);

    expect(calls.count).toBe(1);
    expect(result[0]).toEqual(messages[0]); // system still first
    expect(result.some((m) => m.content.includes("turn1"))).toBe(false); // replaced, not kept verbatim
    expect(result.some((m) => m.content.includes("turn2"))).toBe(true); // most recent turn untouched
    const summaryMessage = result[1]!;
    expect(summaryMessage.role).toBe("user"); // not "system" — see the function's own doc comment for why
    expect(summaryMessage.content).toContain("the earlier topic was X.");
    expect(summaryMessage.content).toContain("re-read it for the authoritative status");
  });

  it("never drops the single most recent turn, even if it alone exceeds budget (same invariant as trimToBudget)", async () => {
    const messages: Message[] = [{ role: "system", content: "sys" }, user("x".repeat(10_000))];
    const { provider, calls } = summarizingProvider("should never be used");

    const result = await compactToBudget(provider, messages, 10);

    expect(result).toEqual(messages);
    expect(calls.count).toBe(0);
  });

  it("reports the summarization call's own usage through the onUsage callback", async () => {
    const messages: Message[] = [
      { role: "system", content: "sys" },
      user("turn1 " + "x".repeat(200)),
      assistant("turn1 done " + "x".repeat(200)),
      user("turn2"),
    ];
    const { provider } = summarizingProvider("summary", { type: "usage", usage: { inputTokens: 50, outputTokens: 10 } });
    const seen: unknown[] = [];

    await compactToBudget(provider, messages, 30, (usage) => seen.push(usage));

    expect(seen).toEqual([{ inputTokens: 50, outputTokens: 10 }]);
  });

  it("forwards its signal into the summarization call's provider.stream", async () => {
    const messages: Message[] = [
      { role: "system", content: "sys" },
      user("turn1 " + "x".repeat(200)),
      assistant("turn1 done " + "x".repeat(200)),
      user("turn2"),
    ];
    const controller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const provider: Provider = {
      async *stream(_messages, _tools, signal) {
        seenSignal = signal;
        yield { type: "text", text: "summary" };
      },
    };

    await compactToBudget(provider, messages, 30, undefined, controller.signal);

    expect(seenSignal).toBe(controller.signal);
  });
});
