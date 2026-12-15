// The game's check suite, split into parallel shards (COLLAB.md rule 3, R9).
// The list of checks is `check:all` in package.json: add a new check there and it runs everywhere (branch Checks,
// Deploy). Shards are balanced by scripts/check-times.json (seconds per check; unknown checks count as 20 s).
//
//   node scripts/check-suite.mjs --list              every check, in check:all order
//   node scripts/check-suite.mjs --matrix 8          JSON [1..8] for a GitHub Actions matrix
//   node scripts/check-suite.mjs --show 8            which checks each of 8 shards runs, with estimated time
//   node scripts/check-suite.mjs --shard 3/8         run shard 3 of 8 (all its checks, even after a failure)
//   node scripts/check-suite.mjs --only a,b          run check:a and check:b
//   node scripts/check-suite.mjs --times <run id>    print fresh timings from a GitHub run (to update check-times.json)
// Exit code 1 if any check failed. Every check's time goes to the job summary on GitHub.
import { readFileSync, appendFileSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_SECONDS = 20;
// Checks whose failures on GitHub come from timing (the game reads the wall clock in places, and GitHub's machines
// are slower and busier than ours), not from the code: they pass on every seed locally on the same commit. A failure
// of one of these is re-run once in the same job, and a pass on the retry is shown as a warning, not hidden. A real
// bug fails both times (the runs are seeded, so the same code does the same thing). Add a check here only with
// evidence, and say which run showed it.
export const RETRY_ONCE = {
  cops: "officers never hit you / didn't back off, about 1 run in 12 (HANDOFF.md, Dec 13)",
  chase: "door gunner, about 1 run in 12 (HANDOFF.md, Dec 13)",
  audio: "1 one-shot still connected after they ended: run 49460184525 on s29-downtown; passes seeds 1-3 locally on the same commit",
};

export function listChecks() {
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const all = pkg.scripts["check:all"] || "";
  const names = [...all.matchAll(/npm run (check:[\w-]+)/g)].map((m) => m[1].slice(6));
  for (const n of names) if (!pkg.scripts["check:" + n]) throw new Error(`check:all lists check:${n}, which package.json doesn't define`);
  return [...new Set(names)];
}

function times() {
  try { return JSON.parse(readFileSync(path.join(root, "scripts/check-times.json"), "utf8")).times || {}; }
  catch { return {}; }
}

// Longest-first into the least loaded shard: deterministic, so every job computes the same split.
export function shards(n) {
  const t = times();
  const checks = listChecks().map((name, i) => ({ name, i, s: t[name] ?? DEFAULT_SECONDS }));
  checks.sort((a, b) => b.s - a.s || a.i - b.i);
  const out = Array.from({ length: n }, () => ({ total: 0, checks: [] }));
  for (const c of checks) {
    let best = out[0];
    for (const o of out) if (o.total < best.total) best = o;
    best.total += c.s;
    best.checks.push(c);
  }
  for (const o of out) o.checks.sort((a, b) => a.i - b.i);
  return out.map((o) => ({ total: o.total, checks: o.checks.map((c) => c.name) }));
}

function run(names, label) {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  const rows = [];
  const failed = [];
  const t0 = Date.now();
  for (const name of names) {
    const ci = !!process.env.GITHUB_ACTIONS;
    if (ci) console.log(`::group::check:${name}`);
    else console.log(`\n=== check:${name}`);
    const s = Date.now();
    let r = spawnSync("npm", ["run", "-s", "check:" + name], { cwd: root, stdio: "inherit" });
    let note = "";
    if (r.status !== 0 && RETRY_ONCE[name]) {
      console.log(`check:${name} failed; it is timing-bound on GitHub (${RETRY_ONCE[name]}): running it once more`);
      r = spawnSync("npm", ["run", "-s", "check:" + name], { cwd: root, stdio: "inherit" });
      note = r.status === 0 ? " (passed on the retry)" : " (failed twice)";
    }
    const sec = Math.round((Date.now() - s) / 1000);
    if (ci) console.log("::endgroup::");
    const ok = r.status === 0;
    if (ok && note && ci) console.log(`::warning title=check:${name} passed on a retry::check:${name} failed once and passed on the retry (timing on GitHub's machine). If this keeps happening, look at it.`);
    if (!ok) { failed.push(name); if (ci) console.log(`::error title=check:${name} failed::check:${name} failed (see its group above)`); }
    console.log(`${ok ? "ok  " : "FAIL"} check:${name} ${sec}s${note}`);
    rows.push(`| check:${name} | ${ok ? "ok" : "**FAILED**"}${note} | ${sec} s |`);
  }
  const total = Math.round((Date.now() - t0) / 1000);
  console.log(`\n${label}: ${names.length - failed.length}/${names.length} passed in ${total}s` + (failed.length ? `; failed: ${failed.map((f) => "check:" + f).join(", ")}` : ""));
  if (summary) appendFileSync(summary, `### ${label}: ${failed.length ? failed.length + " failed" : "all passed"} (${total} s)\n| check | result | time |\n| --- | --- | --- |\n${rows.join("\n")}\n`);
  return failed.length ? 1 : 0;
}

function fromRun(id) {
  const json = execFileSync("gh", ["api", `repos/akhair-a11y/drift-district/actions/runs/${id}/jobs?per_page=100`], { encoding: "utf8" });
  const t = {};
  for (const j of JSON.parse(json).jobs) {
    // the per-check lines this script prints: "ok   check:x 12s"
    const log = spawnSync("gh", ["api", `repos/akhair-a11y/drift-district/actions/jobs/${j.id}/logs`], { encoding: "utf8" }).stdout || "";
    for (const m of log.matchAll(/(?:ok  |FAIL) check:([\w-]+) (\d+)s(?! \()/g)) t[m[1]] = Number(m[2]);
  }
  return t;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [flag, arg] = process.argv.slice(2);
  if (flag === "--list") console.log(listChecks().join("\n"));
  else if (flag === "--matrix") console.log(JSON.stringify(Array.from({ length: Number(arg) }, (_, i) => i + 1)));
  else if (flag === "--show") shards(Number(arg)).forEach((s, i) => console.log(`shard ${i + 1}: ~${s.total}s  ${s.checks.join(" ")}`));
  else if (flag === "--shard") {
    const [i, n] = arg.split("/").map(Number);
    if (!(i >= 1 && i <= n)) throw new Error("use --shard <i>/<n>, e.g. --shard 3/8");
    process.exit(run(shards(n)[i - 1].checks, `Shard ${i}/${n}`));
  } else if (flag === "--only") {
    const known = new Set(listChecks());
    const names = arg.split(",").map((s) => s.replace(/^check:/, "").trim()).filter(Boolean);
    for (const n of names) if (!known.has(n)) console.log(`(check:${n} isn't in check:all; running it anyway)`);
    process.exit(run(names, "Checks"));
  } else if (flag === "--times") {
    const t = { ...times(), ...fromRun(arg) };
    console.log(JSON.stringify(Object.fromEntries(Object.entries(t).sort()), null, 1));
  } else {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).join("\n"));
  }
}
