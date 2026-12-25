import { useState } from "react";
import { REPO } from "../App.tsx";
import { strike } from "../sound.ts";
import { Mascot } from "./Mascot.tsx";
import { RingingText } from "./RingingText.tsx";

const PROVIDERS = { OpenRouter: "OPENROUTER_API_KEY", Anthropic: "ANTHROPIC_API_KEY" };
const INSTALL = { npm: "npm install -g chime-cli", pnpm: "pnpm add -g chime-cli", Bun: "bun add -g chime-cli" };
const SHELLS = ["macOS or Linux", "Windows"] as const;

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend className="visually-hidden">{label}</legend>
      {options.map((option) => (
        <label key={option}>
          <input type="radio" name={label} checked={option === value} onChange={() => onChange(option)} />
          <span>{option}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Command({ title, code }: { title: string; code: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
      strike("read_file", 0.6);
    } catch {
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), 1800);
  };
  return (
    <li>
      <h3>{title}</h3>
      <div className="command">
        <pre tabIndex={0}>
          <code>{code}</code>
        </pre>
        <button type="button" onClick={() => void copy()} aria-label={`Copy: ${title}`}>
          <span aria-live="polite">{status === "copied" ? "Copied" : status === "failed" ? "Select it" : "Copy"}</span>
        </button>
      </div>
    </li>
  );
}

export function Start() {
  const [provider, setProvider] = useState<keyof typeof PROVIDERS>("OpenRouter");
  const [manager, setManager] = useState<keyof typeof INSTALL>("npm");
  const [shell, setShell] = useState<(typeof SHELLS)[number]>(() =>
    navigator.userAgent.includes("Windows") ? "Windows" : "macOS or Linux",
  );
  const windows = shell === "Windows";
  const variable = PROVIDERS[provider];

  return (
    <section className="start" id="start">
      <div className="start-grid">
        <div className="start-words">
          <h2>
            <RingingText text="Ring it yourself." />
          </h2>
          <p>
            You need Node 22.12 or newer and one API key. OpenRouter's free models are the default, so trying it can
            cost nothing.
          </p>
          <Choice
            label="Package manager"
            options={Object.keys(INSTALL) as (keyof typeof INSTALL)[]}
            value={manager}
            onChange={setManager}
          />
          <Choice
            label="Provider"
            options={Object.keys(PROVIDERS) as (keyof typeof PROVIDERS)[]}
            value={provider}
            onChange={setProvider}
          />
          <Choice label="System" options={SHELLS} value={shell} onChange={setShell} />
        </div>
        <ol>
          <Command title="Install it" code={INSTALL[manager]} />
          <Command
            title="Add your key"
            code={windows ? `$env:${variable} = "your-key"` : `export ${variable}=your-key`}
          />
          <Command title="Run it in your project" code={"cd your-project\nchime"} />
        </ol>
      </div>
      <footer>
        <Mascot mood="happy" />
        <span>Chime is written in TypeScript, from scratch, in the open.</span>
        <a href={REPO}>Source on GitHub</a>
      </footer>
    </section>
  );
}
