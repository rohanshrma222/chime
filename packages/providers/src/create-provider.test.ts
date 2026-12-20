import { afterEach, describe, expect, it } from "vitest";
import { createProvider } from "./create-provider.ts";

const KEYS = ["CHIME_PROVIDER", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY"] as const;
const saved: Record<string, string | undefined> = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

function setEnv(values: Partial<Record<(typeof KEYS)[number], string>>) {
  for (const key of KEYS) {
    if (key in values) {
      process.env[key] = values[key];
    } else {
      delete process.env[key];
    }
  }
}

describe("createProvider", () => {
  afterEach(() => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it("picks openrouter when only its key is set", () => {
    setEnv({ OPENROUTER_API_KEY: "or-key" });
    expect(createProvider().name).toBe("openrouter");
  });

  it("picks anthropic when only its key is set", () => {
    setEnv({ ANTHROPIC_API_KEY: "an-key" });
    expect(createProvider().name).toBe("anthropic");
  });

  it("prefers openrouter when both keys are set and nothing is explicit", () => {
    setEnv({ OPENROUTER_API_KEY: "or-key", ANTHROPIC_API_KEY: "an-key" });
    expect(createProvider().name).toBe("openrouter");
  });

  it("an explicit CHIME_PROVIDER overrides key-presence, even against the other provider's key being set", () => {
    setEnv({ CHIME_PROVIDER: "anthropic", OPENROUTER_API_KEY: "or-key", ANTHROPIC_API_KEY: "an-key" });
    expect(createProvider().name).toBe("anthropic");
  });

  it("rejects an unknown CHIME_PROVIDER value", () => {
    setEnv({ CHIME_PROVIDER: "gpt5", OPENROUTER_API_KEY: "or-key" });
    expect(() => createProvider()).toThrow(/Unknown CHIME_PROVIDER/);
  });

  it("falls through to openrouter's own error message when no key is set", () => {
    setEnv({});
    expect(() => createProvider()).toThrow(/OPENROUTER_API_KEY is not set/);
  });
});
