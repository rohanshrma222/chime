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

const WINDOWS = process.platform === "win32";
const FORCE_KILL_AFTER_MS = 2_000;
const EXIT_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

/** Stops the shell and everything it started. Killing just the shell would leave its children running. */
function killTree(pid: number | undefined, signal: "SIGTERM" | "SIGKILL" = "SIGTERM"): void {
  if (pid === undefined) {
    return;
  }
  if (WINDOWS) {
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-pid, signal); // negative = the whole process group, which `detached` created
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") {
      throw error; // ESRCH: it had already exited
    }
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
      const child = spawn(command, {
        cwd: ctx.cwd,
        env: sanitizedEnv(),
        shell: true,
        stdio: ["ignore", "pipe", "pipe"],
        detached: !WINDOWS, // its own process group, so killTree can reach all of it
      });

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

      let forceKill: NodeJS.Timeout | undefined;
      const stop = () => {
        killTree(child.pid);
        if (!WINDOWS) {
          forceKill ??= setTimeout(() => killTree(child.pid, "SIGKILL"), FORCE_KILL_AFTER_MS);
        }
      };

      const timer = setTimeout(() => {
        timedOut = true;
        stop();
      }, timeoutSeconds * 1000);

      const onAbort = () => {
        aborted = true;
        stop();
      };
      ctx.signal?.addEventListener("abort", onAbort);

      // In its own group, the command no longer gets the terminal's Ctrl+C or hangup along with
      // Chime, so when one of those ends Chime, pass it on first.
      const onExitSignal = (signal: NodeJS.Signals) => {
        killTree(child.pid);
        cleanup();
        process.kill(process.pid, signal);
      };
      const cleanup = () => {
        clearTimeout(timer);
        clearTimeout(forceKill);
        ctx.signal?.removeEventListener("abort", onAbort);
        for (const signal of EXIT_SIGNALS) {
          process.removeListener(signal, onExitSignal);
        }
      };

      if (!WINDOWS) {
        for (const signal of EXIT_SIGNALS) {
          process.on(signal, onExitSignal);
        }
      }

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
