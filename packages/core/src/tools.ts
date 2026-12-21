 import type { ZodSchema } from "zod";

export interface ToolContext {
    cwd: string;
    /** Set when the run that triggered this tool call can be aborted (e.g. Ctrl+C) — a tool that
     * can take a while (a shell command) should check/listen to it and stop early rather than
     * running to completion regardless. */
    signal?: AbortSignal;
}

export interface Tool<TArgs = any> {
    name: string;
    description: string;
    inputSchema: ZodSchema<TArgs>;
    /**
     * Overrides the JSON Schema sent to the model (normally derived from `inputSchema` via
     * `z.toJSONSchema`). For a tool wrapping an external schema Chime doesn't own — an MCP
     * server's advertised `inputSchema` is already JSON Schema, not Zod — this lets the real
     * schema reach the model while `inputSchema` itself stays a permissive passthrough used
     * only for the "is this at least a plausible object" sanity check before `execute()` runs
     * (real validation happens wherever the schema actually came from).
     */
    jsonSchema?: Record<string, unknown>;
    requiresConfirmation?: boolean;
    /**
     * If true, and this tool is one of several the model called in the same round, the whole
     * batch runs one call at a time instead of concurrently. For a tool with real ordering/side-effect
     * concerns (shell commands sharing a cwd and environment) that's worth the lost parallelism;
     * forcing the *whole batch* sequential, rather than just this call, keeps the ordering simple
     * to reason about instead of interleaving parallel and sequential calls within one round.
     */
    sequential?: boolean;
    preview?(args: TArgs, ctx: ToolContext): string | Promise<string>;
    execute(args: TArgs, ctx: ToolContext): Promise<string>;
}

export class ToolRegistry {
    private tools = new Map<string, Tool>();

    register(tool: Tool): void {
        this.tools.set(tool.name, tool);
    }

    get(name: string): Tool | undefined {
        return this.tools.get(name);
    }

    list(): Tool[]{
        return [...this.tools.values()];
    }
}