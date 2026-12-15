// Run only the checks your change needs (R9: saves Claude credit). GitHub still runs every check on your branch.
//   npm run check:changed                 files changed since this branch left origin/main (committed or not)
//   npm run check:changed -- --list       only print which checks and why, don't run them
//   npm run check:changed -- --base <ref> compare with another ref
//   npm run check:changed -- <file> ...   pretend these files changed
// How it picks: a changed check script runs itself; a changed game file runs every check that imports it directly,
// or, if none does, the checks that import the game files importing it (one step out). Files that almost every
// check uses (headless.mjs, ctx.js, 00-scene.js, package.json...) and files no check reaches get the quick smoke
// set below instead: for those, the branch's run on GitHub is the real test. Docs and .md files need no checks.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { listChecks } from "./check-suite.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const SMOKE = ["start", "fit", "drive", "move", "shoot", "entry", "map"];
const HUB_LIMIT = 20; // a file more than this many checks import counts as everywhere: smoke set + GitHub
const CORE = new Set(["package.json", "package-lock.json", "vite.config.js", "index.html", "scripts/headless.mjs"]);
// test tooling and workflows: the branch's run on GitHub is their test, no game check needed here
const TOOLING = /^(\.github\/|scripts\/(check-suite\.mjs|check-changed\.mjs|check-times\.json|code-hash\.sh|check-claims\.mjs|collab-status\.sh|backup\.sh)$)/;

const args = process.argv.slice(2);
const listOnly = args.includes("--list");
const bi = args.indexOf("--base");
const base = bi >= 0 ? args[bi + 1] : "origin/main";
const given = args.filter((a, i) => !a.startsWith("--") && !(bi >= 0 && i === bi + 1));

const sh = (c) => execSync(c, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
let changed;
if (given.length) changed = given.map((f) => path.relative(root, path.resolve(f)));
else {
  let mb = "";
  try { mb = sh(`git merge-base ${base} HEAD`); } catch { console.log(`(can't find ${base}: comparing with HEAD only; try git fetch)`); }
  const files = new Set();
  for (const c of [mb && `git diff --name-only ${mb}`, "git diff --name-only HEAD", "git ls-files --others --exclude-standard"]) {
    if (!c) continue;
    for (const f of sh(c).split("\n")) if (f) files.add(f);
  }
  changed = [...files];
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const checks = listChecks();
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']+)["']/g;
const importsOf = (file) => {
  if (!existsSync(file)) return [];
  return [...readFileSync(file, "utf8").matchAll(IMPORT)].map((m) => path.normalize(path.join(path.dirname(file), m[1])));
};

// check -> its script, file -> checks importing it directly
const scriptOf = {};
const direct = new Map();
for (const n of checks) {
  const m = (pkg.scripts["check:" + n] || "").match(/node\s+(\S+\.mjs)/);
  if (!m) continue;
  scriptOf[n] = path.normalize(m[1]);
  for (const f of importsOf(scriptOf[n])) (direct.get(f) || direct.set(f, new Set()).get(f)).add(n);
}
// game file -> game files importing it (for the one step out)
const importers = new Map();
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk("src").filter((f) => /\.(m?js|jsx)$/.test(f)))
  for (const g of importsOf(f)) (importers.get(g) || importers.set(g, new Set()).get(g)).add(f);

const pick = new Set();
const why = [];
let smoke = false;
for (const f of changed) {
  if (f.startsWith("docs/") || f.endsWith(".md")) continue;
  if (TOOLING.test(f)) { why.push(`${f}: test tooling, checked by the run on GitHub`); continue; }
  const own = Object.keys(scriptOf).find((n) => scriptOf[n] === f);
  if (own) { pick.add(own); why.push(`${f}: it is check:${own}`); continue; }
  if (CORE.has(f)) { smoke = true; why.push(`${f}: used by every check (smoke set here, the full run on GitHub)`); continue; }
  let hit = direct.get(f);
  if (hit && hit.size > HUB_LIMIT) { smoke = true; why.push(`${f}: used by ${hit.size} checks (smoke set here, the full run on GitHub)`); continue; }
  if (!hit || !hit.size) {
    hit = new Set();
    for (const g of importers.get(f) || []) {
      const d = direct.get(g);
      if (d && d.size <= HUB_LIMIT) d.forEach((n) => hit.add(n));
    }
  }
  if (hit.size) { hit.forEach((n) => pick.add(n)); why.push(`${f}: ${[...hit].map((n) => "check:" + n).join(" ")}`); }
  else { smoke = true; why.push(`${f}: no check reaches it directly (smoke set here, the full run on GitHub)`); }
}
if (smoke) SMOKE.forEach((n) => pick.add(n));

const order = checks.filter((n) => pick.has(n));
let t = {};
try { t = JSON.parse(readFileSync("scripts/check-times.json", "utf8")).times || {}; } catch {}
const est = order.reduce((s, n) => s + (t[n] ?? 20), 0);
console.log(changed.length ? `Changed since ${base}:` : `Nothing changed since ${base}.`);
for (const w of why) console.log("  " + w);
if (!order.length) { console.log("No checks needed."); process.exit(0); }
console.log(`\n${order.length} of ${checks.length} checks, about ${Math.round(est / 60)} min: ${order.map((n) => "check:" + n).join(" ")}`);
if (listOnly) process.exit(0);
process.exit(spawnSync("node", ["scripts/check-suite.mjs", "--only", order.join(",")], { stdio: "inherit" }).status ?? 1);
