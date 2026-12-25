import { useEffect, useState } from "react";
import { REPO } from "../App.tsx";
import { toggleSound, useSound } from "../sound.ts";

type Placement = "top" | "floating" | "floating away";

/** Part of the hero at first. Past it, a floating bar that leaves on the way down and returns on the way up. */
function usePlacement(): Placement {
  const [placement, setPlacement] = useState<Placement>("top");
  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const delta = scrollY - last;
      if (scrollY < innerHeight * 0.85) setPlacement("top");
      else if (Math.abs(delta) > 4) setPlacement(delta > 0 ? "floating away" : "floating");
      last = scrollY;
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);
  return placement;
}

export function Header() {
  const sound = useSound();
  const placement = usePlacement();
  return (
    <header className={`header ${placement}`}>
      <a className="wordmark" href="#main">
        Chime
      </a>
      <nav aria-label="Main">
        <a className="wide-only" href="#loop">
          The loop
        </a>
        <a className="wide-only" href="#inside">
          Inside
        </a>
        <a href={REPO}>GitHub</a>
      </nav>
      <button type="button" className="sound" aria-pressed={sound} onClick={toggleSound}>
        <span className="bars" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        Sound {sound ? "on" : "off"}
      </button>
    </header>
  );
}
