import { describe, expect, it } from "vitest";
import type { ChatStreamChunk } from "@openrouter/sdk/models";
import { finalizeToolCalls, parseChunk, type PendingToolCall } from "./openrouter.ts";

function chunk(partial: {
  content?: string | null;
  toolCalls?: ChatStreamChunk["choices"][number]["delta"]["toolCalls"];
  usage?: ChatStreamChunk["usage"];
}): ChatStreamChunk {
  return {
    choices: [{ delta: { content: partial.content, toolCalls: partial.toolCalls }, finishReason: null, index: 0 }],
    usage: partial.usage,
  } as ChatStreamChunk;
}

describe("parseChunk", () => {
  it("yields a text event for a content delta", () => {
    expect([...parseChunk(chunk({ content: "hi" }), new Map())]).toEqual([{ type: "text", text: "hi" }]);
  });

  it("yields nothing for a chunk with no content, usage, or tool calls", () => {
    expect([...parseChunk(chunk({}), new Map())]).toEqual([]);
  });

  it("yields a usage event, defaulting a null cost to undefined", () => {
    const events = [
      ...parseChunk(chunk({ usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15, cost: null } }), new Map()),
    ];
    expect(events).toEqual([{ type: "usage", usage: { inputTokens: 10, outputTokens: 5, costUsd: undefined } }]);
  });

  it("accumulates a tool call's name and arguments across multiple chunks by index", () => {
    const pending = new Map<number, PendingToolCall>();

    [...parseChunk(chunk({ toolCalls: [{ index: 0, id: "call-1", function: { name: "echo", arguments: "{\"te" } }] }), pending)];
    [...parseChunk(chunk({ toolCalls: [{ index: 0, function: { arguments: "xt\":\"hi\"}" } }] }), pending)];

    expect(pending.get(0)).toEqual({ id: "call-1", name: "echo", arguments: '{"text":"hi"}' });
  });

  it("keeps separate tool calls in the same round apart by index", () => {
    const pending = new Map<number, PendingToolCall>();

    [
      ...parseChunk(
        chunk({
          toolCalls: [
            { index: 0, id: "call-1", function: { name: "a", arguments: "{}" } },
            { index: 1, id: "call-2", function: { name: "b", arguments: "{}" } },
          ],
        }),
        pending,
      ),
    ];

    expect(pending.get(0)).toEqual({ id: "call-1", name: "a", arguments: "{}" });
    expect(pending.get(1)).toEqual({ id: "call-2", name: "b", arguments: "{}" });
  });
});

describe("finalizeToolCalls", () => {
  it("turns each pending tool call into a tool_call event with its arguments parsed as JSON", () => {
    const pending = new Map<number, PendingToolCall>([[0, { id: "call-1", name: "echo", arguments: '{"text":"hi"}' }]]);

    expect([...finalizeToolCalls(pending)]).toEqual([
      { type: "tool_call", toolCall: { id: "call-1", name: "echo", input: { text: "hi" } } },
    ]);
  });

  it("reports a parse error instead of throwing when the accumulated arguments aren't valid JSON", () => {
    const pending = new Map<number, PendingToolCall>([[0, { id: "call-1", name: "echo", arguments: "{not json" }]]);

    const [event] = [...finalizeToolCalls(pending)];
    expect(event?.type).toBe("tool_call");
    expect((event as { toolCall: { parseError?: string } }).toolCall.parseError).toBeDefined();
  });

  it("yields nothing when no tool calls were pending", () => {
    expect([...finalizeToolCalls(new Map())]).toEqual([]);
  });
});
