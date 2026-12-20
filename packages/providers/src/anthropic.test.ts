import { describe, expect, it } from "vitest";
import type { Message } from "@chime/core";
import { toAnthropicMessages } from "./anthropic.ts";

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
