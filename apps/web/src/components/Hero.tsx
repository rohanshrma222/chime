import { useEffect, useRef, useState } from "react";
import { REPO } from "../App.tsx";
import { usePalette } from "../palette.ts";
import { strike, TOOLS } from "../sound.ts";
import { LOOP_LINES } from "../source.ts";
import { Mascot } from "./Mascot.tsx";
import { RingingText } from "./RingingText.tsx";

export function Hero() {
  const stage = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLButtonElement | null)[]>([]);
  const mascot = useRef<HTMLButtonElement>(null);
  const palette = usePalette();
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    let unmount: (() => void) | undefined;
    let cancelled = false;
    // Three.js is most of the page's weight, so the text paints without waiting for it.
    import("../chimes-scene.ts")
      .then(({ mountChimes }) => {
        if (!cancelled) unmount = mountChimes(stage.current!, labels.current as HTMLButtonElement[], mascot.current!);
      })
      .catch(() => {
        if (!cancelled) setFlat(true); // no WebGL: fall back to CSS tubes
      });
    return () => {
      cancelled = true;
      unmount?.();
    };
  }, [palette]); // the scene reads its colours once, so a new palette needs a new scene

  return (
    <section className="hero">
      <div className="stage" ref={stage} aria-hidden="true" />
      <div
        className={flat ? "tubes flat" : "tubes"}
        role="group"
        aria-label="Chime's built-in tools. Press one to ring it."
      >
        {TOOLS.map((tool, i) => (
          <button
            key={tool}
            type="button"
            ref={(node) => {
              labels.current[i] = node;
            }}
            onClick={() => strike(tool)}
          >
            {tool}
          </button>
        ))}
      </div>
      <button type="button" className={flat ? "greet flat" : "greet"} ref={mascot} aria-label="Say hello to Chime">
        {flat && <Mascot mood="calm" />}
      </button>
      <div className="pitch">
        <h1>
          <RingingText text="A coding agent you can actually read." />
        </h1>
        <p>
          Chime works in your terminal: it reads your code, asks before it changes anything, and runs your tests. There
          is no agent framework underneath. The whole agent loop is one {LOOP_LINES.length}-line file.
        </p>
        <div className="actions">
          <a className="button" href="#start">
            Get started
          </a>
          <a className="button quiet" href={`${REPO}/blob/main/packages/core/src/loop.ts`}>
            Read loop.ts
          </a>
        </div>
      </div>
    </section>
  );
}
