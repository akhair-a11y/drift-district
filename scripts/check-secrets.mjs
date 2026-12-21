// check:secrets (online plan 31.5): the public repo holds no secrets.
// Scans every tracked text file for private keys, cloud and API tokens, .env / .dev.vars files, Wrangler secrets
// written into wrangler.toml, and literal passwords in code. The account API's own "no hash or password leaves the
// server" checks are in check:accounts and check:save. Exit code 1 on any finding.   npm run check:secrets
import { execSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const files = execSync("git ls-files", { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
const RULES = [
  [/-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |)PRIVATE KEY-----/, "a private key"],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, "a GitHub token"],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}\b/, "a GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "a Google API key"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/, "a Slack token"],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b/, "an AI provider key"],
  [/\b(?:CLOUDFLARE|CF)_API_TOKEN\s*[=:]\s*["']?[A-Za-z0-9_-]{20,}/, "a Cloudflare API token"],
  [/\b(?:password|passwd|secret|api[_-]?key|auth[_-]?token)\s*[:=]\s*["'][^"'\s]{12,}["']/i, "a literal secret in code"],
];
const SKIP = /\.(png|jpe?g|gif|webp|glb|gltf|bin|ogg|mp3|wav|woff2?|ttf|ico|blend|zip)$|^package-lock\.json$/;
// test data that looks like a secret on purpose (the checks' own fake passwords are short phrases, not secrets)
const ALLOW = [/scripts\/check-secrets\.mjs$/];
let bad = 0;
for (const f of files) {
  if (/(^|\/)\.env(\.|$)|(^|\/)\.dev\.vars$/.test(f)) { bad++; console.log(`FAIL ${f}: an env/secrets file is tracked`); continue; }
  if (SKIP.test(f) || ALLOW.some((r) => r.test(f))) continue;
  let text;
  try { if (statSync(root + f).size > 3e6) continue; text = readFileSync(root + f, "utf8"); } catch { continue; }
  for (const [re, what] of RULES) {
    const m = text.match(re);
    if (m) { bad++; const line = text.slice(0, m.index).split("\n").length; console.log(`FAIL ${f}:${line}: looks like ${what}`); }
  }
}
const wr = readFileSync(root + "wrangler.toml", "utf8");
if (/^\s*\[vars\][\s\S]*?(token|secret|password|key)\s*=/im.test(wr)) { bad++; console.log("FAIL wrangler.toml: a secret under [vars] (use `wrangler secret put`)"); }
console.log(bad ? `${bad} finding(s)` : `secrets check passed (${files.length} tracked files)`);
process.exit(bad ? 1 : 0);
