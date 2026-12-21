import { Client, type CallToolResult } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { z } from "zod";
import type { Tool } from "@chime/core";

export interface McpServerConfig {
  /** Used as the tool-name prefix (`mcp__<name>__<tool>`), so it must be unique across servers. */
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
}

export interface McpConnection {
  tools: Tool[];
  close(): Promise<void>;
}

// Real input validation happens server-side when tools/call runs — this only guards against
// obviously-wrong input (not a plain object) before we bother making that round trip.
const passthroughSchema = z.looseObject({});

function textFromContent(content: CallToolResult["content"]): string {
  return content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

/**
 * Wraps every tool an already-connected MCP client advertises as a Chime `Tool`. Split out from
 * `connectMcpServer` so it's testable against an in-memory client/server pair, without spawning
 * a real process.
 */
export async function wrapMcpClient(serverName: string, client: Client): Promise<Tool[]> {
  const { tools: serverTools } = await client.listTools();

  return serverTools.map((serverTool) => {
    const { $schema: _ignored, ...jsonSchema } = serverTool.inputSchema;

    return {
      name: `mcp__${serverName}__${serverTool.name}`,
      description: serverTool.description ?? serverTool.name,
      inputSchema: passthroughSchema,
      jsonSchema,
      // Unknown provenance, unknown side effects — always confirm, same default stance as
      // this project's own side-effecting built-in tools (run_shell, edit_file).
      requiresConfirmation: true,
      // MCP servers can register many tools at once; never serializing their schemas into
      // every request by default keeps prompt size from growing with the number of connected
      // servers — the model finds them through search_tools instead, on the rare turn it
      // actually needs one.
      lazy: true,
      preview: (args) => `${serverTool.name}(${JSON.stringify(args)})`,
      async execute(args) {
        try {
          const result = await client.callTool({ name: serverTool.name, arguments: args as Record<string, unknown> });
          const text = textFromContent(result.content);
          return result.isError ? `Error: ${text || "the tool reported an error"}` : text || "(no output)";
        } catch (error) {
          return `Error: ${error instanceof Error ? error.message : String(error)}`;
        }
      },
    };
  });
}

/** Spawns a local MCP server over stdio, connects, and wraps its tools. Not unit tested — a real child process and handshake, the same reason this project's own provider `stream()` methods go untested; `wrapMcpClient` above carries the tested logic. */
export async function connectMcpServer(config: McpServerConfig): Promise<McpConnection> {
  const client = new Client({ name: "chime", version: "0.0.0" });
  const transport = new StdioClientTransport({
    command: config.command,
    args: config.args,
    env: config.env,
    cwd: config.cwd,
  });
  await client.connect(transport);

  const tools = await wrapMcpClient(config.name, client);

  return { tools, close: () => client.close() };
}
