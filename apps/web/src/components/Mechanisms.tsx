import { useRef, useState, type CSSProperties } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { compactTurns } from "../compaction.ts";
import { prefersReducedMotion, strike, type ToolName } from "../sound.ts";

gsap.registerPlugin(useGSAP);

const BUDGET = 8000;
const SYSTEM = 420;
const SUMMARY = 260;
const TURNS = [900, 1500, 620, 2100, 1150, 1750, 480, 2300, 980, 1400, 720, 1900, 1250, 860];

function Compaction() {
  const [count, setCount] = useState(5);
  const { folded, total } = compactTurns(TURNS.slice(0, count), { system: SYSTEM, summary: SUMMARY, budget: BUDGET });
  const percent = (tokens: number) => `${(tokens / BUDGET) * 100}%`;

  return (
    <article className="mechanism compaction">
      <div className="words">
        <h3>Long chats get folded, not forgotten</h3>
        <p>
          When the history outgrows its budget, the easy way out is to drop the oldest messages. Chime has the model
          summarise them first, so file paths and decisions can carry over.
        </p>
      </div>
      <div className="demo">
        <div className="budget" aria-hidden="true">
          <span className="block system" style={{ width: percent(SYSTEM) }} />
          <span className="block summary" style={{ width: folded > 0 ? percent(SUMMARY) : "0%" }} />
          {TURNS.map((tokens, i) => (
            <span
              key={i}
              className={i < folded ? "block turn folded" : "block turn"}
              style={{ width: i >= count || i < folded ? "0%" : percent(tokens) }}
            >
              <b>{i + 1}</b>
            </span>
          ))}
        </div>
        <p className="reading figure" role="status">
          <strong>{total.toLocaleString("en-US")}</strong>
          <span>
            of {BUDGET.toLocaleString("en-US")} tokens.{" "}
            {folded === 0
              ? "Every turn is sent in full."
              : `Turn${folded > 1 ? `s 1 to ${folded} are` : " 1 is"} now one short summary.`}
          </span>
        </p>
        <label className="slider">
          <span>Keep talking: {count} turns</span>
          <input
            type="range"
            min={1}
            max={TURNS.length}
            value={count}
            style={{ "--fill": `${((count - 1) / (TURNS.length - 1)) * 100}%` } as CSSProperties}
            onChange={(event) => setCount(Number(event.target.value))}
          />
        </label>
      </div>
    </article>
  );
}

const READS: { tool: ToolName; arg: string; time: number }[] = [
  { tool: "read_file", arg: "src/auth.ts", time: 1.1 },
  { tool: "grep", arg: "verifyToken", time: 1.7 },
  { tool: "list_dir", arg: "src/routes", time: 0.8 },
];
const SHELL = { tool: "run_shell" as ToolName, arg: "npm test", time: 1.4 };

function Parallel() {
  const root = useRef<HTMLDivElement>(null);
  const [shell, setShell] = useState(false);
  const [replay, setReplay] = useState(0);
  const calls = [...READS, SHELL];
  const span = calls.reduce((sum, call) => sum + call.time, 0);
  const took = shell ? span : Math.max(...READS.map((call) => call.time));

  let clock = 0;
  const rows = calls.map((call) => {
    const start = shell ? clock : 0;
    clock += call.time;
    return { ...call, start, called: shell || call !== SHELL };
  });

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const timeline = gsap.timeline({ paused: true });
      rows.forEach((row, i) => {
        if (!row.called) return;
        timeline.fromTo(
          `[data-row="${i}"]`,
          { scaleX: 0 },
          { scaleX: 1, duration: row.time * 0.55, ease: "none", onStart: () => strike(row.tool, 0.35) },
          row.start * 0.55,
        );
      });
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry!.isIntersecting) {
            timeline.play();
            observer.disconnect();
          }
        },
        { threshold: 0.5 },
      );
      observer.observe(root.current!);
      return () => observer.disconnect();
    },
    { scope: root, dependencies: [shell, replay], revertOnUpdate: true },
  );

  return (
    <article className="mechanism parallel">
      <div className="demo" ref={root}>
        <div className="lanes">
          {rows.map((row, i) => (
            <div className={row.called ? "lane" : "lane idle"} key={row.tool}>
              <span>
                {row.tool} <em>{row.arg}</em>
              </span>
              <div className="track">
                {row.called && (
                  <i
                    data-row={i}
                    className={row.tool === "run_shell" ? "shell" : ""}
                    style={{ left: `${(row.start / span) * 100}%`, width: `${(row.time / span) * 100}%` }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="reading figure" role="status">
          <strong>{took.toFixed(1)}s</strong>
          <span>
            {shell
              ? "One after another, in the order they were asked for. Example timings."
              : "All three at once, so you wait only for the slowest. Example timings."}
          </span>
        </p>
        <div className="demo-controls">
          <label className="switch">
            <input type="checkbox" role="switch" checked={shell} onChange={(event) => setShell(event.target.checked)} />
            Add a shell command
          </label>
          <button type="button" className="text-button" onClick={() => setReplay((n) => n + 1)}>
            Play again
          </button>
        </div>
      </div>
      <div className="words">
        <h3>Fast when it's safe, in order when it isn't</h3>
        <p>
          Tools called together run together. Add one shell command and the whole batch lines up single file, because
          commands often depend on what came before.
        </p>
      </div>
    </article>
  );
}

// Example MCP servers. Names follow the mcp__server__tool format Chime gives every connected tool.
const MCP_TOOLS: [name: string, description: string][] = [
  ["mcp__github__create_issue", "Open a new issue in a repository"],
  ["mcp__github__list_pull_requests", "List pull requests by state"],
  ["mcp__github__merge_pull_request", "Merge an open pull request"],
  ["mcp__github__search_code", "Search code across repositories"],
  ["mcp__postgres__query", "Run a read-only SQL query"],
  ["mcp__postgres__describe_table", "Show the columns of a database table"],
  ["mcp__browser__navigate", "Open a page in the browser"],
  ["mcp__browser__screenshot", "Capture an image of the current page"],
  ["mcp__browser__click", "Click an element on the page"],
  ["mcp__slack__post_message", "Send a message to a channel"],
  ["mcp__slack__search", "Search messages in a workspace"],
  ["mcp__calendar__create_event", "Add an event to a calendar"],
];

function Marked({ text, needle }: { text: string; needle: string }) {
  const at = needle === "" ? -1 : text.toLowerCase().indexOf(needle);
  if (at === -1) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + needle.length)}</mark>
      {text.slice(at + needle.length)}
    </>
  );
}

function ToolSearch() {
  const [query, setQuery] = useState("page");
  const needle = query.trim().toLowerCase();
  const isMatch = ([name, description]: [string, string]) =>
    needle !== "" && (name.toLowerCase().includes(needle) || description.toLowerCase().includes(needle));
  const found = MCP_TOOLS.filter(isMatch).length;

  return (
    <article className="mechanism search">
      <div className="words">
        <h3>Connect every server you like</h3>
        <p>
          Tools from MCP servers stay out of the prompt until they're needed. The model looks them up by keyword with{" "}
          <code>search_tools</code>, so connecting more servers doesn't make each request bigger.
        </p>
        <label className="query">
          <span>Search as the model would</span>
          <input
            type="search"
            value={query}
            placeholder="Try issue, sql or message"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <p className="reading" role="status">
          {needle === ""
            ? "Nothing loaded. The prompt holds none of these."
            : found === 0
              ? `No tools matched "${query}".`
              : `${found} of ${MCP_TOOLS.length} example tools loaded.`}
        </p>
      </div>
      <ul className="demo shelf">
        {MCP_TOOLS.map((tool) => (
          <li key={tool[0]} className={isMatch(tool) ? "found" : ""}>
            <code>
              <Marked text={tool[0]} needle={needle} />
            </code>
            <span>
              <Marked text={tool[1]} needle={needle} />
            </span>
          </li>
        ))}
      </ul>
    </article>
  );
}

export function Mechanisms() {
  return (
    <section className="mechanisms" id="inside">
      <h2>Three decisions worth stealing.</h2>
      <Compaction />
      <Parallel />
      <ToolSearch />
    </section>
  );
}
