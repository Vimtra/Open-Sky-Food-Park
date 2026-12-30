// Makes the zip for GoDaddy's Node.js Apps (Web Hosting plan -> Node.js Apps -> Add App -> upload a ZIP).
// GoDaddy unzips it, installs packages, runs `npm run build`, then `npm start` on its own servers.
//
//   npm run pack:godaddy                 -> ../upload/website/open-sky-web-godaddy.zip
//   npm run pack:godaddy -- --with-secrets  also puts the server-only keys in the zip (see upload/README.md)
//
// Reads web/.env.production.local (never committed). The NEXT_PUBLIC_* values are public by design
// (every visitor's browser gets them) and must be there at build time, so they always go in the zip
// as .env.production. Server secrets go in only with --with-secrets.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const withSecrets = process.argv.includes("--with-secrets");
const envFile = resolve(web, ".env.production.local");

if (!existsSync(envFile)) {
  console.error("Missing web/.env.production.local. Copy web/.env.example to it and fill in the live values first.");
  process.exit(1);
}
const lines = readFileSync(envFile, "utf8").split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l.trim()));
const value = (k) => (lines.find((l) => l.startsWith(`${k}=`)) ?? "").slice(k.length + 1).trim();
const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_SITE_URL"].filter((k) => !value(k));
if (missing.length) {
  console.error(`Fill these in web/.env.production.local first: ${missing.join(", ")}`);
  process.exit(1);
}
const publicLines = lines.filter((l) => l.startsWith("NEXT_PUBLIC_") && !l.startsWith("NEXT_PUBLIC_ALLOW_DEMO"));
const secretLines = lines.filter((l) => !l.startsWith("NEXT_PUBLIC_") && l.split("=")[1]?.trim());

// Fresh copies of the dish images and catalog from ../shared.
execFileSync(process.execPath, [resolve(web, "scripts/sync-shared.mjs")], { stdio: "inherit" });

const stage = resolve(os.tmpdir(), `open-sky-pack-${Date.now()}`);
mkdirSync(stage, { recursive: true });
const skip = new Set(["node_modules", ".next", ".vercel", ".turbo", "next-env.d.ts", "tsconfig.tsbuildinfo"]);
cpSync(web, stage, {
  recursive: true,
  filter: (src) => {
    const rel = src.slice(web.length).replace(/\\/g, "/").replace(/^\//, "");
    if (!rel) return true;
    const top = rel.split("/")[0];
    if (skip.has(top)) return false;
    if (/^\.env/.test(top) && top !== ".env.example") return false;
    if (rel.startsWith("next.config.compiled")) return false;
    return true;
  },
});
writeFileSync(resolve(stage, ".env.production"), `# Public values, baked into the site at build time.\n${publicLines.join("\n")}\n`);
if (withSecrets) {
  writeFileSync(resolve(stage, ".env.production.local"), `# Server-only keys. Keep this zip private.\n${secretLines.join("\n")}\n`);
}

const outDir = resolve(web, "../upload/website");
mkdirSync(outDir, { recursive: true });
const out = resolve(outDir, "open-sky-web-godaddy.zip");
rmSync(out, { force: true });
// Windows' own tar writes real zips with forward-slash paths (Linux servers need those).
const tar = process.platform === "win32" ? resolve(process.env.SystemRoot ?? "C:/Windows", "System32/tar.exe") : "zip";
const entries = readdirSync(stage); // package.json etc. at the zip root, with no "./" prefix
if (process.platform === "win32") execFileSync(tar, ["-a", "-c", "-f", out, "-C", stage, ...entries], { stdio: "inherit" });
else execFileSync("zip", ["-qr", out, ...entries], { cwd: stage, stdio: "inherit" });
rmSync(stage, { recursive: true, force: true });

console.log(`\nMade ${out}`);
console.log(withSecrets ? "It includes the server keys: keep it private and delete it after uploading." : "Server keys are NOT in it: add them in GoDaddy's environment settings (upload/README.md).");
