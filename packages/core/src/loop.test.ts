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

describe("AgentLoop", () => {
  it("returns the assistant's text when there are no tool calls", async () => {
    const provider = scriptedProvider([[{ type: "text", text: "Hello!" }]]);
    const loop = new AgentLoop(provider, new ToolRegistry(), "You are a test agent.");

    const result = await loop.run("Hi");

    expect(result).toBe("Hello!");
    expect(loop.messages).toHaveLength(3); // system, user, assistant
  });

  it("executes a tool call and feeds the result back before finishing", async () => {
    const provider = scriptedProvider([
      [{ type: "tool_call", toolCall: { id: "1", name: "echo", input: { text: "hi" } } }],
      [{ type: "text", text: "Done!" }],
    ]);

    const tools = new ToolRegistry();
    tools.register({
      name: "echo",
      description: "echoes text back",
      inputSchema: z.object({ text: z.string() }),
      async execute(args) {
        return `echo: ${args.text}`;
      },
    });

    const loop = new AgentLoop(provider, tools, "You are a test agent.");
    const result = await loop.run("say hi");

    expect(result).toBe("Done!");
    expect(loop.messages.find((m) => m.role === "tool")?.content).toBe("echo: hi");
  });

  it("sends a tool's jsonSchema override to the provider instead of deriving one from inputSchema", async () => {
    let seenToolDefs: unknown;
    const provider: Provider = {
      async *stream(_messages, toolDefs) {
        seenToolDefs = toolDefs;
        yield { type: "text", text: "ok" };
      },
    };

    const tools = new ToolRegistry();
    tools.register({
      name: "mcp_tool",
      description: "an mcp-wrapped tool",
      inputSchema: z.looseObject({}), // permissive passthrough, as MCP-wrapped tools use
      jsonSchema: { type: "object", properties: { foo: { type: "string" } }, required: ["foo"] },
      async execute() {
        return "done";
      },
    });

    const loop = new AgentLoop(provider, tools, "You are a test agent.");
    await loop.run("Hi");

    expect(seenToolDefs).toEqual([
      {
        name: "mcp_tool",
        description: "an mcp-wrapped tool",
        inputSchema: { type: "object", properties: { foo: { type: "string" } }, required: ["foo"] },
      },
    ]);
  });

  it("never sends a lazy tool's schema to the provider, but still lets it be called by name", async () => {
    let seenToolDefs: unknown;
    let round = 0;
    const provider: Provider = {
      async *stream(_messages, toolDefs) {
        seenToolDefs = toolDefs;
        if (round === 0) {
          round += 1;
          yield { type: "tool_call", toolCall: { id: "1", name: "hidden_tool", input: {} } };
        } else {
          yield { type: "text", text: "done" };
        }
      },
    };

    const tools = new ToolRegistry();
    tools.register({
      name: "hidden_tool",
      description: "only discoverable via search_tools",
      inputSchema: z.object({}),
      lazy: true,
      async execute() {
        return "ran anyway";
      },
    });
    tools.register({
      name: "visible_tool",
      description: "always advertised",
      inputSchema: z.object({}),
      async execute() {
        return "ran";
      },
    });

    const loop = new AgentLoop(provider, tools, "You are a test agent.");
    await loop.run("Hi");

    expect(seenToolDefs).toEqual([
      { name: "visible_tool", description: "always advertised", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
    ]);
    expect(loop.messages.find((m) => m.role === "tool")?.content).toBe("ran anyway");
  });

  it("streams text chunks to onText as they arrive", async () => {
    const provider = scriptedProvider([
      [{ type: "text", text: "Hel" }, { type: "text", text: "lo" }],
    ]);
    const loop = new AgentLoop(provider, new ToolRegistry(), "You are a test agent.");
    const chunks: string[] = [];

    const result = await loop.run("Hi", (text) => chunks.push(text));

    expect(chunks).toEqual(["Hel", "lo"]);
    expect(result).toBe("Hello");
  });
});