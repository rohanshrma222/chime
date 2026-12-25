import { render } from "ink";
import type { ConfirmOutcome, ConfirmRequest } from "@chime/core";
import { ConfirmPrompt } from "./components/ConfirmPrompt.tsx";

/** Asks one question before the REPL is on screen. Ctrl+C counts as aborting. */
export async function askInTerminal(request: ConfirmRequest): Promise<ConfirmOutcome> {
  if (!process.stdin.isTTY) {
    return "denied"; // nobody is there to answer
  }
  let outcome: ConfirmOutcome = "aborted";
  const instance = render(
    <ConfirmPrompt state={{ request, resolve: (answer) => (outcome = answer) }} onDone={() => instance.unmount()} />,
  );
  await instance.waitUntilExit();
  return outcome;
}
