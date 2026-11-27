export interface DiffLine {
  text: string;
  color?: "green" | "red";
}

/**
 * Colorizes the plain "+"/"-" prefixed lines editFileTool's preview() already
 * produces — doesn't change what those lines say, only how they're displayed.
 * The header line ("Edit <path>" / "Create <path>") is left alone.
 */
export function colorizeDiff(preview: string): DiffLine[] {
  return preview.split("\n").map((line) => {
    if (line.startsWith("+ ")) return { text: line, color: "green" as const };
    if (line.startsWith("- ")) return { text: line, color: "red" as const };
    return { text: line };
  });
}
