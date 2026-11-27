import { render } from "ink-testing-library";
import { describe, expect, it, vi } from "vitest";
import { InputBar } from "./InputBar.tsx";

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Writes one character at a time, yielding a tick between each. ink-text-input is a
 * controlled component — each keystroke's handler closes over the `value` prop from
 * its last committed render. Firing every stdin.write() back-to-back in one synchronous
 * loop outruns React's render cycle, so every keystroke sees the same stale value
 * instead of the one before it. A tick per character lets each render actually commit
 * before the next keystroke arrives, matching how a human typing (not instantly) works.
 */
async function type(stdin: { write: (data: string) => void }, text: string): Promise<void> {
  for (const char of text) {
    stdin.write(char);
    await tick();
  }
}

async function press(stdin: { write: (data: string) => void }, data: string): Promise<void> {
  stdin.write(data);
  await tick();
}

describe("InputBar", () => {
  it("submits a plain single-line message on Enter", async () => {
    const onSubmit = vi.fn();
    const { stdin } = render(<InputBar history={[]} onSubmit={onSubmit} onExit={() => {}} />);
    await type(stdin, "hello");
    await press(stdin, "\r");
    expect(onSubmit).toHaveBeenCalledWith("hello");
  });

  it("calls onExit for /exit instead of onSubmit", async () => {
    const onSubmit = vi.fn();
    const onExit = vi.fn();
    const { stdin } = render(<InputBar history={[]} onSubmit={onSubmit} onExit={onExit} />);
    await type(stdin, "/exit");
    await press(stdin, "\r");
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("buffers a fenced multi-line block across several Enter presses, then submits once as one message", async () => {
    const onSubmit = vi.fn();
    const { stdin } = render(<InputBar history={[]} onSubmit={onSubmit} onExit={() => {}} />);
    await type(stdin, "```");
    await press(stdin, "\r");
    expect(onSubmit).not.toHaveBeenCalled();
    await type(stdin, "const x = 1;");
    await press(stdin, "\r");
    expect(onSubmit).not.toHaveBeenCalled();
    await type(stdin, "```");
    await press(stdin, "\r");
    expect(onSubmit).toHaveBeenCalledWith("```\nconst x = 1;\n```");
  });

  it("shows slash-command suggestions while typing a partial command", async () => {
    const { stdin, lastFrame } = render(<InputBar history={[]} onSubmit={() => {}} onExit={() => {}} />);
    await type(stdin, "/s");
    const frame = lastFrame();
    expect(frame).toContain("/sessions");
    expect(frame).toContain("/status");
  });

  it("recalls the most recent history entry on up-arrow", async () => {
    const { stdin, lastFrame } = render(
      <InputBar history={["first message", "second message"]} onSubmit={() => {}} onExit={() => {}} />,
    );
    await press(stdin, "\u001B[A"); // up arrow
    expect(lastFrame()).toContain("second message");
  });

  it("walks back further on repeated up-arrow, then clears on down-arrow past the start", async () => {
    const { stdin, lastFrame } = render(
      <InputBar history={["first message", "second message"]} onSubmit={() => {}} onExit={() => {}} />,
    );
    await press(stdin, "\u001B[A");
    await press(stdin, "\u001B[A");
    expect(lastFrame()).toContain("first message");
    await press(stdin, "\u001B[B"); // down arrow
    expect(lastFrame()).toContain("second message");
    await press(stdin, "\u001B[B");
    expect(lastFrame()).not.toContain("second message");
  });
});
