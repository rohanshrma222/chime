 import type { ZodSchema } from "zod";

export interface ToolContext {
    cwd: string;
}

export interface Tool<TArgs = any> {
    name: string;
    description: string;
    inputSchema: ZodSchema<TArgs>;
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