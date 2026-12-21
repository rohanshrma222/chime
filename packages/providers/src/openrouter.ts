import { OpenRouter } from "@openrouter/sdk";
import type { EventStream } from "@openrouter/sdk/lib/event-streams.js";
import type { ChatMessages, ChatStreamChunk } from "@openrouter/sdk/models";
import type { Message, Provider, StreamEvent, ToolDefinition } from "@chime/core";

// OpenRouter's Free Models Router — picks a free, tool-capable model per request
// rather than naming one fixed model, so a single provider being deprecated/removed
// (as cohere/north-mini-code:free was) doesn't break this app outright. Verified live
// (both streaming and non-streaming) to route to a genuinely tool-call-capable model
// and to return the same chunked tool_calls delta shape this provider already parses.
export const MODEL = "openrouter/free";

export interface PendingToolCall {
  id: string;
  name: string;
  arguments: string;
}

function toChatMessage(message: Message): ChatMessages {
  switch (message.role) {
    case "system":
      return { role: "system", content: message.content };
    case "user":
      return { role: "user", content: message.content };
    case "assistant":
      return {
        role: "assistant",
        content: message.content,
        ...(message.toolCalls?.length
          ? {
              toolCalls: message.toolCalls.map((call) => ({
                id: call.id,
                type: "function" as const,
                function: { name: call.name, arguments: JSON.stringify(call.input) },
              })),
            }
          : {}),
      };
    case "tool":
      return { role: "tool", content: message.content, toolCallId: message.toolCallId ?? "" };
  }
}

function parseArguments(text: string): { input: Record<string, unknown>; parseError?: string } {
  if (text === "") {
    return { input: {} };
  }
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return { input: value as Record<string, unknown> };
    }
    return { input: {}, parseError: "the arguments must be a JSON object" };
  } catch (error) {
    return { input: {}, parseError: error instanceof Error ? error.message : String(error) };
  }
}

/** Pure parse of one stream chunk into its events, mutating `pending`'s accumulating tool-call
 * deltas in place — tool call arguments can arrive split across many chunks, keyed by index. */
export function* parseChunk(chunk: ChatStreamChunk, pending: Map<number, PendingToolCall>): Generator<StreamEvent> {
  const delta = chunk.choices[0]?.delta;

  if (delta?.content) {
    yield { type: "text", text: delta.content };
  }

  // OpenRouter always includes full usage details on the stream's final chunk — no
  // stream_options.include_usage needed (that field is deprecated and has no effect).
  if (chunk.usage) {
    yield {
      type: "usage",
      usage: {
        inputTokens: chunk.usage.promptTokens,
        outputTokens: chunk.usage.completionTokens,
        costUsd: chunk.usage.cost ?? undefined,
      },
    };
  }

  for (const call of delta?.toolCalls ?? []) {
    const existing = pending.get(call.index);
    pending.set(call.index, {
      id: call.id ?? existing?.id ?? "",
      name: call.function?.name ?? existing?.name ?? "",
      arguments: (existing?.arguments ?? "") + (call.function?.arguments ?? ""),
    });
  }
}

/** Pure parse of the accumulated tool-call deltas into finished tool_call events, once the
 * stream has ended and nothing more will arrive for any of them. */
export function* finalizeToolCalls(pending: Map<number, PendingToolCall>): Generator<StreamEvent> {
  for (const call of pending.values()) {
    yield { type: "tool_call", toolCall: { id: call.id, name: call.name, ...parseArguments(call.arguments) } };
  }
}

export class OpenRouterProvider implements Provider {
  private client: OpenRouter;

  constructor(apiKey = process.env.OPENROUTER_API_KEY) {
    if (!apiKey) {
      throw new Error("OPENROUTER_API_KEY is not set");
    }
    this.client = new OpenRouter({ apiKey });
  }

  async *stream(messages: Message[], tools: ToolDefinition[], signal?: AbortSignal): AsyncIterable<StreamEvent> {
    const response = await this.client.chat.send(
      {
        chatRequest: {
          model: MODEL,
          stream: true,
          messages: messages.map(toChatMessage),
          ...(tools.length > 0
            ? {
                tools: tools.map((tool) => ({
                  type: "function" as const,
                  function: {
                    name: tool.name,
                    description: tool.description,
                    parameters: tool.inputSchema as Record<string, unknown>,
                  },
                })),
              }
            : {}),
        },
      },
      signal ? { signal } : undefined,
    );

    const eventStream = response as EventStream<ChatStreamChunk>;

    const pending = new Map<number, PendingToolCall>();

    for await (const chunk of eventStream) {
      yield* parseChunk(chunk, pending);
    }

    yield* finalizeToolCalls(pending);
  }
}
