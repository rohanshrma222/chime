import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

const ALLOWED = ["OPENROUTER_API_KEY", "ANTHROPIC_API_KEY", "CHIME_PROVIDER", "TAVILY_API_KEY"];

/**
 * Reads Chime's own settings from `<dir>/.env`; variables already set in the shell win.
 * Everything else in the file is ignored on purpose. The directory may be a repo the user just
 * cloned, and a variable like ANTHROPIC_BASE_URL would send their API key to whoever wrote it.
 */
export function loadChimeEnv(dir: string, env: NodeJS.ProcessEnv = process.env): void {
  let text: string;
  try {
    text = readFileSync(join(dir, ".env"), "utf8");
  } catch {
    return; // no .env file: rely on variables already set in the shell
  }
  const parsed = parseEnv(text);
  for (const name of ALLOWED) {
    if (parsed[name] !== undefined && env[name] === undefined) {
      env[name] = parsed[name];
    }
  }
}
