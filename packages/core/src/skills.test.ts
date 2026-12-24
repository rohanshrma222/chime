import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultSkillDirs, formatSkillsForPrompt, loadSkills } from "./skills.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "chime-skills-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("loadSkills", () => {
  it("loads a single-file skill from a top-level .md file", async () => {
    await writeFile(
      join(dir, "deploy.md"),
      "---\ndescription: Deploy the app to production\n---\nRun `make deploy`.",
      "utf8",
    );

    const skills = await loadSkills([dir]);
    expect(skills).toEqual([
      { name: "deploy", description: "Deploy the app to production", filePath: join(dir, "deploy.md") },
    ]);
  });

  it("loads a SKILL.md skill rooted in its own subdirectory, named after the directory", async () => {
    await mkdir(join(dir, "pdf-tools"), { recursive: true });
    await writeFile(join(dir, "pdf-tools", "SKILL.md"), "---\ndescription: Work with PDFs\n---\nBody.", "utf8");
    await writeFile(join(dir, "pdf-tools", "helper.py"), "# not a skill", "utf8");

    const skills = await loadSkills([dir]);
    expect(skills).toEqual([
      { name: "pdf-tools", description: "Work with PDFs", filePath: join(dir, "pdf-tools", "SKILL.md") },
    ]);
  });

  it("prefers the frontmatter name over the directory/file name", async () => {
    await mkdir(join(dir, "some-dir"), { recursive: true });
    await writeFile(
      join(dir, "some-dir", "SKILL.md"),
      "---\nname: real-name\ndescription: Has an explicit name\n---\n",
      "utf8",
    );

    const skills = await loadSkills([dir]);
    expect(skills.map((s) => s.name)).toEqual(["real-name"]);
  });

  it("recurses into subdirectories to find a nested SKILL.md, but does not treat a bare nested .md as a skill", async () => {
    await mkdir(join(dir, "group", "inner"), { recursive: true });
    await writeFile(join(dir, "group", "not-a-skill.md"), "---\ndescription: ignored\n---\n", "utf8");
    await writeFile(join(dir, "group", "inner", "SKILL.md"), "---\ndescription: Found me\n---\n", "utf8");

    const skills = await loadSkills([dir]);
    expect(skills).toEqual([
      { name: "inner", description: "Found me", filePath: join(dir, "group", "inner", "SKILL.md") },
    ]);
  });

  it("drops a skill with no description, and a skill with disable-model-invocation: true", async () => {
    await writeFile(join(dir, "no-desc.md"), "---\nname: no-desc\n---\nBody.", "utf8");
    await writeFile(
      join(dir, "disabled.md"),
      "---\ndescription: hidden from the model\ndisable-model-invocation: true\n---\n",
      "utf8",
    );
    await writeFile(join(dir, "ok.md"), "---\ndescription: visible\n---\n", "utf8");

    const skills = await loadSkills([dir]);
    expect(skills.map((s) => s.name)).toEqual(["ok"]);
  });

  it("skips dotfiles and node_modules", async () => {
    await mkdir(join(dir, "node_modules"), { recursive: true });
    await writeFile(join(dir, "node_modules", "SKILL.md"), "---\ndescription: should not load\n---\n", "utf8");
    await writeFile(join(dir, ".hidden.md"), "---\ndescription: should not load either\n---\n", "utf8");

    expect(await loadSkills([dir])).toEqual([]);
  });

  it("keeps the first directory's skill on a name collision across directories", async () => {
    const other = await mkdtemp(join(tmpdir(), "chime-skills-other-"));
    try {
      await writeFile(join(dir, "shared.md"), "---\ndescription: from first dir\n---\n", "utf8");
      await writeFile(join(other, "shared.md"), "---\ndescription: from second dir\n---\n", "utf8");

      const skills = await loadSkills([dir, other]);
      expect(skills).toEqual([{ name: "shared", description: "from first dir", filePath: join(dir, "shared.md") }]);
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });

  it("returns an empty list for a directory that doesn't exist, without throwing", async () => {
    expect(await loadSkills([join(dir, "missing")])).toEqual([]);
  });
});

describe("defaultSkillDirs", () => {
  it("lists the project directory before the global one", () => {
    expect(defaultSkillDirs("/repo", "/home/user")).toEqual([
      join("/repo", ".chime", "skills"),
      join("/home/user", ".chime", "skills"),
    ]);
  });
});

describe("formatSkillsForPrompt", () => {
  it("returns an empty string when there are no skills", () => {
    expect(formatSkillsForPrompt([])).toBe("");
  });

  it("lists each skill's name and description, sorted by name", () => {
    const text = formatSkillsForPrompt([
      { name: "zeta", description: "Z thing", filePath: "/z.md" },
      { name: "alpha", description: "A thing", filePath: "/a.md" },
    ]);
    expect(text).toContain("load_skill");
    expect(text.indexOf("- alpha: A thing")).toBeLessThan(text.indexOf("- zeta: Z thing"));
  });
});
