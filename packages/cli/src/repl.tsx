import { render } from "ink";
import type { AgentLoop, ConfirmFn, Message, ToolCall, Usage } from "@chime/core";
import { App } from "./components/App.tsx";

export interface ReplHooks {
  confirm: ConfirmFn;
  onToolCall: (call: ToolCall) => void;
  onUsage: (usage: Usage) => void;
  signal: AbortSignal;
}

export interface ReplCallbacks {
  onTurnEnd?: (messages: Message[]) => void | Promise<void>;
}

export interface ReplStatus {
  cwd: string;
  sessionId: string;
  model: string;
}

export async function startRepl(
  createAgent: (hooks: ReplHooks) => AgentLoop,
  status: ReplStatus,
  callbacks: ReplCallbacks = {},
): Promise<void> {
  if (!process.stdin.isTTY) {
    throw new Error("Interactive chat needs a real terminal (stdin is not a TTY).");
  }

  const controller = new AbortController();
  const instance = render(
    <App
      status={status}
      signal={controller.signal}
      createAgent={createAgent}
      onTurnEnd={callbacks.onTurnEnd}
      onQuit={() => controller.abort()}
    />,
  );
  await instance.waitUntilExit();
}
