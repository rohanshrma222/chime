import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { Command } from "commander";
import chalk from "chalk";
import {
  AgentLoop,
  createSessionId,
  defaultSkillDirs,
  formatSkillsForPrompt,
  listSessions,
  loadSession,
  loadSkills,
  saveSession,
  type Message,
  type Skill,
  type ToolRegistry,
} from "@chime/core";
import { createProvider } from "@chime/providers";
import { runResearch, withRetry } from "@chime/research";
import { createDefaultRegistry, createLoadSkillTool } from "@chime/tools";
import { allTasks, buildReport, formatHumanReadable, runEval } from "@chime/evals";
import { renderMarkdownToAnsi } from "./markdown-ansi.ts";
import packageJson from "../package.json" with { type: "json" };
import { loadChimeEnv } from "./env-file.ts";
import { askInTerminal } from "./ask.tsx";
import { connectConfiguredMcpServers } from "./mcp-setup.ts";
import { approveMcpServers } from "./mcp-trust.ts";
import { startRepl } from "./repl.tsx";

loadChimeEnv(process.cwd());

function buildSystemPrompt(cwd: string, skills: Skill[]): string {
  const shell = process.platform === "win32" ? "cmd.exe" : "/bin/sh";
  const base = [
    "You are Chime, a concise and helpful coding assistant working in the user's terminal.",
    `Working directory: ${cwd}`,
    `Platform: ${process.platform}. Shell commands run through ${shell}.`,
    "Look at files with your tools before changing them, make small edits, and run the project's tests to check your work.",
    "For a long or multi-step task, keep a simple checklist at .chime/tasks.json (a JSON array of " +
      '{ "description": string, "done": boolean }) and update it with your file tools as each item finishes. ' +
      "It survives even when older turns of this conversation get compacted into a summary, so re-read it " +
      "instead of trusting your memory of what's done — and don't mark an item done until you've actually " +
      "verified it works, not just that you made the change.",
  ].join("\n");
  return base + formatSkillsForPrompt(skills);
}

/** Loads `.chime/skills/` (project, then global) and, if any were found, registers the
 * `load_skill` tool that reads one by name. Returns the skills so the system prompt can list them. */
async function loadProjectSkills(cwd: string, tools: ToolRegistry): Promise<Skill[]> {
  const skills = await loadSkills(defaultSkillDirs(cwd));
  if (skills.length > 0) {
    tools.register(createLoadSkillTool(skills));
  }
  return skills;
}

const program = new Command()
  .name("chime")
  .description("Coding agent CLI harness")
  .version(packageJson.version, "-v, --version");

program
  .command("sessions")
  .description("Manage saved sessions")
  .command("list")
  .description("List saved sessions, newest first")
  .action(async () => {
    const sessions = await listSessions();
    if (sessions.length === 0) {
      console.log(chalk.dim("No saved sessions."));
      return;
    }
    for (const s of sessions) {
      console.log(`${chalk.cyan(s.id)}  ${s.messageCount} msgs  ${chalk.dim(s.cwd)}  (updated ${s.updatedAt})`);
    }
  });

program
  .command("research <question>")
  .description("Answer a multi-step question by researching the web (and this codebase)")
  .action(async (question: string) => {
    const provider = withRetry(createProvider().provider);
    const result = await runResearch(provider, question);
    console.log(renderMarkdownToAnsi(result.answer));
    console.log(chalk.dim(`\n(scratchpad: ${result.scratchpadPath})`));
  });

program
  .command("eval")
  .description("Run the coding benchmark against the current agent and print a score report")
  .option("--task <name>", "run only this one task (by name)")
  .action(async (options: { task?: string }) => {
    const tasks = options.task ? allTasks.filter((t) => t.name === options.task) : allTasks;
    if (options.task && tasks.length === 0) {
      throw new Error(`No eval task named "${options.task}". Known tasks: ${allTasks.map((t) => t.name).join(", ")}`);
    }

    const provider = withRetry(createProvider().provider);
    const results = await runEval(provider, tasks);
    const report = buildReport(results);

    console.log(formatHumanReadable(report));
    console.log(chalk.dim(`\n${JSON.stringify(report)}`));
  });

program
  .command("run <instruction>")
  .description(
    "Run one instruction to completion with no TTY and no human in the loop — every tool call " +
      "(including edit_file and shell) is auto-approved, and so are the project's MCP servers. For scripting and benchmark harnesses " +
      "(e.g. Terminal-Bench), never for a real project you care about: requires --yolo to run at all.",
  )
  .option("--workdir <dir>", "directory the agent works in", process.cwd())
  .option("--max-rounds <n>", "maximum tool-call rounds before giving up", "20")
  .option("--yolo", "actually auto-approve every tool call (required — this command refuses to run without it)")
  .action(async (instruction: string, options: { workdir: string; maxRounds: string; yolo?: boolean }) => {
    if (!options.yolo) {
      throw new Error(
        "chime run auto-approves every tool call with no human watching — pass --yolo to confirm that's what you want.",
      );
    }
    const cwd = resolve(options.workdir);
    if (!(await stat(cwd).catch(() => null))?.isDirectory()) {
      throw new Error(`--cwd is not a directory: ${cwd}`);
    }
    const provider = withRetry(createProvider().provider);
    const tools = createDefaultRegistry();
    const closeMcpServers = await connectConfiguredMcpServers(
      cwd,
      tools,
      (message) => process.stderr.write(chalk.yellow(`[mcp] ${message}\n`)),
      async () => true, // --yolo covers this too
    );
    const skills = await loadProjectSkills(cwd, tools);
    const controller = new AbortController();
    const loop = new AgentLoop(provider, tools, buildSystemPrompt(cwd, skills), {
      cwd,
      maxRounds: Number(options.maxRounds),
      confirm: async () => "approved",
      onToolCall: (call) => {
        process.stderr.write(chalk.dim(`↳ ${call.name} ${JSON.stringify(call.input)}\n`));
      },
      signal: controller.signal,
    });

    try {
      await loop.run(instruction, (chunk) => process.stdout.write(chunk));
    } finally {
      await closeMcpServers();
    }
    process.stdout.write("\n");
    const { inputTokens, outputTokens, costUsd } = loop.usage;
    const cost = costUsd !== undefined ? `, $${costUsd.toFixed(4)}` : "";
    process.stderr.write(chalk.dim(`[usage] ${inputTokens} in / ${outputTokens} out${cost}\n`));
  });

program
  .option("--cwd <dir>", "directory the agent works in", process.cwd())
  .option("--resume <id>", "resume a previous session by id")
  .action(async (options: { cwd: string; resume?: string }) => {
    let cwd: string;
    let initialMessages: Message[] | undefined;
    let sessionId: string;

    if (options.resume) {
      const session = await loadSession(options.resume);
      cwd = session.cwd;
      initialMessages = session.messages;
      sessionId = session.id;
      console.log(
        chalk.dim(`Resuming session ${sessionId} (${session.messages.length} messages, cwd: ${cwd})\n`),
      );
    } else {
      cwd = resolve(options.cwd);
      if (!(await stat(cwd).catch(() => null))?.isDirectory()) {
        throw new Error(`--cwd is not a directory: ${cwd}`);
      }
      sessionId = createSessionId();
      console.log(chalk.dim(`Session: ${sessionId}\n`));
    }

    const { provider, model } = createProvider();
    const tools = createDefaultRegistry();
    const closeMcpServers = await connectConfiguredMcpServers(
      cwd,
      tools,
      (message) => console.error(chalk.yellow(`[mcp] ${message}`)),
      (servers) => approveMcpServers(cwd, servers, askInTerminal),
    );
    const skills = await loadProjectSkills(cwd, tools);
    try {
      await startRepl(
        (hooks) =>
          new AgentLoop(provider, tools, buildSystemPrompt(cwd, skills), {
            cwd,
            initialMessages,
            compact: true,
            ...hooks,
          }),
        { cwd, sessionId, model },
        { onTurnEnd: (messages) => saveSession(sessionId, cwd, messages) },
      );
    } finally {
      await closeMcpServers();
    }
  });

program.parseAsync().catch((error) => {
  console.error(chalk.red(error instanceof Error ? error.message : String(error)));
  // Not process.exit(): on Windows that can crash Node while a finished request is still closing.
  process.exitCode = 1;
});
