import { Box, Text } from "ink";

export interface StatusBarProps {
  cwd: string;
  sessionId: string;
  model: string;
}

export function StatusBar({ cwd, sessionId, model }: StatusBarProps) {
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text dimColor>cwd: {cwd}</Text>
      <Text dimColor>model: {model}</Text>
      <Text dimColor>session: {sessionId}</Text>
    </Box>
  );
}
