import { render } from "ink-testing-library";
import { describe, expect, it } from "vitest";
import type { ConfirmOutcome } from "@chime/core";
import { ConfirmPrompt, type ConfirmState } from "./ConfirmPrompt.tsx";

function pending(): { state: ConfirmState; result: Promise<ConfirmOutcome> } {
  let resolve!: (outcome: ConfirmOutcome) => void;
  const result = new Promise<ConfirmOutcome>((r) => {
    resolve = r;
  });
  return { state: { request: { toolName: "edit_file", summary: "Edit foo.ts\n- old\n+ new" }, resolve }, result };
}

describe("ConfirmPrompt", () => {
  it("resolves 'approved' on 'y'", async () => {
    const { state, result } = pending();
    const { stdin } = render(<ConfirmPrompt state={state} onDone={() => {}} />);
    stdin.write("y");
    expect(await result).toBe("approved");
  });

  it("resolves 'denied' on 'n'", async () => {
    const { state, result } = pending();
    const { stdin } = render(<ConfirmPrompt state={state} onDone={() => {}} />);
    stdin.write("n");
    expect(await result).toBe("denied");
  });

  it("defaults to 'denied' on plain Enter, matching today's [y/N] default", async () => {
    const { state, result } = pending();
    const { stdin } = render(<ConfirmPrompt state={state} onDone={() => {}} />);
    stdin.write("\r");
    expect(await result).toBe("denied");
  });

  it("resolves 'aborted' (distinct from 'denied') on Escape", async () => {
    const { state, result } = pending();
    const { stdin } = render(<ConfirmPrompt state={state} onDone={() => {}} />);
    stdin.write("\x1b");
    expect(await result).toBe("aborted");
  });

  it("calls onDone exactly once after resolving", async () => {
    const { state, result } = pending();
    let doneCalls = 0;
    const { stdin } = render(<ConfirmPrompt state={state} onDone={() => (doneCalls += 1)} />);
    stdin.write("y");
    await result;
    expect(doneCalls).toBe(1);
  });

  it("renders the colorized diff lines and the tool name", () => {
    const { state } = pending();
    const { lastFrame } = render(<ConfirmPrompt state={state} onDone={() => {}} />);
    const frame = lastFrame();
    expect(frame).toContain("edit_file");
    expect(frame).toContain("- old");
    expect(frame).toContain("+ new");
  });
});
