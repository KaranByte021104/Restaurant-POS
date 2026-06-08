/**
 * Flags service files whose exported async functions never reference `auditLog` or `writeAuditLog`.
 * Manual review required — many reads are correctly unlogged (Sprint 22).
 * Run: pnpm --filter @pos/server exec tsx scripts/audit-coverage-check.ts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const servicesDir = path.resolve(__dirname, "../src/services");

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, name.name);
    if (name.isDirectory()) out.push(...listTsFiles(p));
    else if (name.isFile() && name.name.endsWith(".service.ts")) out.push(p);
  }
  return out.sort();
}

function scanFile(filePath: string): { suspicious: string[] } {
  const src = fs.readFileSync(filePath, "utf8");
  if (!src.includes("export async function")) return { suspicious: [] };
  if (src.includes("writeAuditLog") || src.includes("auditLog.create")) return { suspicious: [] };

  const fnNames: string[] = [];
  const re = /export async function (\w+)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) fnNames.push(m[1]!);

  const mutating = fnNames.filter((n) =>
    /^(create|update|patch|delete|remove|set|add|record|cancel|void|merge|split|transfer|soft|login|logout|register|issue)/i.test(
      n,
    ),
  );
  return { suspicious: mutating };
}

function main() {
  const files = listTsFiles(servicesDir);
  console.log(`Scanned ${files.length} service files under src/services\n`);
  for (const f of files) {
    const rel = path.relative(servicesDir, f);
    const { suspicious } = scanFile(f);
    if (suspicious.length > 0) {
      console.log(`${rel}`);
      for (const s of suspicious) console.log(`  ? ${s} — no audit helper found in file`);
      console.log("");
    }
  }
}

main();
