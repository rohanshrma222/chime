import Anthropic from "@anthropic-ai/sdk";
import type { Message, Provider, StreamEvent, ToolDefinition } from "@chime/core";

export const ANTHROPIC_MODEL = "claude-opus-5-5";

type AnthropicMessage = Anthropic.MessageParam;
type AnthropicContentBlock = Anthropic.ContentBlockParam;

/**
 * Chime stores one "tool" message per tool result (matching how AgentLoop executes them),
 * but Anthropic's API requires every tool_result for a turn to land in a single user message —
 * sending them split across several silently trains the model to stop making parallel calls.
 * This merges adjacent tool messages into one user message with multiple tool_result blocks.
 */
export function toAnthropicMessages(messages: Message[]): AnthropicMessage[] {
  const result: AnthropicMessage[] = [];

  for (const message of messages) {
    if (message.role === "system") {
      continue; // handled separately, as Anthropic's top-level `system` field
    }

    if (message.role === "tool") {
      const block: AnthropicContentBlock = {
        type: "tool_result",
        tool_use_id: message.toolCallId ?? "",
        content: message.content,
      };
      const last = result.at(-1);
      if (last?.role === "user" && Array.isArray(last.content) && last.content.every((b) => b.type === "tool_result")) {
        last.content.push(block);
      } else {
        result.push({ role: "user", content: [block] });
      }
      continue;
    }

    if (message.role === "user") {
      result.push({ role: "user", content: message.content });
      continue;
    }

    // assistant
    if (message.toolCalls?.length) {
      const content: AnthropicContentBlock[] = [];
      if (message.content) {
        content.push({ type: "text", text: message.content });
      }
      for (const call of message.toolCalls) {
        content.push({ type: "tool_use", id: call.id, name: call.name, input: call.input });
      }
      result.push({ role: "assistant", content });
    } else {
      result.push({ role: "assistant", content: message.content });
    }
  }

  return result;
}

/**
 * Marks a cache_control breakpoint on a block, telling Anthropic to cache everything in the
 * request up to and including that block. One breakpoint on the (static, never-changing-mid-
 * conversation) system prompt caches it and the tools array that precedes it in the request as
 * one unit; one more on the last message caches the whole, ever-growing conversation history up
 * to the current turn — only the brand-new turn's tokens are billed at full price each round.
 */
const CACHE_CONTROL = { type: "ephemeral" as const };

export function withSystemCaching(system: string): Anthropic.TextBlockParam[] {
  return [{ type: "text", text: system, cache_control: CACHE_CONTROL }];
}

export function withMessageCaching(messages: AnthropicMessage[]): AnthropicMessage[] {
  if (messages.length === 0) {
    return messages;
  }
  const lastIndex = messages.length - 1;
  const lastMessage = messages[lastIndex]!;
  const content = lastMessage.content;
  // toAnthropicMessages only ever produces text/tool_use/tool_result blocks, every one of
  // which Anthropic's API accepts a cache_control breakpoint on — manipulated loosely here
  // and cast back once at the end, rather than fighting the SDK's full ContentBlockParam
  // union (most of which — redacted-thinking blocks, browser state, etc. — this file never
  // produces and isn't relevant to what's actually being built).
  const blocks: Array<Record<string, unknown>> =
    typeof content === "string" ? [{ type: "text", text: content }] : [...(content as unknown as Array<Record<string, unknown>>)];
  const blockIndex = blocks.length - 1;
  const lastBlock = blocks[blockIndex];
  if (lastBlock === undefined) {
    return messages;
  }
  blocks[blockIndex] = { ...lastBlock, cache_control: CACHE_CONTROL };
  return [...messages.slice(0, lastIndex), { ...lastMessage, content: blocks } as unknown as AnthropicMessage];
}

/** Pure parse of one raw stream event into a Chime StreamEvent, or nothing if it's a kind this provider ignores. */
export function eventFromStreamEvent(event: Anthropic.MessageStreamEvent): StreamEvent | undefined {
  if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
    return { type: "text", text: event.delta.text };
  }
  return undefined;
}

/** Pure parse of the completed response into its tool_call(s) and final usage — everything
 * that's only knowable once the whole message has arrived, not from any single delta. */
export function* eventsFromFinalMessage(finalMessage: Anthropic.Message): Generator<StreamEvent> {
  for (const block of finalMessage.content) {
    if (block.type === "tool_use") {
      yield { type: "tool_call", toolCall: { id: block.id, name: block.name, input: block.input as Record<string, unknown> } };
    }
  }

  // input_tokens is only the uncached portion — add the cache read/write tokens back in so
  // this reflects the full context size processed, not just what was billed at full price.
  // Anthropic's API reports no dollar cost directly (unlike OpenRouter's usage.cost), and a
  // hardcoded per-model price table would just drift stale, so costUsd is left undefined.
  const { usage } = finalMessage;
  yield {
    type: "usage",
    usage: {
      inputTokens: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
      outputTokens: usage.output_tokens,
    },
  };
}

export class AnthropicProvider implements Provider {
  private client: Anthropic;

  constructor(
    apiKey = process.env.ANTHROPIC_API_KEY,
    private model = ANTHROPIC_MODEL,
  ) {
    if (!apiKey) {
      throw new Error("ANTHROPIC_API_KEY is not set");
    }
    this.client = new Anthropic({ apiKey });
  }

  async *stream(messages: Message[], tools: ToolDefinition[], signal?: AbortSignal): AsyncIterable<StreamEvent> {
    const system = messages[0]?.role === "system" ? messages[0].content : undefined;

    const anthropicStream = this.client.messages.stream(
      {
        model: this.model,
        max_tokens: 64000,
        // Claude Opus 5.5 can't disable thinking outright (every effort level 400s on
        // `{type: "disabled"}`) — omitting `thinking` runs adaptive, and low effort keeps
        // it minimal, which is the documented way to get a fast, simple tool-use loop.
        output_config: { effort: "low" },
        ...(system ? { system: withSystemCaching(system) } : {}),
        ...(tools.length > 0
          ? { tools: tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema as Anthropic.Tool["input_schema"] })) }
          : {}),
        messages: withMessageCaching(toAnthropicMessages(messages)),
      },
      signal ? { signal } : undefined,
    );

    for await (const event of anthropicStream) {
      const parsed = eventFromStreamEvent(event);
      if (parsed) {
        yield parsed;
      }
    }

    yield* eventsFromFinalMessage(await anthropicStream.finalMessage());
  }
}
