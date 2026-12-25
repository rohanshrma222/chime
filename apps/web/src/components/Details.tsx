import { REPO } from "../App.tsx";

const DETAILS: [title: string, body: string, path: string][] = [
  [
    "Bring your own model",
    "OpenRouter and Anthropic work today. A new provider is one method, stream().",
    "packages/core/src/provider.ts",
  ],
  [
    "Skills",
    "Put a SKILL.md in .chime/skills. Chime sees its description and reads the rest only when it fits the job.",
    "packages/core/src/skills.ts",
  ],
  ["Sessions", "Every chat is saved as a plain JSON file. Resume any of them later.", "packages/core/src/session.ts"],
  [
    "A real stop button",
    "Ctrl+C cancels the request in flight and kills the running command.",
    "packages/tools/src/run-shell.ts",
  ],
  [
    "Cached prompts",
    "On Anthropic, a long session doesn't pay full price for its own history every turn.",
    "packages/providers/src/anthropic.ts",
  ],
  [
    "Its own exam",
    "Twelve small coding tasks show whether a change to Chime helped or hurt.",
    "packages/evals/src/tasks/index.ts",
  ],
];

export function Details() {
  return (
    <section className="details">
      <h2>Don't take our word for it. Open the file.</h2>
      <ul>
        {DETAILS.map(([title, body, path]) => (
          <li key={title}>
            <a href={`${REPO}/blob/main/${path}`}>
              <h3>{title}</h3>
              <p>{body}</p>
              <span className="path">
                <code>{path.replace("packages/", "")}</code>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M3 10h13M11 5l5 5-5 5" />
                </svg>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
