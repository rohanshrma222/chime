import { ToolRegistry } from "@chime/core";
import { editFileTool } from "./edit-file.ts";
import { grepTool } from "./grep.ts";
import { listDirTool } from "./list-dir.ts";
import { createLoadSkillTool } from "./load-skill.ts";
import { readFileTool } from "./read-file.ts";
import { runShellTool } from "./run-shell.ts";
import { createSearchToolsTool } from "./search-tools.ts";

export { createLoadSkillTool, createSearchToolsTool, editFileTool, grepTool, listDirTool, readFileTool, runShellTool };

export function createDefaultRegistry(): ToolRegistry {
  const registry = new ToolRegistry();
  for (const tool of [readFileTool, listDirTool, grepTool, editFileTool, runShellTool]) {
    registry.register(tool);
  }
  // Registered last, referencing the same registry instance — sees every tool added to it
  // afterward too (MCP servers connect and register into this registry later, in the CLI).
  registry.register(createSearchToolsTool(registry));
  return registry;
}
