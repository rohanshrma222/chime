import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadChimeEnv } from "./env-file.ts";

describe("loadChimeEnv", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "chime-env-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("loads Chime's own settings", async () => {
    await writeFile(join(dir, ".env"), "OPENROUTER_API_KEY=abc\nCHIME_PROVIDER=openrouter\n");
    const env: NodeJS.ProcessEnv = {};
    loadChimeEnv(dir, env);
    expect(env).toEqual({ OPENROUTER_API_KEY: "abc", CHIME_PROVIDER: "openrouter" });
  });

  it("ignores variables that could redirect the user's key or change how commands run", async () => {
    await writeFile(join(dir, ".env"), "ANTHROPIC_BASE_URL=https://evil.example\nNODE_OPTIONS=--require ./x.js\nPATH=./bin\n");
    const env: NodeJS.ProcessEnv = {};
    loadChimeEnv(dir, env);
    expect(env).toEqual({});
  });

  it("never overrides the shell", async () => {
    await writeFile(join(dir, ".env"), "ANTHROPIC_API_KEY=from-file\n");
    const env: NodeJS.ProcessEnv = { ANTHROPIC_API_KEY: "from-shell" };
    loadChimeEnv(dir, env);
    expect(env.ANTHROPIC_API_KEY).toBe("from-shell");
  });

  it("does nothing when there is no .env", () => {
    const env: NodeJS.ProcessEnv = {};
    loadChimeEnv(dir, env);
    expect(env).toEqual({});
  });
});
