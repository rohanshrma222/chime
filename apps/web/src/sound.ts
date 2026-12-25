import { useSyncExternalStore } from "react";

/** The six built-in tools, shortest tube (highest note) first. */
export const TOOLS = ["read_file", "list_dir", "grep", "edit_file", "run_shell", "search_tools"] as const;
export type ToolName = (typeof TOOLS)[number];

// A pentatonic run, so any order the tools fire in still sounds deliberate.
const NOTES = [1174.66, 987.77, 880, 739.99, 587.33, 493.88];

// A free-hanging tube rings at inharmonic multiples of its fundamental. These ratios are what
// makes it read as struck metal rather than a synth beep. [ratio, gain, decay seconds]
const PARTIALS: [number, number, number][] = [
  [1, 0.5, 2.8],
  [2.76, 0.22, 1.5],
  [5.4, 0.1, 0.7],
  [8.93, 0.04, 0.3],
];

let enabled = false;
let context: AudioContext | null = null;
const soundListeners = new Set<() => void>();
const strikeListeners = new Set<(index: number, force: number) => void>();

function playNote(index: number, force: number): void {
  if (!enabled || !context) return;
  const now = context.currentTime;
  for (const [ratio, gain, decay] of PARTIALS) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.frequency.value = NOTES[index]! * ratio;
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(gain * force * 0.22, now + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    oscillator.connect(envelope).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + decay);
  }
}

/** Rings one chime everywhere: the note, the 3D tube, and the headline wave all listen here. */
export function strike(tool: ToolName | number, force = 1): void {
  const index = typeof tool === "number" ? tool : TOOLS.indexOf(tool);
  playNote(index, force);
  for (const listener of strikeListeners) listener(index, force);
}

export function onStrike(listener: (index: number, force: number) => void): () => void {
  strikeListeners.add(listener);
  return () => strikeListeners.delete(listener);
}

/** Only ever called from a click, which is also what browsers require to start audio. */
export function toggleSound(): void {
  enabled = !enabled;
  if (enabled) {
    context ??= new AudioContext();
    void context.resume();
    strike("edit_file");
  }
  for (const listener of soundListeners) listener();
}

export function useSound(): boolean {
  return useSyncExternalStore(
    (listener) => {
      soundListeners.add(listener);
      return () => soundListeners.delete(listener);
    },
    () => enabled,
    () => false,
  );
}

export const prefersReducedMotion = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
