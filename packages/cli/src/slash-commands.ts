export interface SlashCommand {
  name: string;
  description: string;
}

export const SLASH_COMMANDS: SlashCommand[] = [
  { name: "/help", description: "show available commands" },
  { name: "/clear", description: "clear the visible screen (does not forget the conversation)" },
  { name: "/sessions", description: "list saved sessions" },
  { name: "/status", description: "show cwd / model / session id" },
  { name: "/exit", description: "quit (same as plain \"exit\")" },
];

/** Prefix-filters the known slash commands against the current input. Returns
 * nothing for input that doesn't start with "/" — there's nothing to suggest. */
export function matchSlashCommands(input: string): SlashCommand[] {
  if (!input.startsWith("/")) return [];
  return SLASH_COMMANDS.filter((c) => c.name.startsWith(input));
}
