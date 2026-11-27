export interface InputBufferState {
  pending: string[];
  openFence: boolean;
}

export const emptyInputBuffer: InputBufferState = { pending: [], openFence: false };

const FENCE = /^```/;

export interface PushLineResult {
  state: InputBufferState;
  submit?: string;
}

/**
 * A line that is exactly "```" (ignoring surrounding whitespace, any leading
 * language tag like "```ts" also toggles it since only the leading backticks
 * matter) opens a block; the next such line closes it. A line ending in "\"
 * (while not already inside a fence) continues onto the next line instead of
 * submitting. Everything accumulated is joined with "\n" and handed back once
 * neither condition holds.
 */
export function pushLine(state: InputBufferState, line: string): PushLineResult {
  const togglesFence = FENCE.test(line.trim());
  const continues = line.endsWith("\\") && !state.openFence;
  const stored = continues ? line.slice(0, -1) : line;

  const openFence = togglesFence ? !state.openFence : state.openFence;
  const pending = [...state.pending, stored];

  if (openFence || continues) {
    return { state: { pending, openFence } };
  }
  const submit = pending.join("\n").trim();
  return submit === "" ? { state: emptyInputBuffer } : { state: emptyInputBuffer, submit };
}
