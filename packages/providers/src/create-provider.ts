import type { Provider } from "@chime/core";
import { OpenRouterProvider, MODEL as OPENROUTER_MODEL } from "./openrouter.ts";
import { AnthropicProvider, ANTHROPIC_MODEL } from "./anthropic.ts";

export type ProviderName = "openrouter" | "anthropic";

export interface ProviderChoice {
  name: ProviderName;
  provider: Provider;
  model: string;
}

/**
 * Picks a provider without the caller needing to know which API keys exist: an explicit
 * CHIME_PROVIDER wins; otherwise OPENROUTER_API_KEY wins if set (preserves today's default
 * with zero config changes), else ANTHROPIC_API_KEY; with neither, falls through to
 * OpenRouter so the error message stays the one users already know ("OPENROUTER_API_KEY is
 * not set") instead of a new, unexplained one.
 */
export function createProvider(): ProviderChoice {
  const explicit = process.env.CHIME_PROVIDER;
  if (explicit && explicit !== "openrouter" && explicit !== "anthropic") {
    throw new Error(`Unknown CHIME_PROVIDER "${explicit}" — expected "openrouter" or "anthropic".`);
  }

  const name: ProviderName =
    (explicit as ProviderName | undefined) ??
    (process.env.OPENROUTER_API_KEY ? "openrouter" : process.env.ANTHROPIC_API_KEY ? "anthropic" : "openrouter");

  if (name === "anthropic") {
    return { name, provider: new AnthropicProvider(), model: ANTHROPIC_MODEL };
  }
  return { name, provider: new OpenRouterProvider(), model: OPENROUTER_MODEL };
}
