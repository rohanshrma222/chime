import { describe, expect, it } from "vitest";
import { matchSlashCommands, SLASH_COMMANDS } from "./slash-commands.ts";

describe("matchSlashCommands", () => {
  it("returns nothing for plain text that doesn't start with /", () => {
    expect(matchSlashCommands("hello")).toEqual([]);
  });

  it("returns nothing for an empty string", () => {
    expect(matchSlashCommands("")).toEqual([]);
  });

  it("filters by prefix", () => {
    const names = matchSlashCommands("/s").map((c) => c.name);
    expect(names).toEqual(["/sessions", "/status"]);
  });

  it("returns an empty list, not every command, when the prefix matches nothing", () => {
    expect(matchSlashCommands("/zzz")).toEqual([]);
  });

  it("matches a single exact command", () => {
    expect(matchSlashCommands("/help")).toEqual([SLASH_COMMANDS[0]]);
  });

  it("matches bare '/' against every command", () => {
    expect(matchSlashCommands("/")).toEqual(SLASH_COMMANDS);
  });
});
