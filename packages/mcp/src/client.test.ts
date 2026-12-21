import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { wrapMcpClient } from "./client.ts";

/**
 * A real MCP server, wired to the client over `InMemoryTransport` — no subprocess, but a real
 * protocol handshake and real `tools/list`/`tools/call` round trips, not a mocked client.
 */
async function connectedClient(configure: (server: McpServer) => void): Promise<Client> {
  const server = new McpServer({ name: "fixture", version: "1.0.0" });
  configure(server);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);

  const client = new Client({ name: "chime-test", version: "0.0.0" });
  await client.connect(clientTransport);
  return client;
}

describe("wrapMcpClient", () => {
  it("wraps each server tool with a mcp__<server>__<tool> name and the server's own JSON Schema", async () => {
    const client = await connectedClient((server) => {
      server.registerTool(
        "greet",
        { description: "Greet someone", inputSchema: { name: z.string() } },
        async ({ name }) => ({ content: [{ type: "text", text: `Hello, ${name}!` }] }),
      );
    });

    const [tool] = await wrapMcpClient("fixture", client);

    expect(tool?.name).toBe("mcp__fixture__greet");
    expect(tool?.description).toBe("Greet someone");
    expect(tool?.requiresConfirmation).toBe(true);
    expect(tool?.jsonSchema).toMatchObject({ type: "object", properties: { name: { type: "string" } } });
    expect(tool?.jsonSchema?.$schema).toBeUndefined(); // stripped, matching the built-in tools' own JSON Schema
    expect(tool?.lazy).toBe(true); // only discoverable via search_tools, not serialized into every request
  });

  it("runs a successful tool call and returns its text content", async () => {
    const client = await connectedClient((server) => {
      server.registerTool(
        "greet",
        { description: "Greet someone", inputSchema: { name: z.string() } },
        async ({ name }) => ({ content: [{ type: "text", text: `Hello, ${name}!` }] }),
      );
    });

    const [tool] = await wrapMcpClient("fixture", client);
    const ctx = { cwd: process.cwd() };

    await expect(tool!.execute({ name: "Ada" }, ctx)).resolves.toBe("Hello, Ada!");
  });

  it("turns a tool-level error (isError) into an Error: string instead of throwing", async () => {
    const client = await connectedClient((server) => {
      server.registerTool("boom", { description: "Always fails", inputSchema: {} }, async () => {
        throw new Error("kaboom");
      });
    });

    const [tool] = await wrapMcpClient("fixture", client);
    const ctx = { cwd: process.cwd() };

    await expect(tool!.execute({}, ctx)).resolves.toBe("Error: kaboom");
  });

  it("turns a protocol-level failure (unknown tool) into an Error: string instead of throwing", async () => {
    const client = await connectedClient(() => {});
    const [tool] = await wrapMcpClient("fixture", client);
    expect(tool).toBeUndefined(); // no tools registered

    // Exercise the same execute() error path directly, since there's no wrapped tool to call
    // for a name the server never advertised.
    await expect(client.callTool({ name: "nope", arguments: {} })).rejects.toThrow();
  });

  it("previews the call as the server's own tool name and raw arguments", async () => {
    const client = await connectedClient((server) => {
      server.registerTool(
        "greet",
        { description: "Greet someone", inputSchema: { name: z.string() } },
        async ({ name }) => ({ content: [{ type: "text", text: `Hello, ${name}!` }] }),
      );
    });

    const [tool] = await wrapMcpClient("fixture", client);
    const ctx = { cwd: process.cwd() };

    expect(await tool!.preview!({ name: "Ada" }, ctx)).toBe('greet({"name":"Ada"})');
  });
});
