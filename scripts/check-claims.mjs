#!/usr/bin/env node
// Claim guard for the two-Claude protocol (COLLAB.md rule 2). No dependencies.
//
//   node scripts/check-claims.mjs            branch mode: fails if this branch changes a file that another worker
//                                            has claimed in docs/collab/BOARD.md (Active lanes), unless this
//                                            branch is that claim's branch.
//   node scripts/check-claims.mjs --board    board mode: fails if two active claims list overlapping files
//                                            (reads your working copy of BOARD.md: run it before pushing a claim;
//                                            `--board main` checks the shared board on origin/main instead).
//   node scripts/check-claims.mjs --who <path>   prints which worker has claimed a path.
//
// Reads BOARD.md from origin/main (the shared truth), falling back to the working copy.
// Board format: in the Active lanes table, column 1 = worker (`A-city`), column 3 = branch(es), column 4 = files.
// Branches and files are the `backticked` items in those cells. File items are repo paths: `src/game/foo.js`,
// globs with * (one path part) / ** (any depth) / ? (one char), or a folder ending in / (everything under it).
// An override for one path, after the owner agreed with an OK line in LOG.md, is a commit-message trailer on the
// branch:   Claim-OK: src/game/foo.js by A-city
// Always free to edit (never claimable): docs/collab/**.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const sh = (c) => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const tryShell = (c) => { try { return sh(c); } catch { return null; } };

const ALWAYS_FREE = ['docs/collab/**'];

function globRe(g) {
  if (g.endsWith('/')) g += '**';
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}
const matches = (pat, path) => globRe(pat).test(path);
const ticks = (cell) => [...(cell || '').matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()).filter(Boolean);

function readBoard(preferLocal) {
  if (preferLocal) { try { return { text: readFileSync('docs/collab/BOARD.md', 'utf8'), src: 'working copy' }; } catch {} }
  tryShell('git fetch -q origin main');
  const fromMain = tryShell('git show origin/main:docs/collab/BOARD.md');
  if (fromMain) return { text: fromMain, src: 'origin/main' };
  return { text: readFileSync('docs/collab/BOARD.md', 'utf8'), src: 'working copy' };
}

function parseClaims(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^##\s+Active lanes/i.test(l));
  if (start < 0) return [];
  const claims = [];
  for (let i = start + 1; i < lines.length && !/^##\s/.test(lines[i]); i++) {
    const l = lines[i].trim();
    if (!l.startsWith('|') || /^\|\s*-{3}/.test(l) || /Agent-lane/i.test(l)) continue;
    const cells = l.split('|').slice(1, -1).map((c) => c.trim());
    const worker = cells[0]?.replace(/`/g, '').trim();
    if (!worker) continue;
    claims.push({ worker, branches: ticks(cells[2]), files: ticks(cells[3]).filter((f) => !/\s/.test(f)) });
  }
  return claims;
}

const arg = process.argv[2];
// --board checks the board you just edited (working copy); the other modes use the shared one on origin/main
const { text, src } = readBoard(arg === '--board' && process.argv[3] !== 'main');
const claims = parseClaims(text);

if (arg === '--who') {
  const p = process.argv[3];
  const who = claims.filter((c) => c.files.some((f) => matches(f, p)));
  console.log(who.length ? `${p}: claimed by ${who.map((c) => c.worker).join(', ')}` : `${p}: not claimed`);
  process.exit(0);
}

if (arg === '--board') {
  // two claims overlap when a file item of one matches an item of the other (or they are the same folder)
  const bad = [];
  const probe = (f) => f.replace(/\*\*\/?/g, 'x/').replace(/\*/g, 'x').replace(/\?/g, 'x').replace(/\/$/, '/x');
  for (let a = 0; a < claims.length; a++) for (let b = a + 1; b < claims.length; b++) {
    for (const fa of claims[a].files) for (const fb of claims[b].files) {
      if (matches(fa, probe(fb)) || matches(fb, probe(fa)) || fa === fb) bad.push(`${claims[a].worker} \`${fa}\`  vs  ${claims[b].worker} \`${fb}\``);
    }
  }
  if (bad.length) {
    console.log(`Overlapping claims on the board (${src}). The later claim must drop these files or agree with the owner in LOG.md:`);
    bad.forEach((x) => console.log('  ' + x));
    process.exit(1);
  }
  console.log(`Board OK (${src}): ${claims.length} active claims, no overlapping files.`);
  process.exit(0);
}

// branch mode
const branch = process.env.GITHUB_REF_NAME || tryShell('git rev-parse --abbrev-ref HEAD') || 'HEAD';
if (branch === 'main') { console.log('On main: nothing to check (claims are checked on branches).'); process.exit(0); }
const base = tryShell('git merge-base HEAD origin/main');
if (!base) { console.log('::error::Can\'t find where this branch left main; fetch more history (git fetch --depth=300 origin main).'); process.exit(1); }
const changed = (tryShell(`git diff --name-only ${base} HEAD`) || '').split('\n').filter(Boolean);
const msgs = tryShell(`git log --format=%B ${base}..HEAD`) || '';
const okPaths = [...msgs.matchAll(/^Claim-OK:\s*(\S+)\s+by\s+(\S+)/gim)].map((m) => ({ path: m[1], by: m[2] }));

const mine = claims.filter((c) => c.branches.some((b) => matches(b, branch)));
const others = claims.filter((c) => !mine.includes(c));
const conflicts = [];
for (const f of changed) {
  if (ALWAYS_FREE.some((p) => matches(p, f))) continue;
  for (const c of others) {
    if (!c.files.some((p) => matches(p, f))) continue;
    if (okPaths.some((o) => o.by === c.worker && matches(o.path, f))) continue;
    conflicts.push(`${f}  (claimed by ${c.worker})`);
  }
}
const label = mine.length ? `claim ${mine.map((c) => c.worker).join(', ')}` : 'no claim on the board';
if (conflicts.length) {
  console.log(`::error::Branch ${branch} (${label}) changes files another worker has claimed on docs/collab/BOARD.md (${src}):`);
  conflicts.forEach((x) => console.log('  ' + x));
  console.log('Fix: undo those changes, or ask the owner (HEADS-UP in LOG.md) and once they answer OK add a commit trailer');
  console.log('"Claim-OK: <path> by <worker>", or wait until their claim is released. If this branch IS that claim, add the');
  console.log('branch name to its Branch cell on the board.');
  process.exit(1);
}
console.log(`Claims OK: ${branch} (${label}) touches ${changed.length} files, none claimed by another worker.`);
