import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ToolRegistry } from "@chime/core";
import { z } from "zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultRegistry } from "./index.ts";
import { editFileTool } from "./edit-file.ts";
import { grepTool } from "./grep.ts";
import { listDirTool } from "./list-dir.ts";
import { resolveInside } from "./paths.ts";
import { readFileTool } from "./read-file.ts";
import { runShellTool } from "./run-shell.ts";
import { createSearchToolsTool } from "./search-tools.ts";

let dir: string;
const ctx = () => ({ cwd: dir });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "chime-tools-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("resolveInside", () => {
  it("allows paths inside the working directory and rejects escapes", () => {
    expect(resolveInside(dir, "a/b.txt")).toBe(join(dir, "a", "b.txt"));
    expect(resolveInside(dir, "..hidden/file")).toBe(join(dir, "..hidden", "file"));
    expect(() => resolveInside(dir, "../outside.txt")).toThrow(/outside the working directory/);
    expect(() => resolveInside(dir, join(dir, "..", "x"))).toThrow(/outside the working directory/);
  });
});

describe("read_file", () => {
  it("returns file contents, a marker for empty files, and rejects escapes", async () => {
    await writeFile(join(dir, "a.txt"), "hello\nworld", "utf8");
    await writeFile(join(dir, "empty.txt"), "", "utf8");

    expect(await readFileTool.execute({ path: "a.txt" }, ctx())).toBe("hello\nworld");
    expect(await readFileTool.execute({ path: "empty.txt" }, ctx())).toBe("(empty file)");
    await expect(readFileTool.execute({ path: "missing.txt" }, ctx())).rejects.toThrow(/ENOENT/);
    await expect(readFileTool.execute({ path: "../secret.txt" }, ctx())).rejects.toThrow(/outside/);
  });

  it("truncates very large files", async () => {
    await writeFile(join(dir, "big.txt"), "x".repeat(60_000), "utf8");
    const result = await readFileTool.execute({ path: "big.txt" }, ctx());
    expect(result).toContain("[truncated: the file has 60000 characters");
    expect(result.length).toBeLessThan(51_000);
  });
});

describe("list_dir", () => {
  it("lists entries sorted, marking folders with a slash", async () => {
    await mkdir(join(dir, "src"));
    await writeFile(join(dir, "b.txt"), "", "utf8");
    await writeFile(join(dir, "a.txt"), "", "utf8");

    expect(await listDirTool.execute({}, ctx())).toBe("a.txt\nb.txt\nsrc/");
    expect(await listDirTool.execute({ path: "src" }, ctx())).toBe("(empty directory)");
  });
});

describe("grep", () => {
  it("finds matches recursively, skips node_modules, and reports no matches", async () => {
    await mkdir(join(dir, "src"));
    await mkdir(join(dir, "node_modules"));
    await writeFile(join(dir, "src", "a.ts"), "const a = 1;\nTODO: fix\n", "utf8");
    await writeFile(join(dir, "node_modules", "dep.js"), "TODO: ignored\n", "utf8");

    expect(await grepTool.execute({ pattern: "TODO" }, ctx())).toBe("src/a.ts:2: TODO: fix");
    expect(await grepTool.execute({ pattern: "nothing-here" }, ctx())).toBe("No matches.");
    expect(await grepTool.execute({ pattern: "const", path: "src/a.ts" }, ctx())).toBe("src/a.ts:1: const a = 1;");
    await expect(grepTool.execute({ pattern: "(" }, ctx())).rejects.toThrow(/Invalid regular expression/);
  });
});

describe("edit_file", () => {
  it("replaces text that appears exactly once", async () => {
    await writeFile(join(dir, "f.txt"), "one\ntwo\nthree\n", "utf8");
    const result = await editFileTool.execute({ path: "f.txt", old_string: "two", new_string: "2" }, ctx());
    expect(result).toBe("Edited f.txt");
    expect(await readFile(join(dir, "f.txt"), "utf8")).toBe("one\n2\nthree\n");
  });

  it("does not treat $ patterns in the replacement specially", async () => {
    await writeFile(join(dir, "f.txt"), "price: X\n", "utf8");
    await editFileTool.execute({ path: "f.txt", old_string: "X", new_string: "$& and $1" }, ctx());
    expect(await readFile(join(dir, "f.txt"), "utf8")).toBe("price: $& and $1\n");
  });

  it("errors when old_string is missing or ambiguous, and leaves the file alone", async () => {
    await writeFile(join(dir, "f.txt"), "aa\naa\n", "utf8");
    await expect(
      editFileTool.execute({ path: "f.txt", old_string: "zz", new_string: "y" }, ctx()),
    ).rejects.toThrow(/not found/);
    await expect(
      editFileTool.execute({ path: "f.txt", old_string: "aa", new_string: "y" }, ctx()),
    ).rejects.toThrow(/more than once/);
    expect(await readFile(join(dir, "f.txt"), "utf8")).toBe("aa\naa\n");
  });

  it("creates a new file (and folders) when old_string is empty, but not over an existing one", async () => {
    const result = await editFileTool.execute(
      { path: "new/dir/x.txt", old_string: "", new_string: "hi" },
      ctx(),
    );
    expect(result).toBe("Created new/dir/x.txt");
    expect(await readFile(join(dir, "new", "dir", "x.txt"), "utf8")).toBe("hi");
    await expect(
      editFileTool.execute({ path: "new/dir/x.txt", old_string: "", new_string: "again" }, ctx()),
    ).rejects.toThrow(/already exists/);
  });

  it("matches multi-line text in files that use Windows line endings", async () => {
    await writeFile(join(dir, "crlf.txt"), "a\r\nb\r\nc\r\n", "utf8");
    await editFileTool.execute({ path: "crlf.txt", old_string: "a\nb", new_string: "A\nB" }, ctx());
    expect(await readFile(join(dir, "crlf.txt"), "utf8")).toBe("A\r\nB\r\nc\r\n");
  });

  it("previews the change and validates it before anything is written", async () => {
    await writeFile(join(dir, "f.txt"), "one\ntwo\n", "utf8");
    const preview = await editFileTool.preview!({ path: "f.txt", old_string: "two", new_string: "2" }, ctx());
    expect(preview).toBe("Edit f.txt\n- two\n+ 2");
    await expect(
      editFileTool.preview!({ path: "f.txt", old_string: "nope", new_string: "x" }, ctx()),
    ).rejects.toThrow(/not found/);
    expect(await readFile(join(dir, "f.txt"), "utf8")).toBe("one\ntwo\n");
  });

  it("serializes concurrent edits to the same file instead of racing on the same 'before' text", async () => {
    await writeFile(join(dir, "f.txt"), "one\n", "utf8");

    // The second edit's old_string only exists after the first one's write lands — without
    // per-path serialization, both would read "one\n" concurrently and this one would throw
    // "old_string was not found" instead of waiting its turn.
    const [first, second] = await Promise.all([
      editFileTool.execute({ path: "f.txt", old_string: "one", new_string: "two" }, ctx()),
      editFileTool.execute({ path: "f.txt", old_string: "two", new_string: "three" }, ctx()),
    ]);

    expect(first).toBe("Edited f.txt");
    expect(second).toBe("Edited f.txt");
    expect(await readFile(join(dir, "f.txt"), "utf8")).toBe("three\n");
  });

  it("does not serialize edits to different files", async () => {
    await writeFile(join(dir, "a.txt"), "a\n", "utf8");
    await writeFile(join(dir, "b.txt"), "b\n", "utf8");

    const [a, b] = await Promise.all([
      editFileTool.execute({ path: "a.txt", old_string: "a", new_string: "A" }, ctx()),
      editFileTool.execute({ path: "b.txt", old_string: "b", new_string: "B" }, ctx()),
    ]);

    expect(a).toBe("Edited a.txt");
    expect(b).toBe("Edited b.txt");
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("A\n");
    expect(await readFile(join(dir, "b.txt"), "utf8")).toBe("B\n");
  });
});

describe("run_shell", () => {
  it("returns the exit code and output", async () => {
    const ok = await runShellTool.execute({ command: 'node -e "console.log(\'hi\')"' }, ctx());
    expect(ok).toMatch(/^Exit code 0\nhi/);

    const failed = await runShellTool.execute({ command: 'node -e "process.exit(3)"' }, ctx());
    expect(failed).toMatch(/^Exit code 3/);
  });

  it("runs in the working directory", async () => {
    await writeFile(join(dir, "marker.txt"), "x", "utf8");
    const result = await runShellTool.execute({ command: 'node -e "console.log(require(\'fs\').existsSync(\'marker.txt\'))"' }, ctx());
    expect(result).toContain("true");
  });

  it("does not pass any provider's API key to the commands it runs", async () => {
    process.env.OPENROUTER_API_KEY = "or-secret";
    process.env.ANTHROPIC_API_KEY = "an-secret";
    process.env.TAVILY_API_KEY = "tv-secret";
    try {
      const result = await runShellTool.execute(
        {
          command:
            "node -e \"console.log([process.env.OPENROUTER_API_KEY, process.env.ANTHROPIC_API_KEY, process.env.TAVILY_API_KEY].map(v => v ?? 'unset').join(' '))\"",
        },
        ctx(),
      );
      expect(result).toContain("unset unset unset");
      expect(result).not.toContain("-secret");
    } finally {
      delete process.env.OPENROUTER_API_KEY;
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.TAVILY_API_KEY;
    }
  });

  it("strips tokens and secrets in general, not just today's known key names", async () => {
    process.env.SOME_NEW_SERVICE_TOKEN = "tok-secret";
    process.env.SOME_SERVICE_SECRET = "sec-secret";
    try {
      const result = await runShellTool.execute(
        {
          command:
            "node -e \"console.log([process.env.SOME_NEW_SERVICE_TOKEN, process.env.SOME_SERVICE_SECRET].map(v => v ?? 'unset').join(' '))\"",
        },
        ctx(),
      );
      expect(result).toContain("unset unset");
    } finally {
      delete process.env.SOME_NEW_SERVICE_TOKEN;
      delete process.env.SOME_SERVICE_SECRET;
    }
  });

  it("kills a command that runs too long", async () => {
    const started = Date.now();
    const result = await runShellTool.execute(
      { command: 'node -e "setTimeout(() => {}, 60000)"', timeout_seconds: 1 },
      ctx(),
    );
    expect(result).toMatch(/^Timed out and was killed after 1s/);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("never spawns when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const result = await runShellTool.execute(
      { command: 'node -e "console.log(\'should not run\')"' },
      { ...ctx(), signal: controller.signal },
    );

    expect(result).toBe("Aborted before it started running.");
  });

  it("kills a running command as soon as the signal aborts, well before its own timeout", async () => {
    const controller = new AbortController();
    const started = Date.now();

    const run = runShellTool.execute(
      { command: 'node -e "setTimeout(() => {}, 60000)"', timeout_seconds: 60 },
      { ...ctx(), signal: controller.signal },
    );
    setTimeout(() => controller.abort(), 50);

    const result = await run;
    expect(result).toMatch(/^Aborted and killed/);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("kills what the shell started too, not just the shell", async () => {
    await writeFile(
      join(dir, "child.js"),
      'require("fs").writeFileSync("pid", String(process.pid)); setTimeout(() => {}, 60000);',
    );
    const controller = new AbortController();
    const run = runShellTool.execute({ command: "node child.js && echo done" }, { ...ctx(), signal: controller.signal });
    const pid = await vi.waitFor(
      async () => {
        const text = await readFile(join(dir, "pid"), "utf8");
        expect(text).not.toBe("");
        return Number(text);
      },
      { timeout: 5_000 },
    );

    controller.abort();
    await run;

    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 5_000 });
  });
});

describe("search_tools", () => {
  function registryWithOneLazyTool() {
    const registry = new ToolRegistry();
    registry.register({
      name: "fetch_widget",
      description: "Fetches a widget by id from the inventory system",
      inputSchema: z.object({ id: z.string() }),
      lazy: true,
      async execute() {
        return "widget";
      },
    });
    registry.register({
      name: "always_visible",
      description: "Not lazy, always in the tools array",
      inputSchema: z.object({}),
      async execute() {
        return "ok";
      },
    });
    return registry;
  }

  it("finds a lazy tool by a keyword in its description, even though it isn't in listVisible", () => {
    const registry = registryWithOneLazyTool();
    expect(registry.listVisible().map((tool) => tool.name)).toEqual(["always_visible"]);

    const search = createSearchToolsTool(registry);
    return search.execute({ query: "widget" }, ctx()).then((result) => {
      expect(result).toContain("fetch_widget");
      expect(result).toContain("Fetches a widget by id");
      expect(result).toContain('"id"'); // the schema is embedded so the model can call it correctly
    });
  });

  it("reports no matches instead of an empty string", async () => {
    const search = createSearchToolsTool(registryWithOneLazyTool());
    expect(await search.execute({ query: "nothing-like-this-exists" }, ctx())).toBe('No tools matched "nothing-like-this-exists".');
  });

  it("sees a tool registered into the same registry after the search tool itself was created", async () => {
    const registry = new ToolRegistry();
    const search = createSearchToolsTool(registry);

    registry.register({
      name: "late_tool",
      description: "registered after search_tools was built",
      inputSchema: z.object({}),
      lazy: true,
      async execute() {
        return "ok";
      },
    });

    expect(await search.execute({ query: "late" }, ctx())).toContain("late_tool");
  });
});

describe("createDefaultRegistry", () => {
  it("registers all five built-in tools plus search_tools", () => {
    expect(
      createDefaultRegistry()
        .list()
        .map((tool) => tool.name)
        .sort(),
    ).toEqual(["edit_file", "grep", "list_dir", "read_file", "run_shell", "search_tools"]);
  });

  it("keeps every built-in tool visible — none of them are lazy", () => {
    expect(createDefaultRegistry().listVisible().map((tool) => tool.name).sort()).toEqual([
      "edit_file",
      "grep",
      "list_dir",
      "read_file",
      "run_shell",
      "search_tools",
    ]);
  });
});
