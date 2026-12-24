import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

export interface Skill {
  name: string;
  description: string;
  filePath: string;
}

interface Frontmatter {
  name?: string;
  description?: string;
  disableModelInvocation?: boolean;
}

const MAX_DESCRIPTION_CHARS = 500;
const SKIP_NAMES = new Set(["node_modules"]);
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

// Only flat scalar fields are needed (name, description, a boolean flag) — a hand-rolled parser
// for exactly those, instead of a full YAML dependency, matches this project's existing bias
// toward the plain, narrow mechanism over a general one (see grep's plain-substring search).
function parseFrontmatter(text: string): Frontmatter {
  const match = FRONTMATTER.exec(text);
  if (!match) {
    return {};
  }
  const result: Frontmatter = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon === -1) {
      continue;
    }
    const key = line.slice(0, colon).trim();
    const value = line
      .slice(colon + 1)
      .trim()
      .replace(/^(["'])(.*)\1$/, "$2");
    if (key === "name") {
      result.name = value;
    } else if (key === "description") {
      result.description = value;
    } else if (key === "disable-model-invocation") {
      result.disableModelInvocation = value === "true";
    }
  }
  return result;
}

function fallbackName(filePath: string): string {
  return basename(filePath) === "SKILL.md" ? basename(dirname(filePath)) : basename(filePath, ".md");
}

async function loadSkillFile(filePath: string): Promise<Skill | undefined> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch {
    return undefined;
  }

  const frontmatter = parseFrontmatter(text);
  if (frontmatter.disableModelInvocation) {
    return undefined;
  }
  const description = frontmatter.description?.trim();
  if (!description) {
    return undefined;
  }

  const name = (frontmatter.name?.trim() || fallbackName(filePath)).toLowerCase();
  const clipped =
    description.length > MAX_DESCRIPTION_CHARS ? `${description.slice(0, MAX_DESCRIPTION_CHARS)}…` : description;

  return { name, description: clipped, filePath };
}

/**
 * A directory containing `SKILL.md` is a skill root — loaded as one skill, never recursed into
 * further (its other files are the skill's own resources, not more skills). Otherwise, direct
 * `*.md` children at the top level are each a single-file skill, and subdirectories are recursed
 * into looking only for a nested `SKILL.md` (a bare `.md` file two levels deep is not a skill).
 */
async function discoverSkillFiles(dir: string, topLevel: boolean): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  if (entries.some((entry) => entry.isFile() && entry.name === "SKILL.md")) {
    return [join(dir, "SKILL.md")];
  }

  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".") || SKIP_NAMES.has(entry.name)) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await discoverSkillFiles(full, false)));
    } else if (topLevel && entry.isFile() && entry.name.endsWith(".md")) {
      files.push(full);
    }
  }
  return files;
}

/** Loads every skill found under `dirs`, in order. A name collision keeps the first directory's
 * skill — callers should list the more specific directory (a project's) first. */
export async function loadSkills(dirs: string[]): Promise<Skill[]> {
  const byName = new Map<string, Skill>();
  for (const dir of dirs) {
    const files = await discoverSkillFiles(dir, true);
    for (const file of files) {
      const skill = await loadSkillFile(file);
      if (skill && !byName.has(skill.name)) {
        byName.set(skill.name, skill);
      }
    }
  }
  return [...byName.values()];
}

/** Project skills first so a project-level skill overrides a same-named global one
 * (`loadSkills` keeps the first directory's match on a name collision). */
export function defaultSkillDirs(cwd: string, homeDir: string = homedir()): string[] {
  return [join(cwd, ".chime", "skills"), join(homeDir, ".chime", "skills")];
}

/** Appended to the system prompt: just enough for the model to recognize a matching task and
 * call `load_skill` — the full instructions are never spent on a turn that doesn't need them. */
export function formatSkillsForPrompt(skills: Skill[]): string {
  if (skills.length === 0) {
    return "";
  }
  const lines = [...skills]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((skill) => `- ${skill.name}: ${skill.description}`);
  return [
    "",
    "Skills available via the load_skill tool (call it with a skill's name to read its full " +
      "instructions before following it):",
    ...lines,
  ].join("\n");
}
