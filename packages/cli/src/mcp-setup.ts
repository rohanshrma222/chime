import type { ToolRegistry } from "@chime/core";
import { connectMcpServer, loadMcpServerConfigs, type McpConnection, type McpServerConfig } from "@chime/mcp";

type Connect = (config: McpServerConfig) => Promise<McpConnection>;

/**
 * Loads `<cwd>/.mcp.json`, connects every server it lists, and registers each one's tools into
 * `registry` alongside the built-in tools. Nothing starts unless `approve` says so. A server that fails to connect is reported via
 * `onWarning` and skipped — one bad server shouldn't take down the whole session. Returns a
 * cleanup function that closes every connection that did succeed.
 */
export async function connectConfiguredMcpServers(
  cwd: string,
  registry: ToolRegistry,
  onWarning: (message: string) => void,
  approve: (servers: McpServerConfig[]) => Promise<boolean>,
  connect: Connect = connectMcpServer,
): Promise<() => Promise<void>> {
  const configs = await loadMcpServerConfigs(cwd);
  if (configs.length === 0) {
    return async () => {};
  }
  if (!(await approve(configs))) {
    onWarning("The servers in .mcp.json weren't started. Chime will ask again next time.");
    return async () => {};
  }

  const connections = await Promise.all(
    configs.map(async (config) => {
      try {
        return await connect(config);
      } catch (error) {
        onWarning(`mcp server "${config.name}" failed to connect: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      }
    }),
  );

  const ok = connections.filter((connection) => connection !== null);
  for (const connection of ok) {
    for (const tool of connection.tools) {
      registry.register(tool);
    }
  }

  return async () => {
    await Promise.all(ok.map((connection) => connection.close()));
  };
}
