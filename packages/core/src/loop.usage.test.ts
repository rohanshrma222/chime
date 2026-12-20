import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AgentLoop } from "./loop.ts";
import { ToolRegistry } from "./tools.ts";
import type { Provider } from "./provider.ts";
import type { StreamEvent } from "./types.ts";

function scriptedProvider(scripts: StreamEvent[][]): Provider {
  let call = 0;
  return {
    async *stream() {
      const events = scripts[call] ?? [];
      call += 1;
      for (const event of events) {
        yield event;
      }
    },
  };
}

describe("AgentLoop usage tracking", () => {
  it("starts at zero before any round has run", () => {
    const loop = new AgentLoop(scriptedProvider([]), new ToolRegistry(), "sys");
    expect(loop.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
  });

  it("accumulates usage across multiple rounds instead of overwriting it", async () => {
    const provider = scriptedProvider([
      [
        { type: "tool_call", toolCall: { id: "call-1", name: "echo", input: { text: "hi" } } },
        { type: "usage", usage: { inputTokens: 100, outputTokens: 10 } },
      ],
      [{ type: "text", text: "done" }, { type: "usage", usage: { inputTokens: 120, outputTokens: 5 } }],
    ]);
    const registry = new ToolRegistry();
    registry.register({
      name: "echo",
      description: "d",
      inputSchema: z.object({ text: z.string() }),
      async execute() {
        return "ok";
      },
    });

    const loop = new AgentLoop(provider, registry, "sys");
    await loop.run("go");

    expect(loop.usage).toEqual({ inputTokens: 220, outputTokens: 15 });
  });

  it("accumulates costUsd when the provider reports it, and leaves it undefined when it never does", async () => {
    const provider = scriptedProvider([
      [{ type: "text", text: "ok" }, { type: "usage", usage: { inputTokens: 10, outputTokens: 2 } }],
    ]);
    const loop = new AgentLoop(provider, new ToolRegistry(), "sys");

    await loop.run("go");

    expect(loop.usage.costUsd).toBeUndefined();

    const providerWithCost = scriptedProvider([
      [{ type: "text", text: "ok" }, { type: "usage", usage: { inputTokens: 10, outputTokens: 2, costUsd: 0.001 } }],
      [{ type: "text", text: "ok" }, { type: "usage", usage: { inputTokens: 10, outputTokens: 2, costUsd: 0.002 } }],
    ]);
    const loop2 = new AgentLoop(providerWithCost, new ToolRegistry(), "sys");
    await loop2.run("go");
    await loop2.run("go again");

    expect(loop2.usage.costUsd).toBeCloseTo(0.003);
  });

  it("fires onUsage with the running total after each round, not just the delta", async () => {
    const provider = scriptedProvider([
      [{ type: "text", text: "ok" }, { type: "usage", usage: { inputTokens: 10, outputTokens: 2 } }],
      [{ type: "text", text: "ok" }, { type: "usage", usage: { inputTokens: 10, outputTokens: 2 } }],
    ]);
    const seen: number[] = [];

    const loop = new AgentLoop(provider, new ToolRegistry(), "sys", {
      onUsage: (usage) => seen.push(usage.inputTokens),
    });
    await loop.run("go");
    await loop.run("go again");

    expect(seen).toEqual([10, 20]);
  });
});
