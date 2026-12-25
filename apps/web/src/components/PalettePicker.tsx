import { PALETTES, setPalette, usePalette, type PaletteName } from "../palette.ts";

/** For comparing colours on the dev server. App.tsx leaves it out of production builds. */
export function PalettePicker() {
  const current = usePalette();
  return (
    <div className="palettes" role="group" aria-label="Compare colour palettes">
      {(Object.keys(PALETTES) as PaletteName[]).map((name) => (
        <button key={name} type="button" aria-pressed={name === current} onClick={() => setPalette(name)}>
          {PALETTES[name]}
        </button>
      ))}
    </div>
  );
}
