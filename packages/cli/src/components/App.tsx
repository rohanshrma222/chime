import { useCallback, useRef, useState } from "react";
import { Box, Text, useApp, useInput } from "ink";
import Spinner from "ink-spinner";
import type { AgentLoop, ConfirmOutcome, Message, ToolCall, Usage } from "@chime/core";
import type { ReplHooks, ReplStatus } from "../repl.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { ConfirmPrompt, type ConfirmState } from "./ConfirmPrompt.tsx";
import { MessageView } from "./MessageView.tsx";
import { InputBar } from "./InputBar.tsx";
import { loadHistory, appendHistory } from "../history.ts";
import { resolveLocalCommand } from "../local-commands.ts";

interface Turn {
  id: number;
  you: string;
  chimeText: string;
  settled: boolean;
  toolLines: string[];
  error?: string;
}

export interface AppProps {
  status: ReplStatus;
  signal: AbortSignal;
  createAgent: (hooks: ReplHooks) => AgentLoop;
  onTurnEnd?: (messages: Message[]) => void | Promise<void>;
  onQuit: () => void;
}

function shorten(input: Record<string, unknown>): string {
  const json = JSON.stringify(input);
  return json.length > 80 ? `${json.slice(0, 80)}…` : json;
}

export function App({ status, signal, createAgent, onTurnEnd, onQuit }: AppProps) {
  const { exit } = useApp();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [usage, setUsage] = useState<Usage>({ inputTokens: 0, outputTokens: 0 });
  const nextId = useRef(0);

  // Fire-and-forget on mount; a brief "no history yet" flash on the very first render
  // is an acceptable cost given how fast a local file read is.
  useState(() => {
    void loadHistory().then(setHistory);
    return null;
  });

  const confirm = useCallback(
    (request: { toolName: string; summary: string }) =>
      new Promise<ConfirmOutcome>((resolve) => setConfirmState({ request, resolve })),
    [],
  );

  const onToolCall = useCallback((call: ToolCall) => {
    setTurns((prev) => {
      const last = prev.at(-1);
      if (!last) return prev;
      return [
        ...prev.slice(0, -1),
        { ...last, toolLines: [...last.toolLines, `↳ ${call.name} ${shorten(call.input)}`] },
      ];
    });
  }, []);

  // Built exactly once, matching how the old readline-based repl.ts created the agent
  // exactly once per process.
  const agentRef = useRef<AgentLoop | null>(null);
  if (!agentRef.current) {
    agentRef.current = createAgent({ confirm, onToolCall, onUsage: setUsage, signal });
  }
  const agent = agentRef.current;

  useInput((input, key) => {
    if (key.ctrl && input === "c") {
      onQuit();
      exit();
    }
  });

  const submit = useCallback(
    async (text: string) => {
      void appendHistory(text);
      setHistory((prev) => [...prev, text]);

      // /help, /clear, /status, /sessions are handled here and never reach the model.
      // /exit is handled a step earlier, inside InputBar, before onSubmit is even called.
      const local = await resolveLocalCommand(text, { ...status, usage });
      if (local.kind === "clear") {
        setTurns([]);
        return;
      }
      if (local.kind === "text") {
        setTurns((prev) => [
          ...prev,
          { id: nextId.current++, you: text, chimeText: local.text, settled: true, toolLines: [] },
        ]);
        return;
      }

      const id = nextId.current++;
      setTurns((prev) => [...prev, { id, you: text, chimeText: "", settled: false, toolLines: [] }]);
      setBusy(true);

      const patch = (fn: (t: Turn) => Turn) =>
        setTurns((prev) => {
          const last = prev.at(-1);
          return last && last.id === id ? [...prev.slice(0, -1), fn(last)] : prev;
        });

      try {
        await agent.run(text, (chunk) => patch((t) => ({ ...t, chimeText: t.chimeText + chunk })));
      } catch (error) {
        patch((t) => ({ ...t, error: error instanceof Error ? error.message : String(error) }));
      } finally {
        patch((t) => ({ ...t, settled: true }));
        setBusy(false);
        await onTurnEnd?.(agent.messages);
      }
    },
    [agent, onTurnEnd, status, usage],
  );

  return (
    <Box flexDirection="column">
      <StatusBar {...status} usage={usage} />
      {turns.map((t) => (
        <Box key={t.id} flexDirection="column" borderStyle="round" borderColor="gray" marginY={1} paddingX={1}>
          <Text color="cyan">you › {t.you}</Text>
          {t.toolLines.map((line, i) => (
            <Text key={i} dimColor>
              {line}
            </Text>
          ))}
          <MessageView text={t.chimeText} settled={t.settled} />
          {t.error && <Text color="red">[error] {t.error}</Text>}
        </Box>
      ))}
      {busy && (
        <Text color="green">
          <Spinner type="dots" /> thinking…
        </Text>
      )}
      {confirmState && <ConfirmPrompt state={confirmState} onDone={() => setConfirmState(null)} />}
      {!confirmState && !busy && (
        <InputBar
          history={history}
          onSubmit={submit}
          onExit={() => {
            onQuit();
            exit();
          }}
        />
      )}
    </Box>
  );
}
