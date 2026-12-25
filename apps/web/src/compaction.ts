interface Limits {
  system: number;
  summary: number;
  budget: number;
}

/**
 * Same rule as compactToBudget in packages/core/src/context-manager.ts, replayed turn by turn:
 * once over budget, fold the oldest turns into one summary, but never the latest turn. An
 * existing summary is itself the oldest turn, so it gets folded again along with the next ones.
 */
export function compactTurns(turns: number[], { system, summary, budget }: Limits): { folded: number; total: number } {
  let folded = 0;
  let total = system;
  turns.forEach((tokens, latest) => {
    total += tokens;
    if (total <= budget) return;
    if (folded > 0) total -= summary;
    while (folded < latest && total > budget) {
      total -= turns[folded]!;
      folded += 1;
    }
    if (folded > 0) total += summary;
  });
  return { folded, total };
}
