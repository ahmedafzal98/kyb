// Fails if the API key could reach the browser. Run after `npm run build`.
// The key comes from KYB_API_KEY, or from .env.local.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export function findInFiles(dir, needle) {
  const hits = [];
  if (!existsSync(dir)) return hits;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) hits.push(...findInFiles(path, needle));
    else if (readFileSync(path).includes(needle)) hits.push(path);
  }
  return hits;
}

function keyFromEnvFile() {
  if (!existsSync(".env.local")) return "";
  const line = readFileSync(".env.local", "utf8").split("\n").find((l) => l.startsWith("KYB_API_KEY="));
  return line ? line.slice("KYB_API_KEY=".length).trim() : "";
}

export function publicEnvUses(dir) {
  return findInFiles(dir, "NEXT_PUBLIC_");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const key = process.env.KYB_API_KEY || keyFromEnvFile();
  if (!key) {
    console.error("No KYB_API_KEY to look for: set it, or create .env.local");
    process.exit(2);
  }
  if (!existsSync(".next/static")) {
    console.error("No build found: run `npm run build` first");
    process.exit(2);
  }
  // Everything that is sent to the browser: the static bundle and prerendered pages
  const hits = [...findInFiles(".next/static", key), ...findInFiles(".next/server/app", key).filter((p) => p.endsWith(".html") || p.endsWith(".rsc"))];
  const publicVars = publicEnvUses("src");
  if (hits.length || publicVars.length) {
    for (const p of hits) console.error(`API key found in ${p}`);
    for (const p of publicVars) console.error(`NEXT_PUBLIC_ variable used in ${p}`);
    process.exit(1);
  }
  console.log("OK: the API key is not in the client bundle or prerendered pages");
}
