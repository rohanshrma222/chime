import { render } from "ink-testing-library";
import { describe, expect, it } from "vitest";
import { StatusBar } from "./StatusBar.tsx";

describe("StatusBar", () => {
  it("renders cwd, model, and session id", () => {
    // Note: bare JSX string attributes don't process "\\" as an escape the way a JS
    // string literal does — a forward-slash path avoids that trap entirely here.
    const { lastFrame } = render(<StatusBar cwd="D:/projects/chime" sessionId="20261126-abcd" model="cohere/north-mini-code:free" />);
    const frame = lastFrame();
    expect(frame).toContain("D:/projects/chime");
    expect(frame).toContain("cohere/north-mini-code:free");
    expect(frame).toContain("20261126-abcd");
  });
});
