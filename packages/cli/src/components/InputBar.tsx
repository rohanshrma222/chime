import { useCallback, useState } from "react";
import { Box, Text, useInput } from "ink";
import TextInput from "ink-text-input";
import { emptyInputBuffer, pushLine, type InputBufferState } from "../input-buffer.ts";
import { matchSlashCommands } from "../slash-commands.ts";

export interface InputBarProps {
  history: string[];
  onSubmit: (text: string) => void;
  onExit: () => void;
}

export function InputBar({ history, onSubmit, onExit }: InputBarProps) {
  const [value, setValue] = useState("");
  const [buffer, setBuffer] = useState<InputBufferState>(emptyInputBuffer);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);

  // ink-text-input only claims left/right/backspace/delete internally — it has no
  // concept of history, so this sibling hook seeing the same keypress is a non-conflict
  // (verified manually, see the UI plan's "Manual only" verification list).
  useInput((_input, key) => {
    if (key.upArrow && history.length > 0) {
      const next = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(next);
      setValue(history[next] ?? "");
    } else if (key.downArrow && historyIndex !== null) {
      const next = historyIndex + 1;
      if (next >= history.length) {
        setHistoryIndex(null);
        setValue("");
      } else {
        setHistoryIndex(next);
        setValue(history[next] ?? "");
      }
    }
  });

  const handleSubmit = useCallback(
    (line: string) => {
      setHistoryIndex(null);
      if (buffer.pending.length === 0 && line.trim() === "/exit") {
        onExit();
        return;
      }
      const { state, submit } = pushLine(buffer, line);
      setBuffer(state);
      setValue("");
      if (submit !== undefined) onSubmit(submit);
    },
    [buffer, onSubmit, onExit],
  );

  const suggestions = matchSlashCommands(value);

  return (
    <Box flexDirection="column">
      {suggestions.length > 0 && (
        <Box flexDirection="column" paddingLeft={2}>
          {suggestions.map((s) => (
            <Text key={s.name} dimColor>
              {s.name} — {s.description}
            </Text>
          ))}
        </Box>
      )}
      <Box>
        <Text color={buffer.openFence ? "magenta" : "cyan"}>{buffer.openFence ? "... › " : "you › "}</Text>
        <TextInput value={value} onChange={setValue} onSubmit={handleSubmit} />
      </Box>
    </Box>
  );
}
