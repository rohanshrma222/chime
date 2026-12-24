import type { Message, Usage } from "./types.ts";
import type { Provider } from "./provider.ts";

// Rough, provider-agnostic approximation (~4 characters per token for English
// text). Good enough to decide "are we anywhere near the limit", not meant to
// match any specific tokenizer exactly.
const CHARS_PER_TOKEN = 4;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

function messageTokens(message: Message): number {
  let total = estimateTokens(message.content);
  for (const call of message.toolCalls ?? []) {
    total += estimateTokens(call.name) + estimateTokens(JSON.stringify(call.input));
  }
  return total;
}

interface Split {
  /** System message plus however many of the most recent turns fit under the budget. */
  kept: Message[];
  /** The oldest turns that didn't fit, oldest first — empty when nothing needed dropping. */
  dropped: Message[];
}

/**
 * Decides what to keep vs. drop under a token budget, without actually discarding anything —
 * callers decide what happens to `dropped` (silently lose it, or summarize it; see
 * `trimToBudget` and `compactToBudget` below). A turn = one user message plus everything the
 * assistant/tools did in response, up to the next user message. The system message and the
 * most recent turn are never dropped, even if the most recent turn alone exceeds the budget —
 * there's nothing safe to remove from it.
 */
function splitToBudget(messages: Message[], maxTokens: number): Split {
  if (messages.length === 0) {
    return { kept: messages, dropped: [] };
  }

  const [system, ...rest] = messages as [Message, ...Message[]];
  const turns: Message[][] = [];
  for (const message of rest) {
    if (message.role === "user" || turns.length === 0) {
      turns.push([message]);
    } else {
      turns[turns.length - 1]!.push(message);
    }
  }

  const turnTokens = turns.map((turn) => turn.reduce((sum, m) => sum + messageTokens(m), 0));
  let total = messageTokens(system) + turnTokens.reduce((a, b) => a + b, 0);

  let start = 0;
  while (start < turns.length - 1 && total > maxTokens) {
    total -= turnTokens[start]!;
    start += 1;
  }

  return { kept: [system, ...turns.slice(start).flat()], dropped: turns.slice(0, start).flat() };
}

/**
 * Keep the conversation under a token budget by dropping the oldest complete turns outright.
 * Cheap (no model call) but lossy — see `compactToBudget` for a summarizing alternative.
 */
export function trimToBudget(messages: Message[], maxTokens: number): Message[] {
  return splitToBudget(messages, maxTokens).kept;
}

function renderForSummary(messages: Message[]): string {
  return messages
    .map((m) => {
      if (m.role === "tool") {
        return `[tool result] ${m.content}`;
      }
      if (m.toolCalls?.length) {
        const calls = m.toolCalls.map((c) => `${c.name}(${JSON.stringify(c.input)})`).join(", ");
        return `[${m.role}] ${m.content}\n[${m.role} called] ${calls}`;
      }
      return `[${m.role}] ${m.content}`;
    })
    .join("\n\n");
}

const SUMMARY_SYSTEM_PROMPT =
  "Summarize the following earlier part of a conversation between a user and a coding " +
  "assistant. Be concise, but keep concrete facts the assistant still needs: file paths, " +
  "decisions made, what was tried and what the result was. Write a short paragraph, not a " +
  "transcript or a list of every message.";

/**
 * Like `trimToBudget`, but instead of silently discarding the oldest turns once the budget is
 * exceeded, asks the model to summarize them first and replaces them with a single synthetic
 * message carrying that summary — old context is compressed, not erased. A no-op (no model
 * call, `messages` returned as-is) when nothing needs dropping. The summary is injected as a
 * `user`-role message rather than a second `system` message: Anthropic's mid-conversation
 * system messages are documented as unusable as the very first entry in the conversation,
 * which is exactly where a freshly-compacted summary always lands (right after the real system
 * prompt) — a `user`-role message has no such restriction, and a provider seeing two
 * consecutive `user` messages (this one, then the next kept turn's own) is explicitly fine
 * per Anthropic's own docs ("consecutive same-role messages are allowed").
 */
export async function compactToBudget(
  provider: Provider,
  messages: Message[],
  maxTokens: number,
  onUsage?: (usage: Usage) => void,
  signal?: AbortSignal,
): Promise<Message[]> {
  const { kept, dropped } = splitToBudget(messages, maxTokens);
  if (dropped.length === 0) {
    return kept;
  }

  let summary = "";
  for await (const event of provider.stream(
    [
      { role: "system", content: SUMMARY_SYSTEM_PROMPT },
      { role: "user", content: renderForSummary(dropped) },
    ],
    [],
    signal,
  )) {
    if (event.type === "text") {
      summary += event.text;
    } else if (event.type === "usage") {
      onUsage?.(event.usage);
    }
  }

  const [system, ...rest] = kept as [Message, ...Message[]];
  const summaryMessage: Message = {
    role: "user",
    content:
      `Here is a summary of our earlier conversation so far:\n\n${summary.trim()}\n\n` +
      "This summary can lose detail. If you were keeping a task checklist file on disk, re-read " +
      "it for the authoritative status instead of trusting this summary alone.",
  };
  return [system, summaryMessage, ...rest];
}
