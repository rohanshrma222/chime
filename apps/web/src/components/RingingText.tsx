import { useEffect, useRef } from "react";
import gsap from "gsap";
import { onStrike, prefersReducedMotion } from "../sound.ts";

/** Text that shivers when a chime is struck: the wave starts at the letters nearest that tube and spreads out. */
export function RingingText({ text }: { text: string }) {
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const letters = [...root.current!.querySelectorAll<HTMLElement>(".letter")];
    const stop = onStrike((index, force) => {
      const origin = innerWidth * (0.45 + index * 0.1);
      for (const letter of letters) {
        const box = letter.getBoundingClientRect();
        const distance = Math.abs(box.left - origin) / innerWidth;
        const height = box.height * 0.075 * force * (1 - Math.min(0.75, distance));
        gsap.to(letter, {
          keyframes: { y: [-height, height * 0.65, -height * 0.35, height * 0.15, 0], easeEach: "sine.inOut" },
          duration: 0.95,
          delay: distance * 0.5,
          overwrite: true,
        });
      }
    });
    return () => {
      stop();
      gsap.killTweensOf(letters);
    };
  }, []);

  return (
    <span ref={root}>
      <span className="visually-hidden">{text}</span>
      <span aria-hidden="true">
        {text.split(" ").map((word, w) => (
          <span key={w}>
            {w > 0 && " "}
            <span className="word">
              {[...word].map((letter, l) => (
                <span className="letter" key={l}>
                  {letter}
                </span>
              ))}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
