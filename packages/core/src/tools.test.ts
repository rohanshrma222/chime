import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ToolRegistry, toolSchema, type Tool } from "./tools.ts";

function tool(overrides: Partial<Tool>): Tool {
  return {
    name: "t",
    description: "d",
    inputSchema: z.object({}),
    async execute() {
      return "ok";
    },
    ...overrides,
  };
}

describe("toolSchema", () => {
  it("derives JSON Schema from inputSchema and strips $schema", () => {
    const schema = toolSchema(tool({ inputSchema: z.object({ name: z.string() }) }));
    expect(schema).toEqual({ type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false });
    expect(schema.$schema).toBeUndefined();
  });

  it("prefers jsonSchema verbatim when the tool provides one", () => {
    const jsonSchema = { type: "object", properties: { foo: { type: "string" } } };
    expect(toolSchema(tool({ jsonSchema }))).toBe(jsonSchema);
  });
});

describe("ToolRegistry", () => {
  it("listVisible excludes lazy tools but list() still returns everything", () => {
    const registry = new ToolRegistry();
    registry.register(tool({ name: "normal" }));
    registry.register(tool({ name: "hidden", lazy: true }));

    expect(registry.list().map((t) => t.name).sort()).toEqual(["hidden", "normal"]);
    expect(registry.listVisible().map((t) => t.name)).toEqual(["normal"]);
  });

  it("get() resolves a lazy tool by exact name regardless of visibility", () => {
    const registry = new ToolRegistry();
    registry.register(tool({ name: "hidden", lazy: true }));

    expect(registry.get("hidden")?.name).toBe("hidden");
  });

  it("search matches case-insensitively against name and description, sorted by name", () => {
    const registry = new ToolRegistry();
    registry.register(tool({ name: "fetch_widget", description: "Fetches widgets" }));
    registry.register(tool({ name: "other", description: "mentions a Widget in passing" }));
    registry.register(tool({ name: "unrelated", description: "nothing to do with it" }));

    expect(registry.search("WIDGET").map((t) => t.name)).toEqual(["fetch_widget", "other"]);
    expect(registry.search("nope")).toEqual([]);
  });
});
