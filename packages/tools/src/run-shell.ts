import { spawn } from "node:child_process";
import { z } from "zod";
import type { Tool } from "@chime/core";

const DEFAULT_TIMEOUT_SECONDS = 30;
const MAX_CAPTURE_CHARS = 1_000_000;
const MAX_RETURN_CHARS = 20_000;

const schema = z.object({
  command: z.string().describe("The shell command to run, in the working directory"),
  timeout_seconds: z
    .number()
    .int()
    .positive()
    .max(300)
    .optional()
    .describe(`Kill the command after this many seconds (default ${DEFAULT_TIMEOUT_SECONDS})`),
});

function clip(output: string): string {
  if (output.length <= MAX_RETURN_CHARS) {
    return output;
  }
  const half = MAX_RETURN_CHARS / 2;
  const omitted = output.length - MAX_RETURN_CHARS;
  return `${output.slice(0, half)}\n[... ${omitted} characters omitted ...]\n${output.slice(-half)}`;
}

// Strips anything that looks like a credential, not just today's known keys,
// so a future provider/service key doesn't leak the same way this one did.
const SECRET_ENV_PATTERN = /(API_KEY|_TOKEN|_SECRET)$/i;

function sanitizedEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!SECRET_ENV_PATTERN.test(key)) {
      env[key] = value;
    }
  }
  return env;
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) {
    return;
  }
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    process.kill(pid);
  }
}

export const runShellTool: Tool<z.infer<typeof schema>> = {
  name: "run_shell",
  description:
    "Run a shell command in the working directory and return its exit code and combined output. " +
    "Use it to run tests, builds, or other commands.",
  inputSchema: schema,
  requiresConfirmation: true,
  // Shell commands share a cwd and environment and are often order-dependent
  // (one sets up state the next relies on) — never run two concurrently.
  sequential: true,
  preview: ({ command }) => `Run: ${command}`,
  execute({ command, timeout_seconds }, ctx) {
    const timeoutSeconds = timeout_seconds ?? DEFAULT_TIMEOUT_SECONDS;

    if (ctx.signal?.aborted) {
      return Promise.resolve("Aborted before it started running.");
    }

    return new Promise((resolve) => {
      const child = spawn(command, { cwd: ctx.cwd, env: sanitizedEnv(), shell: true, stdio: ["ignore", "pipe", "pipe"] });

      let output = "";
      let timedOut = false;
      let aborted = false;
      const collect = (chunk: Buffer) => {
        if (output.length < MAX_CAPTURE_CHARS) {
          output += chunk.toString();
        }
      };
      child.stdout.on("data", collect);
      child.stderr.on("data", collect);

      const timer = setTimeout(() => {
        timedOut = true;
        killTree(child.pid);
      }, timeoutSeconds * 1000);

      const onAbort = () => {
        aborted = true;
        killTree(child.pid);
      };
      ctx.signal?.addEventListener("abort", onAbort);
      const cleanup = () => {
        clearTimeout(timer);
        ctx.signal?.removeEventListener("abort", onAbort);
      };

      child.on("error", (error) => {
        cleanup();
        resolve(`Error: ${error.message}`);
      });
      child.on("close", (code) => {
        cleanup();
        const status = aborted ? "Aborted and killed" : timedOut ? `Timed out and was killed after ${timeoutSeconds}s` : `Exit code ${code}`;
        resolve(`${status}\n${clip(output)}`);
      });
    });
  },
};
