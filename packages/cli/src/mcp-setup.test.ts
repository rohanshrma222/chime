import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ToolRegistry } from "@chime/core";
import type { McpConnection, McpServerConfig } from "@chime/mcp";
import { connectConfiguredMcpServers } from "./mcp-setup.ts";

const yes = async () => true;

const fakeTool = (name: string) => ({
  name,
  description: "d",
  inputSchema: { safeParse: () => ({ success: true, data: {} }) } as never,
  async execute() {
    return "ok";
  },
});

async function withMcpJson(servers: Record<string, { command: string }>, run: (cwd: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "chime-mcp-setup-"));
  try {
    await writeFile(join(dir, ".mcp.json"), JSON.stringify({ mcpServers: servers }));
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("connectConfiguredMcpServers", () => {
  it("registers every tool from every server that connects successfully, and closes them all later", async () => {
    await withMcpJson({ fs: { command: "whatever" }, git: { command: "whatever" } }, async (cwd) => {
      const registry = new ToolRegistry();
      const closed: string[] = [];
      const connect = async (config: McpServerConfig): Promise<McpConnection> => ({
        tools: [fakeTool(`${config.name}_a`), fakeTool(`${config.name}_b`)],
        close: async () => {
          closed.push(config.name);
        },
      });
      const warnings: string[] = [];

      const close = await connectConfiguredMcpServers(cwd, registry, (m) => warnings.push(m), yes, connect);

      expect(registry.list().map((t) => t.name).sort()).toEqual(["fs_a", "fs_b", "git_a", "git_b"]);
      expect(warnings).toEqual([]);

      await close();
      expect(closed.sort()).toEqual(["fs", "git"]);
    });
  });

  it("warns and continues when one server's connect() rejects, registering only the one that succeeded", async () => {
    await withMcpJson({ bad: { command: "nope" }, good: { command: "fine" } }, async (cwd) => {
      const registry = new ToolRegistry();
      const connect = async (config: McpServerConfig): Promise<McpConnection> => {
        if (config.name === "bad") {
          throw new Error("spawn ENOENT");
        }
        return { tools: [fakeTool("good_tool")], close: async () => {} };
      };
      const warnings: string[] = [];

      const close = await connectConfiguredMcpServers(cwd, registry, (m) => warnings.push(m), yes, connect);

      expect(registry.list().map((t) => t.name)).toEqual(["good_tool"]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain("bad");
      expect(warnings[0]).toContain("spawn ENOENT");

      await close();
    });
  });

  it("starts nothing when the servers aren't approved", async () => {
    await withMcpJson({ fs: { command: "whatever" } }, async (cwd) => {
      const registry = new ToolRegistry();
      const connect = async (): Promise<McpConnection> => {
        throw new Error("should never be called");
      };
      const warnings: string[] = [];

      const close = await connectConfiguredMcpServers(cwd, registry, (m) => warnings.push(m), async () => false, connect);

      expect(registry.list()).toEqual([]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain("weren't started");
      await close();
    });
  });

  it("is a no-op when the cwd has no .mcp.json", async () => {
    const registry = new ToolRegistry();
    const connect = async (): Promise<McpConnection> => {
      throw new Error("should never be called");
    };

    const close = await connectConfiguredMcpServers("/nonexistent-cwd-for-test", registry, () => {}, yes, connect);

    expect(registry.list()).toEqual([]);
    await close();
  });
});
