import { listSessions, type SessionSummary, type Usage } from "@chime/core";
import { SLASH_COMMANDS } from "./slash-commands.ts";

export interface LocalCommandStatus {
  cwd: string;
  sessionId: string;
  model: string;
  usage: Usage;
}

export type LocalCommandResult =
  | { kind: "none" }
  | { kind: "clear" }
  | { kind: "text"; text: string };

export function formatHelp(): string {
  const lines = SLASH_COMMANDS.map((c) => `- \`${c.name}\` — ${c.description}`);
  return [
    "**Commands**",
    ...lines,
    "",
    "**Writing a message**",
    "- Enter sends.",
    "- Ctrl+J inserts a newline without sending (most terminals).",
    "- Wrapping a message in triple backticks lets it span several Enter presses before it sends.",
  ].join("\n");
}

export function formatStatus(status: LocalCommandStatus): string {
  const cost = status.usage.costUsd !== undefined ? `, $${status.usage.costUsd.toFixed(4)}` : "";
  return [
    `- cwd: \`${status.cwd}\``,
    `- model: \`${status.model}\``,
    `- session: \`${status.sessionId}\``,
    `- usage: \`${status.usage.inputTokens} in / ${status.usage.outputTokens} out${cost}\``,
  ].join("\n");
}

export function formatSessionList(sessions: SessionSummary[]): string {
  if (sessions.length === 0) return "No saved sessions.";
  return sessions
    .map((s) => `- \`${s.id}\` — ${s.messageCount} msgs — ${s.cwd} (updated ${s.updatedAt})`)
    .join("\n");
}

/** Recognizes the exact-match slash commands handled locally (never sent to the model). */
export async function resolveLocalCommand(
  text: string,
  status: LocalCommandStatus,
): Promise<LocalCommandResult> {
  switch (text.trim()) {
    case "/help":
      return { kind: "text", text: formatHelp() };
    case "/clear":
      return { kind: "clear" };
    case "/status":
      return { kind: "text", text: formatStatus(status) };
    case "/sessions":
      return { kind: "text", text: formatSessionList(await listSessions()) };
    default:
      return { kind: "none" };
  }
}
