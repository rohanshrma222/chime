import { useId } from "react";

export type Mood = "calm" | "thinking" | "asking" | "happy" | "sad";

const EYES: Record<Mood, React.ReactNode> = {
  calm: (
    <>
      <ellipse cx="40" cy="66" rx="5" ry="7.5" />
      <ellipse cx="60" cy="66" rx="5" ry="7.5" />
    </>
  ),
  thinking: (
    <>
      <ellipse cx="43" cy="61" rx="4.5" ry="5.5" />
      <ellipse cx="63" cy="61" rx="4.5" ry="5.5" />
    </>
  ),
  asking: (
    <>
      <circle cx="39" cy="66" r="8" />
      <circle cx="61" cy="66" r="8" />
    </>
  ),
  happy: <path d="M33 69q7-10 14 0M53 69q7-10 14 0" className="stroke" />,
  sad: <path d="M33 65q7 7 14 3M67 65q-7 7-14 3" className="stroke" />,
};

/** The flat version of the 3D character in the hero, for places that need its face at small sizes. */
export function Mascot({ mood }: { mood: Mood }) {
  const brass = useId();
  return (
    <svg className={`mascot ${mood}`} viewBox="0 0 100 116" aria-hidden="true">
      <defs>
        <linearGradient id={brass}>
          <stop offset="0" stopColor="#a34d20" />
          <stop offset=".3" stopColor="#ffd9a8" />
          <stop offset=".55" stopColor="#eb9a4c" />
          <stop offset="1" stopColor="#8d3c14" />
        </linearGradient>
      </defs>
      <g className="float">
        <g className="clapper">
          <path d="M50 88v14" stroke="#8d3c14" strokeWidth="3" />
          <circle cx="50" cy="105" r="7" fill={`url(#${brass})`} />
        </g>
        <ellipse cx="50" cy="65" rx="29" ry="27" className="soot" />
        <circle cx="12" cy="74" r="6.5" className="soot hand" />
        <circle cx="88" cy="74" r="6.5" className="soot hand" />
        <g className="eyes">{EYES[mood]}</g>
        <circle cx="50" cy="8" r="5" fill="none" stroke="#b85d29" strokeWidth="3.5" />
        <path
          d="M50 13C30 13 27 30 24 41c-1.500 5-6 8-11 11-2 1.500-1 4 2 4 22-6 48-6 70 0 3 0 4-2.500 2-4-5-3-9.500-6-11-11C73 30 70 13 50 13Z"
          fill={`url(#${brass})`}
        />
      </g>
    </svg>
  );
}
