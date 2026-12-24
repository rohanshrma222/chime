import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Skill, Tool } from "@chime/core";

const schema = z.object({
  name: z.string().describe("The skill's name, exactly as listed in your system prompt"),
});

/** Strips the frontmatter block so the model gets the instructions, not the metadata. */
function stripFrontmatter(text: string): string {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

/**
 * Not implemented as `read_file` on the skill's path (the way pi has the model re-read a skill
 * file) because `read_file` sandboxes every path inside `cwd` (`resolveInside`), and a global
 * skill under `~/.chime/skills` sits outside any project's `cwd` — reusing it would mean a hole
 * in that sandbox. Taking a skill name instead keeps the path sandbox intact and never exposes
 * a filesystem path to the model at all.
 */
export function createLoadSkillTool(skills: Skill[]): Tool<z.infer<typeof schema>> {
  const byName = new Map(skills.map((skill) => [skill.name, skill]));
  return {
    name: "load_skill",
    description:
      "Load a skill's full instructions by name. Only its name and a short description are in " +
      "your system prompt — call this before following a skill's guidance.",
    inputSchema: schema,
    async execute({ name }) {
      const skill = byName.get(name);
      if (!skill) {
        const known = [...byName.keys()].join(", ") || "(none)";
        return `Error: no skill named "${name}". Known skills: ${known}`;
      }
      try {
        return stripFrontmatter(await readFile(skill.filePath, "utf8"));
      } catch (error) {
        return `Error: could not read skill "${name}": ${error instanceof Error ? error.message : String(error)}`;
      }
    },
  };
}
