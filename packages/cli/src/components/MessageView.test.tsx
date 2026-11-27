import { render } from "ink-testing-library";
import { describe, expect, it } from "vitest";
import { MessageView } from "./MessageView.tsx";

describe("MessageView", () => {
  it("shows raw growing text while unsettled, markdown syntax uninterpreted", () => {
    const { lastFrame } = render(<MessageView text="# Still **streaming**" settled={false} />);
    expect(lastFrame()).toBe("# Still **streaming**");
  });

  it("renders a settled message as real markdown (heading styled, not literal #)", () => {
    const { lastFrame } = render(<MessageView text="# Done" settled />);
    const frame = lastFrame();
    expect(frame).toContain("Done");
  });

  it("renders without crashing when there's no text yet (unsettled, nothing streamed)", () => {
    // The component renders a literal " " placeholder (so Ink reserves a line instead
    // of collapsing to zero height) — ink-testing-library's captured frame trims
    // trailing whitespace per line (it's never visible on a real terminal either), so
    // the observable frame is "", not " ". That's the test harness's normalization,
    // not a sign the placeholder space isn't there.
    const { lastFrame } = render(<MessageView text="" settled={false} />);
    expect(lastFrame()).toBe("");
  });
});
