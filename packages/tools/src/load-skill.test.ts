import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLoadSkillTool } from "./load-skill.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "chime-load-skill-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("load_skill", () => {
  it("returns the skill body with the frontmatter stripped", async () => {
    const filePath = join(dir, "deploy.md");
    await writeFile(filePath, "---\ndescription: Deploy the app\n---\nRun `make deploy`.\n", "utf8");
    const tool = createLoadSkillTool([{ name: "deploy", description: "Deploy the app", filePath }]);

    const result = await tool.execute({ name: "deploy" }, { cwd: dir });

    expect(result).toBe("Run `make deploy`.\n");
  });

  it("reports an error listing known skills when the name doesn't match", async () => {
    const tool = createLoadSkillTool([{ name: "deploy", description: "Deploy the app", filePath: "/x.md" }]);

    const result = await tool.execute({ name: "nope" }, { cwd: dir });

    expect(result).toContain('no skill named "nope"');
    expect(result).toContain("deploy");
  });

  it("reports an error instead of throwing when the file can't be read", async () => {
    const tool = createLoadSkillTool([{ name: "gone", description: "...", filePath: join(dir, "missing.md") }]);

    const result = await tool.execute({ name: "gone" }, { cwd: dir });

    expect(result).toContain('could not read skill "gone"');
  });
});
