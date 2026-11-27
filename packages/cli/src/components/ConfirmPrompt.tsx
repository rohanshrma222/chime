import { Box, Text, useInput } from "ink";
import type { ConfirmOutcome } from "@chime/core";
import { colorizeDiff } from "../diff-color.ts";

export interface ConfirmState {
  request: { toolName: string; summary: string };
  resolve: (outcome: ConfirmOutcome) => void;
}

export function ConfirmPrompt({ state, onDone }: { state: ConfirmState; onDone: () => void }) {
  useInput((input, key) => {
    if (key.escape) {
      state.resolve("aborted");
      onDone();
    } else if (input.toLowerCase() === "y") {
      state.resolve("approved");
      onDone();
    } else if (input.toLowerCase() === "n" || key.return) {
      state.resolve("denied"); // Enter alone = default-deny, matches today's [y/N]
      onDone();
    }
  });

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="yellow" paddingX={1}>
      <Text color="yellow">[{state.request.toolName}] wants to:</Text>
      {colorizeDiff(state.request.summary).map((line, i) => (
        <Text key={i} color={line.color}>
          {line.text}
        </Text>
      ))}
      <Text color="yellow">Allow? [y/N] (Esc to abort)</Text>
    </Box>
  );
}
