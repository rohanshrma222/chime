// Builds the publishable npm package into packages/cli/dist. Everything, third-party code
// included, goes into one file, so an install pulls in nothing else (one SDK has a postinstall
// script that makes pnpm report a failure) and runs the exact versions in this repo's lockfile.
import { chmod, copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(cli, "../..");
const dist = join(cli, "dist");
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

/** Ink loads this debugger only when DEV=true, but imports it by name, so the bundle needs something there. */
const stubDevtools = {
  name: "stub-react-devtools",
  setup({ onResolve, onLoad }) {
    onResolve({ filter: /^react-devtools-core$/ }, () => ({ path: "react-devtools-core", namespace: "stub" }));
    onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default {};" }));
  },
};

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
const { metafile } = await build({
  absWorkingDir: cli,
  entryPoints: ["src/index.ts"],
  outfile: join(dist, "chime.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  jsx: "automatic",
  minifySyntax: true,
  minifyWhitespace: true,
  define: { "process.env.NODE_ENV": '"production"', "process.env.DEV": '"false"' },
  plugins: [stubDevtools],
  // Some bundled packages are CommonJS and call require() for Node built-ins.
  banner: {
    js: '#!/usr/bin/env node\nimport { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);',
  },
  metafile: true,
  logLevel: "warning",
});

// Shipping other people's code means shipping their licences.
const bundled = new Set();
for (const input of Object.keys(metafile.inputs)) {
  const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input);
  if (match) bundled.add(resolve(cli, match[1]));
}
const notices = new Map();
for (const dir of bundled) {
  const { name, version, license } = await readJson(join(dir, "package.json"));
  const file = (await readdir(dir)).find((entry) => /^(licen[cs]e|copying)/i.test(entry));
  if (!file && !license) throw new Error(`${name} has no licence, so it can't be shipped`);
  const text = file ? await readFile(join(dir, file), "utf8") : `Licensed under ${license}.`;
  notices.set(`${name}@${version}`, `## ${name}@${version} (${license ?? "see below"})\n\n${text.trim()}\n`);
}
await writeFile(
  join(dist, "THIRD_PARTY_LICENSES.md"),
  [...notices.keys()].sort().map((key) => notices.get(key)).join("\n"),
);

const { version } = await readJson(join(cli, "package.json"));
const { license = "UNLICENSED" } = await readJson(join(root, "package.json"));
const repo = "https://github.com/rohanshrma222/chime";
const manifest = {
  name: "chime-cli",
  version,
  description: "A terminal coding agent you can actually read, written from scratch in TypeScript.",
  keywords: ["ai", "agent", "coding-agent", "cli", "terminal", "mcp", "llm"],
  license,
  homepage: `${repo}#readme`,
  bugs: `${repo}/issues`,
  repository: { type: "git", url: `git+${repo}.git`, directory: "packages/cli" },
  type: "module",
  bin: { chime: "chime.js" },
  files: ["chime.js", "THIRD_PARTY_LICENSES.md"],
  engines: { node: ">=22.12" },
};
await writeFile(join(dist, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
await chmod(join(dist, "chime.js"), 0o755);
await copyFile(join(root, "README.md"), join(dist, "README.md"));
if (license !== "UNLICENSED") await copyFile(join(root, "LICENSE"), join(dist, "LICENSE"));
console.log(`Built chime-cli@${version} (${license}), ${notices.size} bundled packages, in packages/cli/dist`);
