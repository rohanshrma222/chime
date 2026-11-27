import { highlight, supportsLanguage } from "cli-highlight";

/**
 * Syntax-highlights a code block's content for terminal display, never throws.
 * - No language tag at all: auto-detect (cli-highlight's own guess is reasonable here).
 * - An unsupported/typo'd language tag: return the code unhighlighted, plain — guessing
 *   a DIFFERENT language than what was actually written would be more misleading than
 *   just not highlighting it.
 */
export function highlightCode(code: string, language?: string): string {
  if (language === undefined) {
    try {
      return highlight(code, { ignoreIllegals: true });
    } catch {
      return code;
    }
  }
  if (!supportsLanguage(language)) {
    return code;
  }
  try {
    return highlight(code, { language, ignoreIllegals: true });
  } catch {
    return code;
  }
}
