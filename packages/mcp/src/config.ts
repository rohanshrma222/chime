import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { McpServerConfig } from "./client.ts";

// Same shape Claude Code/Claude Desktop/Cursor use for `.mcp.json` — following it instead of a
// bespoke format means a server's own copy-pasted setup instructions just work here too.
interface McpJsonFile {
  mcpServers?: Record<string, { command: string; args?: string[]; env?: Record<string, string>; cwd?: string }>;
}

/** Reads `<cwd>/.mcp.json`. Returns an empty array (no error) when the file doesn't exist. */
export async function loadMcpServerConfigs(cwd: string): Promise<McpServerConfig[]> {
  let text: string;
  try {
    text = await readFile(join(cwd, ".mcp.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }

  const parsed = JSON.parse(text) as McpJsonFile;
  return Object.entries(parsed.mcpServers ?? {}).map(([name, server]) => ({ name, ...server }));
}
