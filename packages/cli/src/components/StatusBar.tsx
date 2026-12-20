import { Box, Text } from "ink";
import type { Usage } from "@chime/core";

export interface StatusBarProps {
  cwd: string;
  sessionId: string;
  model: string;
  usage: Usage;
}

export function StatusBar({ cwd, sessionId, model, usage }: StatusBarProps) {
  const cost = usage.costUsd !== undefined ? `, $${usage.costUsd.toFixed(4)}` : "";
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text dimColor>cwd: {cwd}</Text>
      <Text dimColor>model: {model}</Text>
      <Text dimColor>session: {sessionId}</Text>
      <Text dimColor>
        usage: {usage.inputTokens} in / {usage.outputTokens} out{cost}
      </Text>
    </Box>
  );
}
