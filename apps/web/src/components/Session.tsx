import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { REPO } from "../App.tsx";
import { prefersReducedMotion, strike, type ToolName } from "../sound.ts";
import { anchorRange, LOOP_LINES, tokenize, type Anchor } from "../source.ts";
import { Mascot, type Mood } from "./Mascot.tsx";

function moodOf(view: View): Mood {
  if (view.confirm) return "asking";
  if (view.error || view.anchor === "denied") return "sad";
  if (view.phase === "done" || view.anchor === "execute") return "happy";
  return view.thinking ? "thinking" : "calm";
}

type Answer = "approved" | "denied" | "aborted";

interface Confirm {
  tool: ToolName;
  lines: string[];
}

interface View {
  prompt: string;
  toolLines: string[];
  text: string;
  error: string;
  thinking: boolean;
  confirm: Confirm | null;
  anchor: Anchor;
  note: string;
  phase: "running" | "done";
}

const PROMPT = "Running `node test.js` fails. Fix the bug in src.js so all tests pass.";

const START: View = {
  prompt: "",
  toolLines: [],
  text: "",
  error: "",
  thinking: false,
  confirm: null,
  anchor: "user",
  note: "Your message joins the history. Everything Chime knows about this conversation is in that one array.",
  phase: "running",
};

class Cancelled extends Error {}

function CodePane({ anchor }: { anchor: Anchor }) {
  const pane = useRef<HTMLDivElement>(null);
  const range = anchorRange(anchor);
  const first = range?.[0] ?? 0;
  const last = range?.[1] ?? 0;

  useEffect(() => {
    const element = pane.current!;
    const line = element.querySelector<HTMLElement>(`[data-line="${first}"]`);
    if (!line) return;
    // Scrolls only this pane. scrollIntoView would drag the whole page along with it.
    element.scrollTo({
      top: line.offsetTop - element.clientHeight * 0.36,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, [first]);

  const lines = useMemo(() => LOOP_LINES.map((line) => tokenize(line)), []);

  return (
    <div className="source">
      <div className="bar">
        <a href={`${REPO}/blob/main/packages/core/src/loop.ts`}>core/src/loop.ts</a>
        <span>{first === last ? `Line ${first + 1}` : `Lines ${first + 1} to ${last + 1}`}</span>
      </div>
      <div className="code" ref={pane} tabIndex={0} role="region" aria-label="Source of loop.ts">
        <pre>
          {lines.map((tokens, i) => (
            <div key={i} data-line={i} className={i >= first && i <= last ? "line lit" : "line"}>
              <span className="number">{i + 1}</span>
              <code>
                {tokens.map((token, t) => (
                  <span key={t} className={token.kind}>
                    {token.text}
                  </span>
                ))}
              </code>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}

export function Session() {
  const [view, setView] = useState<View>(START);
  const terminal = useRef<HTMLDivElement>(null);
  const answer = useRef<((answer: Answer) => void) | null>(null);
  const run = useRef(0);

  // Like a real terminal, keep the newest line (and the approval buttons) in view.
  useEffect(() => {
    terminal.current!.scrollTop = terminal.current!.scrollHeight;
  }, [view]);

  const play = useCallback(async () => {
    const id = ++run.current;
    const speed = prefersReducedMotion() ? 0.6 : 1;
    const show = (patch: Partial<View>) => {
      if (id !== run.current) throw new Cancelled();
      setView((current) => ({ ...current, ...patch }));
    };
    const wait = async (ms: number) => {
      await new Promise((resolve) => setTimeout(resolve, ms * speed));
      if (id !== run.current) throw new Cancelled();
    };
    const type = async (key: "prompt" | "text", full: string, step: number) => {
      for (let i = step; i < full.length + step; i += step) {
        show({ [key]: full.slice(0, i) });
        await wait(28);
      }
    };
    const toolLines: string[] = [];
    const call = (tool: ToolName, input: object) => {
      toolLines.push(`↳ ${tool} ${JSON.stringify(input)}`);
      show({ toolLines: [...toolLines] });
      strike(tool, 0.7);
    };
    const ask = async (confirm: Confirm, note: string): Promise<Answer> => {
      show({ anchor: "confirm", note, confirm });
      const result = await new Promise<Answer>((resolve) => {
        answer.current = resolve;
      });
      answer.current = null;
      show({ confirm: null });
      return result;
    };
    /** Plays out a refusal. Returns true if the turn is over. */
    const refused = async (result: Answer, reply: string): Promise<boolean> => {
      if (result === "aborted") {
        show({
          anchor: "aborted",
          note: "Escape is different from no. It throws out of the loop, so the whole turn stops here.",
          error: "Aborted.",
          phase: "done",
        });
        return true;
      }
      if (result === "denied") {
        show({
          anchor: "denied",
          note: "The tool never runs. The model is told you said no, and told not to try again.",
        });
        await wait(2600);
        show({
          anchor: "stream",
          thinking: true,
          note: "The loop goes round again, with your refusal in the history.",
        });
        await wait(1300);
        show({ anchor: "text", thinking: false, note: "It asks what you would rather do." });
        await type("text", reply, 3);
        show({
          anchor: "done",
          phase: "done",
          note: "No tool calls this time, so the loop returns and you get the keyboard back.",
        });
        return true;
      }
      return false;
    };

    try {
      setView(START);
      await wait(500);
      await type("prompt", PROMPT, 2);
      await wait(900);
      show({
        anchor: "budget",
        note: "Before every request, Chime checks that the history still fits its token budget.",
      });
      await wait(2000);
      show({
        anchor: "stream",
        thinking: true,
        note: "The history and tool list go to the model. The reply streams back in pieces.",
      });
      await wait(1900);
      show({
        anchor: "announce",
        thinking: false,
        note: "The model wants to read two files before touching anything.",
      });
      call("read_file", { path: "src.js" });
      await wait(420);
      call("read_file", { path: "test.js" });
      await wait(1500);
      show({ anchor: "parallel", note: "Reads can't get in each other's way, so both run at the same time." });
      await wait(1900);
      show({ anchor: "results", note: "The file contents join the history, and the loop starts another round." });
      await wait(1700);
      show({ anchor: "stream", thinking: true, note: "Now the model can see the code." });
      await wait(1500);
      show({ thinking: false });
      call("edit_file", { path: "src.js", old_string: "i <= nums.length", new_string: "i < nums.length" });

      const edit = await ask(
        { tool: "edit_file", lines: ["Edit src.js", "- i <= nums.length", "+ i < nums.length"] },
        "The loop is stopped on this line until you answer. Nothing has been written to disk.",
      );
      if (
        await refused(
          edit,
          "I left src.js as it was. The loop reads one item past the end of the array. Would you rather fix it yourself?",
        )
      )
        return;

      show({ anchor: "execute", note: "You said yes, so the edit is written." });
      await wait(1800);
      show({ anchor: "stream", thinking: true, note: "Round three. The model wants to check its work." });
      await wait(1500);
      show({ thinking: false });
      call("run_shell", { command: "node test.js" });

      const shell = await ask(
        { tool: "run_shell", lines: ["Run: node test.js"] },
        "Shell commands always ask too, even harmless ones.",
      );
      if (await refused(shell, "I made the edit but haven't run the tests. You can check it with `node test.js`."))
        return;

      show({
        anchor: "sequential",
        note: "A shell command can depend on the one before it, so these run one at a time.",
      });
      await wait(2200);
      show({ anchor: "stream", thinking: true, note: "The test output goes back to the model." });
      await wait(1400);
      show({ anchor: "text", thinking: false, note: "This time it only has something to say." });
      await type(
        "text",
        "Fixed. The loop in sum() ran one step past the end of the array. All three tests pass now.",
        3,
      );
      await wait(500);
      show({
        anchor: "done",
        phase: "done",
        note: "No tool calls means the work is finished. The loop returns the text, and that is the whole agent.",
      });
    } catch (error) {
      if (!(error instanceof Cancelled)) throw error;
    }
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry!.isIntersecting) {
          observer.disconnect();
          void play();
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(terminal.current!);
    return () => {
      observer.disconnect();
      run.current += 1;
    };
  }, [play]);

  // y / n / Esc work like the real prompt, but only while this section is what you're looking at.
  const waiting = view.confirm !== null;
  useEffect(() => {
    if (!waiting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).closest("input")) return;
      const box = terminal.current!.getBoundingClientRect();
      if (box.bottom < 80 || box.top > innerHeight - 80) return;
      const key = event.key.toLowerCase();
      const result = key === "y" ? "approved" : key === "n" ? "denied" : key === "escape" ? "aborted" : null;
      if (result) answer.current?.(result);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [waiting]);

  return (
    <section className="session" id="loop">
      <div className="session-head">
        <h2>Answer it, and watch the code decide.</h2>
        <p>
          Chime is fixing a bug from its own evals, next to the file that runs it. Say yes the first time. Then run it
          again and say no.
        </p>
      </div>

      <div className="workbench">
        <div className="terminal">
          <div className="bar">
            <span>chime</span>
            <span className={waiting ? "status waiting" : "status"}>
              {waiting ? "Waiting for you" : view.phase === "done" ? (view.error ? "Stopped" : "Finished") : "Working"}
            </span>
          </div>
          <div className="screen" ref={terminal}>
            <p className="you">
              you › {view.prompt}
              {view.prompt.length < PROMPT.length && <span className="caret" />}
            </p>
            {view.toolLines.map((line, i) => (
              <p className="tool" key={i}>
                {line}
              </p>
            ))}
            {view.text && <p className="reply">{view.text}</p>}
            {view.error && <p className="error">[error] {view.error}</p>}
            {view.thinking && <p className="thinking">thinking…</p>}
            {view.confirm && (
              <div className="confirm">
                <p>[{view.confirm.tool}] wants to:</p>
                {view.confirm.lines.map((line) => (
                  <p key={line} className={line.startsWith("+") ? "added" : line.startsWith("-") ? "removed" : "plain"}>
                    {line}
                  </p>
                ))}
                <div className="answers">
                  <button type="button" className="yes" onClick={() => answer.current?.("approved")}>
                    <kbd>y</kbd> Allow
                  </button>
                  <button type="button" onClick={() => answer.current?.("denied")}>
                    <kbd>n</kbd> Deny
                  </button>
                  <button type="button" onClick={() => answer.current?.("aborted")}>
                    <kbd>esc</kbd> Abort
                  </button>
                </div>
              </div>
            )}
            {view.phase === "done" && (
              <button type="button" className="again" onClick={() => void play()}>
                Run it again
              </button>
            )}
          </div>
        </div>

        <CodePane anchor={view.anchor} />

        <div className="note">
          <Mascot mood={moodOf(view)} />
          <p aria-live="polite">{view.note}</p>
        </div>
      </div>
      <p className="fine">
        The session is scripted, so the model's replies are written in advance. The task is{" "}
        <a href={`${REPO}/blob/main/packages/evals/src/tasks/fix-off-by-one.ts`}>fix-off-by-one</a> from Chime's evals,
        and the source is the real file.
      </p>
    </section>
  );
}
