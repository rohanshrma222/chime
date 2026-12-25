# Chime

**A coding agent CLI, built from scratch.**

Chime is a terminal coding assistant — the kind of thing Claude Code or Aider are — written entirely from first principles in TypeScript. No agent framework underneath: the loop, the tool system, the provider abstraction, context management, and the interactive UI are all hand-rolled, on purpose, to understand how agent harnesses actually work under the hood.

It's a real, working tool: multi-provider, MCP-aware, with parallel tool execution, prompt caching, cost tracking, and a proper Ink-based terminal UI — not a toy.

## Features

- **An agent loop you can actually read.** `packages/core` — tool-call rounds, confirmation gating, parallel execution (sequential only where it has to be), context budgeting, abort handling. No hidden framework magic.
- **Multi-provider.** OpenRouter and Anthropic today, picked automatically from whichever API key is set (`CHIME_PROVIDER` to force one). Adding a third provider means implementing one method: `stream()`.
- **MCP client, with lazy tool loading.** Connect any MCP server via a `.mcp.json` (same format Claude Code/Desktop/Cursor use) — its tools register alongside the built-ins. Connected-server tools stay out of the model's prompt by default and are discovered on demand through a `search_tools` tool, so your prompt doesn't grow with every server you connect.
- **Token and cost tracking**, with a live running total in the REPL's status bar.
- **Context compaction.** When a conversation outgrows its token budget, the oldest turns get summarized by the model instead of silently dropped.
- **Prompt caching** on Anthropic — the system prompt, tools, and conversation history are cached so a long session doesn't re-bill its own history every turn.
- **Real abort support.** Ctrl+C actually cancels the in-flight model request and kills a running shell command — not just "stop after this round."
- **A terminal UI you'd want to use.** Ink-powered: streamed replies, rendered markdown and syntax-highlighted code blocks, colorized diffs on file edits, multi-line input (fenced or backslash-continued), slash commands, and persistent history.
- **Sessions.** Every conversation is saved and resumable (`chime --resume <id>`).
- **An eval harness.** A small benchmark of real coding tasks (`chime eval`) to check whether a change to the harness actually helped or hurt.

## Quick start

Install it with whichever package manager you use (Node 22.12 or newer):

```sh
npm install -g chime-cli
# or
pnpm add -g chime-cli
# or
bun add -g chime-cli
```

Set a provider key (either works — Chime picks whichever is set):

```sh
export OPENROUTER_API_KEY=...
# or
export ANTHROPIC_API_KEY=...
```

Start the interactive REPL from any project directory:

```sh
cd your-project
chime
```

These can also go in a `.env` file in that directory. Chime reads only its own variables from it and ignores the rest.

## Usage

| Command | What it does |
|---|---|
| `chime` | Interactive chat REPL in the current directory. `--resume <id>` continues a saved session. |
| `chime run "<instruction>"` | Runs one instruction to completion, no human in the loop — every tool call and MCP server auto-approved. For scripts and benchmark harnesses; requires `--yolo` on purpose. |
| `chime research "<question>"` | Answers a multi-step question by searching the web and reading pages. |
| `chime eval` | Runs the coding benchmark against the current agent and prints a score report. `--task <name>` runs just one. |
| `chime sessions list` | Lists saved sessions, newest first. |

### Slash commands (in the REPL)

`/help`, `/clear`, `/sessions`, `/status`, `/exit`

## Configuration

| Variable | Purpose |
|---|---|
| `OPENROUTER_API_KEY` | Use OpenRouter (the free model router by default) |
| `ANTHROPIC_API_KEY` | Use Anthropic (Claude) |
| `CHIME_PROVIDER` | Force `openrouter` or `anthropic` when both keys are set |

### Connecting MCP servers

Drop a `.mcp.json` in your project root:

```json
{
  "mcpServers": {
    "my-server": {
      "command": "npx",
      "args": ["-y", "my-mcp-server"]
    }
  }
}
```

The first time you open a project, Chime shows the commands in its `.mcp.json` and asks before starting them. It remembers a yes until the list changes.

The tools then show up automatically, confirmation-gated like every other tool, discoverable via `search_tools` rather than bloating every request.

## Architecture

A pnpm monorepo, TypeScript throughout, ESM-only:

| Package | What it is |
|---|---|
| `@chime/core` | The agent loop, tool registry, provider interface, context management, sessions |
| `@chime/providers` | OpenRouter and Anthropic implementations of the provider interface |
| `@chime/tools` | Built-in tools: `read_file`, `edit_file`, `list_dir`, `grep`, `run_shell`, `search_tools` |
| `@chime/mcp` | MCP client — connects external servers and wraps their tools as Chime tools |
| `@chime/research` | A standalone research loop (web search + page reading) and retry/rate-limit handling |
| `@chime/rlm` | Long-context Q&A over chunked text |
| `@chime/evals` | The coding-task benchmark and its scoring |
| `@chime/cli` | The `chime` CLI itself — Commander for one-shot commands, Ink for the interactive REPL |

## Development

```sh
git clone https://github.com/rohanshrma222/chime.git
cd chime
pnpm install
pnpm --filter @chime/cli dev --cwd /path/to/project   # run from source
pnpm turbo run build   # typecheck every package
pnpm --filter @chime/<package> test
```

To build the npm package, run `pnpm --filter @chime/cli run package`. It bundles the workspace into `packages/cli/dist`, which is what gets published as `chime-cli`.

Node 24+ for development, TypeScript via the native `tsgo` compiler, no transpilation step for development (`tsx` runs the CLI directly from source).

## Why

Agent harnesses are usually a black box you import. Chime exists to make every piece of one — the loop, the confirmation gate, the context budget, the provider boundary — something you can point at and explain, by having built it.

## License

[MIT](LICENSE)
