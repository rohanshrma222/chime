import { mkdir, readFile, appendFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, dirname } from "node:path";

const MAX_HISTORY = 500;
// A multi-line (fenced) entry contains real "\n" characters; splitting on "\n" would
// silently corrupt it back into several bogus separate entries on the next load. "\x1e"
// (ASCII record separator) can't appear in normal typed text, so it round-trips correctly.
const SEPARATOR = "\x1e";

export function historyPath(baseDir: string = homedir()): string {
  return join(baseDir, ".chime", "history");
}

export function trimHistory(entries: string[], max: number): string[] {
  return entries.length > max ? entries.slice(entries.length - max) : entries;
}

/** Returns past submissions, oldest first. Missing file = no history yet, not an error. */
export async function loadHistory(baseDir: string = homedir()): Promise<string[]> {
  try {
    const text = await readFile(historyPath(baseDir), "utf8");
    return trimHistory(text.split(SEPARATOR).filter((entry) => entry !== ""), MAX_HISTORY);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function appendHistory(entry: string, baseDir: string = homedir()): Promise<void> {
  const path = historyPath(baseDir);
  await mkdir(dirname(path), { recursive: true });
  await appendFile(path, `${entry}${SEPARATOR}`, "utf8");
}
