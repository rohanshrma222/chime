import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMcpServerConfigs } from "./config.ts";

describe("loadMcpServerConfigs", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "chime-mcp-config-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns an empty array when .mcp.json doesn't exist", async () => {
    expect(await loadMcpServerConfigs(dir)).toEqual([]);
  });

  it("parses mcpServers into a flat array with name attached", async () => {
    await writeFile(
      join(dir, ".mcp.json"),
      JSON.stringify({
        mcpServers: {
          fs: { command: "npx", args: ["-y", "some-server"], env: { TOKEN: "x" } },
          other: { command: "node", args: ["server.js"], cwd: "/srv" },
        },
      }),
    );

    expect(await loadMcpServerConfigs(dir)).toEqual([
      { name: "fs", command: "npx", args: ["-y", "some-server"], env: { TOKEN: "x" } },
      { name: "other", command: "node", args: ["server.js"], cwd: "/srv" },
    ]);
  });

  it("returns an empty array when mcpServers key is missing", async () => {
    await writeFile(join(dir, ".mcp.json"), JSON.stringify({}));
    expect(await loadMcpServerConfigs(dir)).toEqual([]);
  });
});
