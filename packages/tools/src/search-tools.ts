import { z } from "zod";
import { toolSchema, type Tool, type ToolRegistry } from "@chime/core";

const schema = z.object({
  query: z.string().describe("Keywords to search for, matched against each tool's name and description"),
});

const MAX_RESULTS = 10;

/**
 * Lets the model find a `lazy` tool by what it does instead of needing its exact name up
 * front — lazy tools are never serialized into the main `tools` array (to keep prompt size
 * down as the number of registered tools grows, MCP servers in particular), so this is their
 * only point of discovery. Returns each match's schema inline so the model can call it
 * correctly right away, even though that schema was never in its own request.
 */
export function createSearchToolsTool(registry: ToolRegistry): Tool<z.infer<typeof schema>> {
  return {
    name: "search_tools",
    description:
      "Search for a tool by keyword, matched against every registered tool's name and description — " +
      "use this when you need a tool that isn't in your available tools list above. Returns each " +
      "match's name, description, and input schema; call a match directly by name afterward.",
    inputSchema: schema,
    execute({ query }) {
      const matches = registry.search(query).slice(0, MAX_RESULTS);
      if (matches.length === 0) {
        return Promise.resolve(`No tools matched "${query}".`);
      }
      return Promise.resolve(
        matches.map((tool) => `${tool.name}: ${tool.description}\nSchema: ${JSON.stringify(toolSchema(tool))}`).join("\n\n"),
      );
    },
  };
}
