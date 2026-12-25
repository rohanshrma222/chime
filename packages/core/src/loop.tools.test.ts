import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AgentLoop } from "./loop.ts";
import { ToolRegistry } from "./tools.ts";
import type { Tool } from "./tools.ts";
import type { Provider } from "./provider.ts";
import type { StreamEvent, ToolCall, ToolDefinition } from "./types.ts";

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

function toolCall(name: string, input: Record<string, unknown>, extra: Partial<ToolCall> = {}): StreamEvent {
  return { type: "tool_call", toolCall: { id: "call-1", name, input, ...extra } };
}

function echoTool(overrides: Partial<Tool> = {}): { tool: Tool; executed: string[] } {
  const executed: string[] = [];
  const tool: Tool = {
    name: "echo",
    description: "echoes text back",
    inputSchema: z.object({ text: z.string() }),
    async execute(args) {
      executed.push(args.text);
      return `echo: ${args.text}`;
    },
    ...overrides,
  };
  return { tool, executed };
}

function toolMessage(loop: AgentLoop): string | undefined {
  return loop.messages.find((m) => m.role === "tool")?.content;
}

describe("AgentLoop tool handling", () => {
  it("records the assistant's tool calls in the history", async () => {
    const provider = scriptedProvider([
      [toolCall("echo", { text: "hi" })],
      [{ type: "text", text: "Done!" }],
    ]);
    const { tool } = echoTool();
    const registry = new ToolRegistry();
    registry.register(tool);

    const loop = new AgentLoop(provider, registry, "sys");
    await loop.run("go");

    const withCalls = loop.messages.find((m) => m.role === "assistant" && m.toolCalls);
    expect(withCalls?.toolCalls).toEqual([{ id: "call-1", name: "echo", input: { text: "hi" } }]);
    const roles = loop.messages.map((m) => m.role);
    expect(roles).toEqual(["system", "user", "assistant", "tool", "assistant"]);
  });

  it("sends each tool's schema to the provider as plain JSON Schema", async () => {
    let seen: ToolDefinition[] = [];
    const provider: Provider = {
      async *stream(_messages, tools) {
        seen = tools;
        yield { type: "text", text: "ok" };
      },
    };
    const registry = new ToolRegistry();
    registry.register(echoTool().tool);

    await new AgentLoop(provider, registry, "sys").run("go");

    expect(seen).toHaveLength(1);
    expect(seen[0]?.inputSchema).toMatchObject({
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    });
    expect(seen[0]?.inputSchema).not.toHaveProperty("$schema");
  });

  it("returns a validation error to the model instead of running the tool", async () => {
    const provider = scriptedProvider([
      [toolCall("echo", { text: 5 })],
      [{ type: "text", text: "Sorry" }],
    ]);
    const { tool, executed } = echoTool();
    const registry = new ToolRegistry();
    registry.register(tool);

    const loop = new AgentLoop(provider, registry, "sys");
    await loop.run("go");

    expect(executed).toEqual([]);
    expect(toolMessage(loop)).toContain('invalid arguments for "echo"');
  });

  it("reports unparseable tool arguments without running the tool", async () => {
    const provider = scriptedProvider([
      [toolCall("echo", {}, { parseError: "Unexpected end of JSON input" })],
      [{ type: "text", text: "Sorry" }],
    ]);
    const { tool, executed } = echoTool();
    const registry = new ToolRegistry();
    registry.register(tool);

    const loop = new AgentLoop(provider, registry, "sys");
    await loop.run("go");

    expect(executed).toEqual([]);
    expect(toolMessage(loop)).toContain("could not parse");
  });

  it("turns a throwing tool into an error result and keeps going", async () => {
    const provider = scriptedProvider([
      [toolCall("echo", { text: "x" })],
      [{ type: "text", text: "Handled" }],
    ]);
    const { tool } = echoTool({
      async execute() {
        throw new Error("disk on fire");
      },
    });
    const registry = new ToolRegistry();
    registry.register(tool);

    const loop = new AgentLoop(provider, registry, "sys");
    const result = await loop.run("go");

    expect(result).toBe("Handled");
    expect(toolMessage(loop)).toBe("Error: disk on fire");
  });

  it("only runs a confirmation-gated tool when the user approves", async () => {
    const script = () => scriptedProvider([[toolCall("echo", { text: "x" })], [{ type: "text", text: "end" }]]);

    const approved = echoTool({ requiresConfirmation: true });
    const approvedRegistry = new ToolRegistry();
    approvedRegistry.register(approved.tool);
    await new AgentLoop(script(), approvedRegistry, "sys", { confirm: async () => "approved" }).run("go");
    expect(approved.executed).toEqual(["x"]);
  });

  it("an explicit 'no' denies just that one action and lets the conversation continue normally", async () => {
    const provider = scriptedProvider([[toolCall("echo", { text: "x" })], [{ type: "text", text: "end" }]]);
    const { tool, executed } = echoTool({ requiresConfirmation: true, preview: (args) => `say ${args.text}` });
    const registry = new ToolRegistry();
    registry.register(tool);
    const requests: string[] = [];

    const loop = new AgentLoop(provider, registry, "sys", {
      confirm: async (request) => {
        requests.push(`${request.toolName}: ${request.summary}`);
        return "denied";
      },
    });

    const result = await loop.run("go");

    expect(requests).toEqual(["echo: say x"]);
    expect(executed).toEqual([]); // the tool never ran
    expect(toolMessage(loop)).toContain("denied");
    expect(result).toBe("end"); // the loop kept going and got a real final answer
  });

  it("'aborted' stops the loop immediately instead of denying-and-continuing, no matter which tool was asked", async () => {
    const provider: Provider = {
      async *stream() {
        // A different tool each time, to prove this isn't special-cased to one name.
        yield toolCall("run_shell_like", { command: "rm -rf /" });
      },
    };
    const registry = new ToolRegistry();
    const dangerous = { executed: false };
    registry.register({
      name: "run_shell_like",
      description: "stands in for a dangerous tool",
      inputSchema: z.object({ command: z.string() }),
      requiresConfirmation: true,
      async execute() {
        dangerous.executed = true;
        return "ran";
      },
    });

    const loop = new AgentLoop(provider, registry, "sys", { confirm: async () => "aborted" });

    await expect(loop.run("go")).rejects.toThrow(/Aborted/);
    expect(dangerous.executed).toBe(false);
  });

  it("gives every tool call a result when aborted, so the conversation can continue", async () => {
    const provider = scriptedProvider([
      [toolCall("shell", { text: "one" }, { id: "a" }), toolCall("shell", { text: "two" }, { id: "b" }), toolCall("shell", { text: "three" }, { id: "c" })],
      [{ type: "text", text: "carrying on" }],
    ]);
    const { tool, executed } = echoTool({ name: "shell", requiresConfirmation: true, sequential: true });
    const registry = new ToolRegistry();
    registry.register(tool);
    const answers = ["approved", "aborted"] as const;
    let asked = 0;

    const loop = new AgentLoop(provider, registry, "sys", { confirm: async () => answers[asked++]! });
    await expect(loop.run("go")).rejects.toThrow(/Aborted/);

    expect(executed).toEqual(["one"]);
    const results = loop.messages.filter((m) => m.role === "tool");
    expect(results.map((m) => m.toolCallId)).toEqual(["a", "b", "c"]);
    expect(results[0]!.content).not.toContain("Not run");
    expect(results[1]!.content).toContain("Not run");
    expect(results[2]!.content).toContain("Not run");
    expect(await loop.run("next")).toBe("carrying on");
  });

  it("refuses a confirmation-gated tool when no confirm handler is configured", async () => {
    const provider = scriptedProvider([[toolCall("echo", { text: "x" })], [{ type: "text", text: "end" }]]);
    const { tool, executed } = echoTool({ requiresConfirmation: true });
    const registry = new ToolRegistry();
    registry.register(tool);

    const loop = new AgentLoop(provider, registry, "sys");
    await loop.run("go");

    expect(executed).toEqual([]);
    expect(toolMessage(loop)).toContain("no confirmation handler");
  });

  it("stops after maxRounds instead of looping forever", async () => {
    const provider: Provider = {
      async *stream() {
        yield toolCall("echo", { text: "again" });
      },
    };
    const registry = new ToolRegistry();
    registry.register(echoTool().tool);

    const loop = new AgentLoop(provider, registry, "sys", { maxRounds: 3 });
    await expect(loop.run("go")).rejects.toThrow(/3 rounds/);
  });

  it("stops between rounds once aborted, instead of calling the provider again", async () => {
    const controller = new AbortController();
    let streamCalls = 0;
    const provider: Provider = {
      async *stream() {
        streamCalls += 1;
        if (streamCalls > 1) {
          throw new Error("stream should not be called again after abort");
        }
        yield toolCall("echo", { text: "x" });
      },
    };
    const registry = new ToolRegistry();
    registry.register(echoTool().tool);

    const loop = new AgentLoop(provider, registry, "sys", {
      signal: controller.signal,
      onToolCall: () => controller.abort(),
    });

    await expect(loop.run("go")).rejects.toThrow(/Aborted/);
    expect(streamCalls).toBe(1);
  });

  it("passes its abort signal into provider.stream, so an in-flight call can actually be cancelled", async () => {
    const controller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const provider: Provider = {
      async *stream(_messages, _tools, signal) {
        seenSignal = signal;
        yield { type: "text", text: "ok" };
      },
    };
    const loop = new AgentLoop(provider, new ToolRegistry(), "sys", { signal: controller.signal });

    await loop.run("go");

    expect(seenSignal).toBe(controller.signal);
  });

  it("passes its abort signal into the ToolContext a tool's execute() receives", async () => {
    const controller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const provider = scriptedProvider([[toolCall("echo", { text: "x" })], [{ type: "text", text: "end" }]]);
    const registry = new ToolRegistry();
    registry.register({
      name: "echo",
      description: "d",
      inputSchema: z.object({ text: z.string() }),
      async execute(_args, ctx) {
        seenSignal = ctx.signal;
        return "ran";
      },
    });

    const loop = new AgentLoop(provider, registry, "sys", { signal: controller.signal });
    await loop.run("go");

    expect(seenSignal).toBe(controller.signal);
  });

  it("resumes from initialMessages instead of starting a fresh system message", async () => {
    const provider = scriptedProvider([[{ type: "text", text: "continuing" }]]);
    const registry = new ToolRegistry();
    const priorMessages = [
      { role: "system" as const, content: "sys" },
      { role: "user" as const, content: "earlier question" },
      { role: "assistant" as const, content: "earlier answer" },
    ];

    const loop = new AgentLoop(provider, registry, "sys", { initialMessages: priorMessages });

    expect(loop.messages).toEqual(priorMessages);
    await loop.run("follow up");

    expect(loop.messages[0]).toEqual(priorMessages[0]);
    expect(loop.messages).toHaveLength(5); // 3 prior + new user + new assistant
    expect(loop.messages.some((m) => m.content === "earlier question")).toBe(true);
  });

  it("runs independent tool calls from the same round concurrently", async () => {
    const provider = scriptedProvider([
      [toolCall("slow", { text: "a" }, { id: "call-a" }), toolCall("slow", { text: "b" }, { id: "call-b" })],
      [{ type: "text", text: "done" }],
    ]);
    const registry = new ToolRegistry();
    const starts: string[] = [];
    let releaseA: () => void = () => {};
    registry.register({
      name: "slow",
      description: "d",
      inputSchema: z.object({ text: z.string() }),
      async execute(args) {
        starts.push(args.text);
        if (args.text === "a") {
          await new Promise<void>((resolve) => {
            releaseA = resolve;
          });
        }
        return `done:${args.text}`;
      },
    });

    const loop = new AgentLoop(provider, registry, "sys");
    const runPromise = loop.run("go");

    await new Promise((resolve) => setTimeout(resolve, 10));
    // "b" finished (no await in its path) while "a" is still blocked — proves they ran concurrently,
    // not one-after-another (a sequential run could never have reached "b" yet).
    expect(starts).toEqual(["a", "b"]);
    releaseA();
    const result = await runPromise;

    expect(result).toBe("done");
    const toolMessages = loop.messages.filter((m) => m.role === "tool");
    // Results land back in the original call order, not completion order.
    expect(toolMessages.map((m) => ({ id: m.toolCallId, content: m.content }))).toEqual([
      { id: "call-a", content: "done:a" },
      { id: "call-b", content: "done:b" },
    ]);
  });

  it("forces the whole batch sequential when any call in it is for a sequential tool", async () => {
    const provider = scriptedProvider([
      [toolCall("shell", { text: "first" }, { id: "call-1" }), toolCall("echo2", { text: "second" }, { id: "call-2" })],
      [{ type: "text", text: "done" }],
    ]);
    const registry = new ToolRegistry();
    const order: string[] = [];
    registry.register({
      name: "shell",
      description: "d",
      inputSchema: z.object({ text: z.string() }),
      sequential: true,
      async execute(args) {
        order.push(`start:${args.text}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push(`end:${args.text}`);
        return `done:${args.text}`;
      },
    });
    registry.register({
      name: "echo2",
      description: "d",
      inputSchema: z.object({ text: z.string() }),
      async execute(args) {
        order.push(`start:${args.text}`);
        order.push(`end:${args.text}`);
        return `done:${args.text}`;
      },
    });

    const loop = new AgentLoop(provider, registry, "sys");
    await loop.run("go");

    // If these ran concurrently, "start:second" would appear before "end:first" (the 5ms delay).
    expect(order).toEqual(["start:first", "end:first", "start:second", "end:second"]);
  });

  it("confirms multiple calls one at a time, in order, before any of them execute", async () => {
    const provider = scriptedProvider([
      [toolCall("echo", { text: "a" }, { id: "call-a" }), toolCall("echo", { text: "b" }, { id: "call-b" })],
      [{ type: "text", text: "done" }],
    ]);
    const { tool, executed } = echoTool({ requiresConfirmation: true });
    const registry = new ToolRegistry();
    registry.register(tool);
    const confirmedBeforeAnyExecution: boolean[] = [];

    const loop = new AgentLoop(provider, registry, "sys", {
      confirm: async () => {
        confirmedBeforeAnyExecution.push(executed.length === 0);
        return "approved";
      },
    });

    await loop.run("go");

    expect(confirmedBeforeAnyExecution).toEqual([true, true]);
    expect([...executed].sort()).toEqual(["a", "b"]);
  });

  it("trims what's sent to the provider once the context budget is exceeded", async () => {
    let lastSeenMessageCount = 0;
    const provider: Provider = {
      async *stream(messages) {
        lastSeenMessageCount = messages.length;
        yield { type: "text", text: "ok" };
      },
    };
    const registry = new ToolRegistry();

    const bigPriorMessages = [
      { role: "system" as const, content: "sys" },
      { role: "user" as const, content: "x".repeat(2000) },
      { role: "assistant" as const, content: "x".repeat(2000) },
      { role: "user" as const, content: "x".repeat(2000) },
      { role: "assistant" as const, content: "x".repeat(2000) },
    ];

    const loop = new AgentLoop(provider, registry, "sys", {
      initialMessages: bigPriorMessages,
      maxContextTokens: 200, // tiny on purpose, to force trimming
    });

    await loop.run("new question");

    // full history keeps growing...
    expect(loop.messages.length).toBe(bigPriorMessages.length + 2);
    // ...but the provider only saw a trimmed slice, not the whole thing
    expect(lastSeenMessageCount).toBeLessThan(loop.messages.length);
  });
});
