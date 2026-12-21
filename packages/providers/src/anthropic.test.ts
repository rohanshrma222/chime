import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { Message } from "@chime/core";
import { eventFromStreamEvent, eventsFromFinalMessage, toAnthropicMessages, withMessageCaching, withSystemCaching } from "./anthropic.ts";

describe("toAnthropicMessages", () => {
  it("drops the system message — Anthropic sends it via the top-level `system` field instead", () => {
    const messages: Message[] = [
      { role: "system", content: "sys" },
      { role: "user", content: "hi" },
    ];
    expect(toAnthropicMessages(messages)).toEqual([{ role: "user", content: "hi" }]);
  });

  it("keeps a plain assistant reply as a string, not a content-block array", () => {
    const messages: Message[] = [{ role: "assistant", content: "Hello!" }];
    expect(toAnthropicMessages(messages)).toEqual([{ role: "assistant", content: "Hello!" }]);
  });

  it("renders an assistant tool call as text + tool_use content blocks", () => {
    const messages: Message[] = [
      {
        role: "assistant",
        content: "Let me check.",
        toolCalls: [{ id: "call-1", name: "echo", input: { text: "hi" } }],
      },
    ];
    expect(toAnthropicMessages(messages)).toEqual([
      {
        role: "assistant",
        content: [
          { type: "text", text: "Let me check." },
          { type: "tool_use", id: "call-1", name: "echo", input: { text: "hi" } },
        ],
      },
    ]);
  });

  it("omits the text block when an assistant tool call has no accompanying text", () => {
    const messages: Message[] = [
      { role: "assistant", content: "", toolCalls: [{ id: "call-1", name: "echo", input: {} }] },
    ];
    expect(toAnthropicMessages(messages)).toEqual([
      { role: "assistant", content: [{ type: "tool_use", id: "call-1", name: "echo", input: {} }] },
    ]);
  });

  it("merges multiple consecutive tool-result messages into a single user message", () => {
    const messages: Message[] = [
      { role: "tool", content: "done:a", toolCallId: "call-a" },
      { role: "tool", content: "done:b", toolCallId: "call-b" },
    ];
    expect(toAnthropicMessages(messages)).toEqual([
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "call-a", content: "done:a" },
          { type: "tool_result", tool_use_id: "call-b", content: "done:b" },
        ],
      },
    ]);
  });

  it("does not merge tool results across an intervening user message", () => {
    const messages: Message[] = [
      { role: "tool", content: "done:a", toolCallId: "call-a" },
      { role: "user", content: "thanks" },
      { role: "tool", content: "done:b", toolCallId: "call-b" },
    ];
    expect(toAnthropicMessages(messages)).toEqual([
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call-a", content: "done:a" }] },
      { role: "user", content: "thanks" },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call-b", content: "done:b" }] },
    ]);
  });
});

describe("withSystemCaching", () => {
  it("wraps the system prompt in a single cached text block", () => {
    expect(withSystemCaching("be helpful")).toEqual([
      { type: "text", text: "be helpful", cache_control: { type: "ephemeral" } },
    ]);
  });
});

describe("withMessageCaching", () => {
  it("adds a cache breakpoint to a plain string message by converting it to a text block", () => {
    const messages = toAnthropicMessages([{ role: "user", content: "hi" }]);

    expect(withMessageCaching(messages)).toEqual([
      { role: "user", content: [{ type: "text", text: "hi", cache_control: { type: "ephemeral" } }] },
    ]);
  });

  it("adds the breakpoint to the last block of an already-block-array message, leaving earlier blocks untouched", () => {
    const messages = toAnthropicMessages([
      { role: "assistant", content: "Let me check.", toolCalls: [{ id: "call-1", name: "echo", input: { text: "hi" } }] },
    ]);

    expect(withMessageCaching(messages)).toEqual([
      {
        role: "assistant",
        content: [
          { type: "text", text: "Let me check." },
          { type: "tool_use", id: "call-1", name: "echo", input: { text: "hi" }, cache_control: { type: "ephemeral" } },
        ],
      },
    ]);
  });

  it("only touches the last message, leaving every earlier message exactly as it was", () => {
    const messages = toAnthropicMessages([
      { role: "user", content: "first" },
      { role: "assistant", content: "second" },
    ]);

    expect(withMessageCaching(messages)).toEqual([
      { role: "user", content: "first" },
      { role: "assistant", content: [{ type: "text", text: "second", cache_control: { type: "ephemeral" } }] },
    ]);
  });

  it("returns an empty array as-is", () => {
    expect(withMessageCaching([])).toEqual([]);
  });
});

describe("eventFromStreamEvent", () => {
  it("turns a text_delta content_block_delta into a text StreamEvent", () => {
    const event = {
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text: "hi" },
    } as Anthropic.MessageStreamEvent;

    expect(eventFromStreamEvent(event)).toEqual({ type: "text", text: "hi" });
  });

  it("ignores every other stream event kind", () => {
    const events = [
      { type: "message_start" },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: "{}" } },
      { type: "content_block_stop", index: 0 },
      { type: "message_stop" },
    ] as Anthropic.MessageStreamEvent[];

    for (const event of events) {
      expect(eventFromStreamEvent(event)).toBeUndefined();
    }
  });
});

describe("eventsFromFinalMessage", () => {
  function finalMessage(content: unknown[], usage: Partial<Anthropic.Usage> = {}): Anthropic.Message {
    return {
      content,
      usage: { input_tokens: 10, output_tokens: 5, ...usage },
    } as Anthropic.Message;
  }

  it("yields a tool_call event per tool_use block, then a usage event", () => {
    const message = finalMessage([
      { type: "text", text: "Let me check.", citations: [] },
      { type: "tool_use", id: "call-1", name: "echo", input: { text: "hi" } },
    ]);

    expect([...eventsFromFinalMessage(message)]).toEqual([
      { type: "tool_call", toolCall: { id: "call-1", name: "echo", input: { text: "hi" } } },
      { type: "usage", usage: { inputTokens: 10, outputTokens: 5 } },
    ]);
  });

  it("yields only the usage event when there are no tool_use blocks", () => {
    const message = finalMessage([{ type: "text", text: "Hello!", citations: [] }]);

    expect([...eventsFromFinalMessage(message)]).toEqual([{ type: "usage", usage: { inputTokens: 10, outputTokens: 5 } }]);
  });

  it("folds cache creation and cache read tokens into inputTokens, since both were real context processed", () => {
    const message = finalMessage([], { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 200 });

    expect([...eventsFromFinalMessage(message)]).toEqual([{ type: "usage", usage: { inputTokens: 310, outputTokens: 5 } }]);
  });

  it("never reports a dollar cost — Anthropic's API doesn't provide one", () => {
    const message = finalMessage([]);
    const [usageEvent] = [...eventsFromFinalMessage(message)];

    expect(usageEvent).toMatchObject({ type: "usage" });
    expect((usageEvent as { usage: { costUsd?: number } }).usage.costUsd).toBeUndefined();
  });
});
