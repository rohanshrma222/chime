import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { ConfirmFn } from "@chime/core";
import type { McpServerConfig } from "@chime/mcp";

export function trustPath(baseDir: string = homedir()): string {
  return join(baseDir, ".chime", "trusted-mcp.json");
}

/** Project directory -> fingerprint of the server list that was approved there. */
async function loadTrusted(baseDir: string): Promise<Record<string, string>> {
  try {
    return JSON.parse(await readFile(trustPath(baseDir), "utf8")) as Record<string, string>;
  } catch {
    return {}; // missing or unreadable: nothing is trusted, so ask again
  }
}

/** Spells out control and invisible characters, so a hostile config can't hide part of a command. */
function visible(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`);
}

function quote(text: string): string {
  return /^[\w@%+=:,./\\-]+$/.test(text) ? text : visible(JSON.stringify(text));
}

export function describeServers(servers: McpServerConfig[]): string {
  return servers
    .flatMap(({ name, command, args = [], env = {}, cwd }) => [
      `${quote(name)}: ${[command, ...args].map(quote).join(" ")}`,
      ...(cwd ? [`    in ${quote(cwd)}`] : []),
      ...Object.entries(env).map(([key, value]) => `    with ${quote(key)}=${quote(String(value))}`),
    ])
    .join("\n");
}

/**
 * A project's `.mcp.json` lists commands to run, and a cloned repo can put anything there, so
 * nothing starts until the user has seen that exact list and said yes. The answer is remembered
 * per directory until the list changes. A "no" isn't remembered.
 */
export async function approveMcpServers(
  cwd: string,
  servers: McpServerConfig[],
  confirm: ConfirmFn,
  baseDir: string = homedir(),
): Promise<boolean> {
  const project = resolve(cwd);
  const fingerprint = createHash("sha256").update(JSON.stringify(servers)).digest("hex");
  if ((await loadTrusted(baseDir))[project] === fingerprint) {
    return true;
  }

  const outcome = await confirm({
    toolName: ".mcp.json",
    summary:
      `Start these MCP servers from ${visible(project)}:\n\n${describeServers(servers)}\n\n` +
      "They run as programs on your computer. Chime won't ask again here unless this list changes.",
  });
  if (outcome === "aborted") {
    throw new Error("Aborted.");
  }
  if (outcome === "denied") {
    return false;
  }

  await mkdir(dirname(trustPath(baseDir)), { recursive: true });
  const trusted = { ...(await loadTrusted(baseDir)), [project]: fingerprint };
  await writeFile(trustPath(baseDir), `${JSON.stringify(trusted, null, 2)}\n`, "utf8");
  return true;
}
