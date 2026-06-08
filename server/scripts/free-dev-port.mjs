/**
 * Frees a TCP listen port before `pnpm dev` (Windows netstat parsing is reliable;
 * the `kill-port` package can mis-parse PIDs and report success without killing the listener).
 */
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const port = Number.parseInt(process.argv[2] ?? "3001", 10);
if (!Number.isFinite(port) || port < 1 || port > 65535) {
  console.error("[free-dev-port] Invalid port:", process.argv[2]);
  process.exit(1);
}

/** Avoid matching :3001 inside :30010 etc. */
const portInAddr = new RegExp(`:${port}\\b`);

function pidsListeningOnPortWin32() {
  const out = execFileSync("netstat", ["-ano"], { encoding: "utf8" });
  const pids = new Set();
  for (const line of out.split(/\r?\n/)) {
    if (!line.includes("LISTENING")) continue;
    if (!portInAddr.test(line)) continue;
    const m = line.match(/LISTENING\s+(\d+)\s*$/);
    if (m) pids.add(m[1]);
  }
  return pids;
}

function pidsListeningOnPortUnix() {
  try {
    const out = execFileSync("lsof", ["-i", `TCP:${port}`, "-sTCP:LISTEN", "-t"], {
      encoding: "utf8",
    });
    return new Set(
      out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    );
  } catch {
    return new Set();
  }
}

async function main() {
  const pids =
    process.platform === "win32" ? pidsListeningOnPortWin32() : pidsListeningOnPortUnix();

  if (pids.size === 0) {
    process.stderr.write(`[free-dev-port] Nothing listening on TCP ${port}\n`);
    return;
  }

  for (const pid of pids) {
    if (pid === String(process.pid)) continue;
    try {
      if (process.platform === "win32") {
        execFileSync("taskkill", ["/F", "/PID", pid], { stdio: "inherit" });
      } else {
        process.kill(Number(pid), "SIGKILL");
      }
    } catch {
      /* ignore — process may have exited */
    }
  }

  if (process.platform === "win32") await sleep(150);

  process.stderr.write(`[free-dev-port] Freed TCP ${port} (PIDs: ${[...pids].join(", ")})\n`);
}

await main();
