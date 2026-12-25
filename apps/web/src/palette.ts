import { useSyncExternalStore } from "react";

export const PALETTES = { signal: "Signal", mono: "Mono", cobalt: "Cobalt", graphite: "Graphite" } as const;
export type PaletteName = keyof typeof PALETTES;

const listeners = new Set<() => void>();
const isPalette = (name: string | null): name is PaletteName => name !== null && name in PALETTES;
const requested = import.meta.env.DEV ? new URLSearchParams(location.search).get("palette") : null;

let current: PaletteName = isPalette(requested) ? requested : "signal";
document.documentElement.dataset.palette = current;

export function setPalette(name: PaletteName): void {
  current = name;
  document.documentElement.dataset.palette = name;
  const url = new URL(location.href);
  url.searchParams.set("palette", name);
  history.replaceState(null, "", url);
  for (const listener of listeners) listener();
}

export function usePalette(): PaletteName {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
