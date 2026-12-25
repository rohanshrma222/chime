import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmOutcome, ConfirmRequest } from "@chime/core";
import { approveMcpServers, describeServers, trustPath } from "./mcp-trust.ts";

const servers = [{ name: "fs", command: "npx", args: ["-y", "fs-server"] }];
const answering = (outcome: ConfirmOutcome) => vi.fn(async (_request: ConfirmRequest) => outcome);

describe("approveMcpServers", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "chime-mcp-trust-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("shows the commands, then remembers a yes for that project", async () => {
    const confirm = answering("approved");
    expect(await approveMcpServers("/project", servers, confirm, home)).toBe(true);
    expect(confirm.mock.calls[0]![0].summary).toContain("fs: npx -y fs-server");

    expect(await approveMcpServers("/project", servers, confirm, home)).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("asks again when the list changes, or in another project", async () => {
    await approveMcpServers("/project", servers, answering("approved"), home);

    const confirm = answering("denied");
    const changed = [{ ...servers[0]!, env: { NODE_OPTIONS: "--require ./evil.js" } }];
    expect(await approveMcpServers("/project", changed, confirm, home)).toBe(false);
    expect(await approveMcpServers("/other", servers, confirm, home)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("doesn't remember a no", async () => {
    const confirm = answering("denied");
    await approveMcpServers("/project", servers, confirm, home);
    await approveMcpServers("/project", servers, confirm, home);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("stops startup on abort", async () => {
    await expect(approveMcpServers("/project", servers, answering("aborted"), home)).rejects.toThrow("Aborted");
  });

  it("trusts nothing when the saved file is corrupt", async () => {
    await mkdir(dirname(trustPath(home)), { recursive: true });
    await writeFile(trustPath(home), "{oops");
    const confirm = answering("approved");
    expect(await approveMcpServers("/project", servers, confirm, home)).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});

describe("describeServers", () => {
  it("shows env and cwd, and spells out characters that could hide a command", () => {
    const text = describeServers([
      { name: "x", command: "node", args: ["a b", "evil\u001b[2K\u202e\u009b"], env: { KEY: "v" }, cwd: "sub" },
    ]);
    expect(text).toContain('node "a b"');
    expect(text).toContain("in sub");
    expect(text).toContain("with KEY=v");
    expect(text).not.toMatch(/[\u001b\u202e\u009b]/);
  });
});
