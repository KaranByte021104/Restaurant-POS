/**
 * Windows: removes locked Prisma query-engine binaries under node_modules, then runs
 * `prisma generate`. Use `node prisma-generate.mjs --soft` from postinstall
 * to tolerate EPERM after warning.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, readdirSync, rmSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const serverRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.join(serverRoot, "..");
const allowEperm = process.argv.includes("--soft");

function nukePnpmPrismaClientDirsWindows() {
  if (process.platform !== "win32") return;
  const pnpmDir = path.join(repoRoot, "node_modules", ".pnpm");
  if (!existsSync(pnpmDir)) return;
  for (const ent of readdirSync(pnpmDir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    if (!ent.name.startsWith("@prisma+client@")) continue;
    const dotPrisma = path.join(pnpmDir, ent.name, "node_modules", ".prisma");
    if (!existsSync(dotPrisma)) continue;
    try {
      rmSync(dotPrisma, { recursive: true, force: true });
    } catch {
      /* folder locked — another Node process (API, dev, IDE) is using the engine */
    }
  }
}

function unlockPrismaQueryEnginesWindows() {
  if (process.platform !== "win32") return;
  nukePnpmPrismaClientDirsWindows();
  const nm = path.join(repoRoot, "node_modules");
  if (!existsSync(nm)) return;
  const pnpmDir = path.join(nm, ".pnpm");
  if (existsSync(pnpmDir)) {
    walkForDotPrisma(pnpmDir, 0);
  }
  cleanClientDir(path.join(nm, ".prisma", "client"));
}

function walkForDotPrisma(dir, depth) {
  if (depth > 16) return;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const p = path.join(dir, e.name);
    if (e.name === ".prisma") {
      cleanClientDir(path.join(p, "client"));
    } else {
      walkForDotPrisma(p, depth + 1);
    }
  }
}

function cleanClientDir(clientDir) {
  if (!existsSync(clientDir)) return;
  let names;
  try {
    names = readdirSync(clientDir);
  } catch {
    return;
  }
  for (const name of names) {
    const p = path.join(clientDir, name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    const isEngine = name === "query_engine-windows.dll.node";
    const isTmp = /^query_engine\S*\.tmp\d*$/.test(name) || (name.includes("query_engine") && name.includes("tmp"));
    if (!isEngine && !isTmp) continue;
    try {
      unlinkSync(p);
    } catch {
      /* still locked — user must stop Node / IDE */
    }
  }
}

function resolvePrismaCli() {
  const require = createRequire(path.join(serverRoot, "package.json"));
  try {
    return require.resolve("prisma/build/index.js");
  } catch {
    return null;
  }
}

function runGenerate() {
  unlockPrismaQueryEnginesWindows();
  const prismaCli = resolvePrismaCli();
  if (!prismaCli) {
    console.error("[@pos/server] Could not resolve prisma CLI. Run `pnpm install` from the repo root.");
    return { status: 1, combined: "" };
  }
  const result = spawnSync(process.execPath, [prismaCli, "generate"], {
    cwd: serverRoot,
    encoding: "utf8",
    env: process.env,
  });
  const combined = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  return { status: result.status ?? 1, combined };
}

let { status, combined } = runGenerate();

if (status !== 0 && process.platform === "win32" && /EPERM|operation not permitted/i.test(combined)) {
  console.warn("[@pos/server] Retrying prisma generate once after unlock…");
  ({ status, combined } = runGenerate());
}

if (status === 0) {
  process.exit(0);
}

console.error(combined.trimEnd());
if (allowEperm && /EPERM|operation not permitted|EBUSY|access is denied/i.test(combined)) {
  printWindowsLockHelp();
  process.exit(0);
}

if (/EPERM|operation not permitted|EBUSY|access is denied/i.test(combined)) {
  printWindowsLockHelp();
}

process.exit(status);

function printWindowsLockHelp() {
  console.warn(`
[@pos/server] Prisma could not write the query engine (Windows file lock).

Do this in order:
  1) Stop the API and all "pnpm dev" terminals.
  2) Task Manager → end any "Node.js" processes (or run: taskkill /F /IM node.exe).
  3) In Cursor/VS Code: Command Palette → "Developer: Reload Window" (releases TS on Prisma files).
  4) Run again: pnpm db:generate

If it still fails: run PowerShell as Administrator, cd to this repo, then pnpm db:generate.
Also add an antivirus exclusion for this repo's node_modules folder.
`);
}
