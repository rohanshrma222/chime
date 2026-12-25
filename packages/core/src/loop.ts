import { z } from "zod";
import { compactToBudget, trimToBudget } from "./context-manager.ts";
import type { Message, ToolCall, Usage } from "./types.ts";
import type { Provider } from "./provider.ts";
import { toolSchema, type Tool, type ToolContext, type ToolRegistry } from "./tools.ts";

const zeroUsage: Usage = { inputTokens: 0, outputTokens: 0 };

/** Result of validating + (if needed) confirming a tool call, before it actually runs. */
type Preflight =
  | { ready: false; output: string }
  | { ready: true; tool: Tool; parsed: unknown; ctx: ToolContext };

export interface ConfirmRequest {
  toolName: string;
  summary: string;
}

/** "aborted" means the session ended (e.g. Ctrl+C) — distinct from an explicit "no", which just denies this one action. */
export type ConfirmOutcome = "approved" | "denied" | "aborted";

export type ConfirmFn = (request: ConfirmRequest) => Promise<ConfirmOutcome>;

export interface AgentLoopOptions {
  cwd?: string;
  confirm?: ConfirmFn;
  onToolCall?: (call: ToolCall) => void;
  /** Fired after each round with the running total (not just that round's delta). */
  onUsage?: (usage: Usage) => void;
  maxRounds?: number;
  signal?: AbortSignal;
  /** Resume an existing conversation instead of starting fresh with just the system prompt. */
  initialMessages?: Message[];
  /** Approximate token budget for what gets sent to the provider each turn. Default: 8000. */
  maxContextTokens?: number;
  /**
   * When the budget is exceeded, summarize the dropped turns with one extra model call instead
   * of silently discarding them, permanently replacing them in `messages` with the summary.
   * Off by default — it's a real extra model call (and real cost) existing callers haven't
   * opted into (evals/benchmarks in particular want stable, comparable behavior run to run).
   */
  compact?: boolean;
}

export class AgentLoop {
  messages: Message[];
  /** Cumulative token/cost usage across every round this instance has run, not just the last one. */
  usage: Usage = { ...zeroUsage };

  constructor(
    private provider: Provider,
    private tools: ToolRegistry,
    systemPrompt: string,
    private options: AgentLoopOptions = {},
  ) {
    this.messages = options.initialMessages ? [...options.initialMessages] : [{ role: "system", content: systemPrompt }];
  }

  async run(userInput: string, onText?: (text: string) => void): Promise<string> {
    this.messages.push({ role: "user", content: userInput });

    const maxRounds = this.options.maxRounds ?? 20;
    const maxContextTokens = this.options.maxContextTokens ?? 8000;

    for (let round = 0; round < maxRounds; round++) {
      if (this.options.signal?.aborted) {
        throw new Error("Aborted.");
      }

      const toolDefs = this.tools
        .listVisible()
        .map((tool) => ({ name: tool.name, description: tool.description, inputSchema: toolSchema(tool) }));

      // compactToBudget mutates the real, persisted history (so the model call it costs is
      // paid once, not re-paid every round); trimToBudget only ever filtered an ephemeral copy.
      const context = this.options.compact
        ? (this.messages = await compactToBudget(
            this.provider,
            this.messages,
            maxContextTokens,
            (usage) => this.recordUsage(usage),
            this.options.signal,
          ))
        : trimToBudget(this.messages, maxContextTokens);

      let text = "";
      const toolCalls: ToolCall[] = [];

      for await (const event of this.provider.stream(context, toolDefs, this.options.signal)) {
        if (event.type === "text") {
          text += event.text;
          onText?.(event.text);
        } else if (event.type === "tool_call") {
          toolCalls.push(event.toolCall);
        } else if (event.type === "usage") {
          this.recordUsage(event.usage);
        }
      }

      this.messages.push({
        role: "assistant",
        content: text,
        ...(toolCalls.length > 0 ? { toolCalls } : {}),
      });

      if (toolCalls.length === 0) {
        return text;
      }

      // Confirmation (if any) always happens one call at a time, in order — overlapping
      // confirm prompts would be nonsense for a human to answer. Actual execution runs
      // concurrently unless any call in this round is for a tool that opted out of that.
      const anySequential = toolCalls.some((call) => this.tools.get(call.name)?.sequential);

      let outputs: string[] = [];
      try {
        if (anySequential) {
          for (const call of toolCalls) {
            outputs.push(await this.runPreflighted(await this.preflightTool(call)));
          }
        } else {
          const prepared: Preflight[] = [];
          for (const call of toolCalls) {
            prepared.push(await this.preflightTool(call));
          }
          outputs = await Promise.all(prepared.map((pre) => this.runPreflighted(pre)));
        }
      } finally {
        // Even when an abort throws out of here: providers reject a history in which a tool
        // call has no result, which would break every later message in this conversation.
        toolCalls.forEach((call, i) => {
          this.messages.push({ role: "tool", content: outputs[i] ?? "Not run: the user stopped this turn.", toolCallId: call.id });
        });
      }
    }

    throw new Error(`Stopped after ${maxRounds} rounds of tool calls without a final answer.`);
  }

  private async preflightTool(call: ToolCall): Promise<Preflight> {
    this.options.onToolCall?.(call);

    if (call.parseError) {
      return {
        ready: false,
        output: `Error: could not parse the arguments for "${call.name}" (${call.parseError}). Re-issue the call with valid JSON arguments.`,
      };
    }

    const tool = this.tools.get(call.name);
    if (!tool) {
      return { ready: false, output: `Error: unknown tool "${call.name}"` };
    }

    const parsed = tool.inputSchema.safeParse(call.input);
    if (!parsed.success) {
      return { ready: false, output: `Error: invalid arguments for "${call.name}":\n${z.prettifyError(parsed.error)}` };
    }

    const ctx = { cwd: this.options.cwd ?? process.cwd(), signal: this.options.signal };

    if (tool.requiresConfirmation) {
      if (!this.options.confirm) {
        return {
          ready: false,
          output: `Error: "${call.name}" needs the user's confirmation, but no confirmation handler is configured.`,
        };
      }

      let summary: string;
      try {
        summary = tool.preview ? await tool.preview(parsed.data, ctx) : JSON.stringify(parsed.data);
      } catch (error) {
        return { ready: false, output: `Error: ${error instanceof Error ? error.message : String(error)}` };
      }

      // Deliberately outside the try/catch above: "aborted" must propagate out of
      // run() and stop the whole turn, not be swallowed into a tool-result string
      // the way a denial or a tool execution error is. Since confirmation always
      // happens before any execution in this round, nothing has run yet either.
      const outcome = await this.options.confirm({ toolName: tool.name, summary });
      if (outcome === "aborted") {
        throw new Error("Aborted.");
      }
      if (outcome === "denied") {
        return { ready: false, output: "The user denied this action. Do not retry it; ask the user what they want instead." };
      }
    }

    return { ready: true, tool, parsed: parsed.data, ctx };
  }

  private async runPreflighted(pre: Preflight): Promise<string> {
    if (!pre.ready) {
      return pre.output;
    }
    try {
      return await pre.tool.execute(pre.parsed, pre.ctx);
    } catch (error) {
      return `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /** Shared by the main completion call and (when `compact` is on) the summarization call. */
  private recordUsage(usage: Usage): void {
    this.usage = {
      inputTokens: this.usage.inputTokens + usage.inputTokens,
      outputTokens: this.usage.outputTokens + usage.outputTokens,
      costUsd: usage.costUsd === undefined ? this.usage.costUsd : (this.usage.costUsd ?? 0) + usage.costUsd,
    };
    this.options.onUsage?.(this.usage);
  }
}