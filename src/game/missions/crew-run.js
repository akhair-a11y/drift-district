// crew-mg (docs/handoff/crew-mg.md): the crew rules inside the jobs' own runs (37.8 follow-up). activity.js gives
// every crew job's run (a job's minigame with two or more players) these rules; this file holds the shared pieces:
//  - who is still in (ctx.crewIn: members not out for good and not gone) and "the whole crew is down" (crewDown):
//    a job's host fails it only then, never because the leader alone went down;
//  - one player left does both halves (soloNow): the jobs with two roles (the sea jobs, the heist finales' keycards)
//    let the last one do both at the slower solo pace (two-person.js SOLO_FALLBACK_SPEED_MULT);
//  - the host hand-over: when the run's host (the leader's game) leaves or drops, the next member still connected
//    takes over the run (activity.js; the job's adoptHost(ctx, last state) rebuilds the host's side from the last state
//    the old host sent) and the lead on the server (engine.js claimLead);
//  - adoptSquad: the new host's own enemies, standing where the old host's last state had them (living ones only);
//  - the crew line on the objective tracker during the run (who leads, who's down, out or gone).
// Nothing here decides money: the server pays (worker/missions.js), once, to the players still in.
import * as THREE from "three";
import { scene } from "../00-scene.js";
import { KINDS, clearHostEnemies, endSquad, spawnEnemy } from "../mg-npc.js";

export const CREW_RUN = Object.freeze({
  handoverS: 2.5,  // the run's host silent this long (no state for this run): the next member takes over
  lineEvery: 0.5,  // the tracker's crew line is rebuilt at most this often (seconds)
});

// the whole crew is out (every member out for good or gone). Off a crew run (solo, a guest's fun run): just me.
export function crewDown(ctx) {
  if (ctx && typeof ctx.crewOut === "function") return ctx.crewOut();
  return !!ctx && ctx.done === 2;
}
// one player (or none) left in the run: they do every role, at the slower solo pace where the job has one
export function soloNow(ctx) {
  if (!ctx) return true;
  const n = Array.isArray(ctx.crewIn) ? ctx.crewIn.length : Array.isArray(ctx.members) ? ctx.members.length : 1;
  return n < 2;
}
// the member who takes over a run whose host is gone: the first in the run's order who is still connected, preferring
// one who isn't out for good. members: the run's order; old: the host that's gone; connected(id), out(id): booleans
export function successorOf(members, old, connected, out) {
  const cands = (members || []).filter((id) => id !== old && connected(id));
  return cands.find((id) => !out(id)) || cands[0] || null;
}
// the crew line under the tracker's title: "CREW · YOU LEAD · SAM IN · KAI DOWN 22s · JO OUT"
// rows: [{ name, me, lead, state: in | down | out | gone | done, left? (seconds, down) }]
export function crewLineOf(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return "";
  const bits = [];
  const me = rows.find((r) => r.me);
  const lead = rows.find((r) => r.lead);
  bits.push(me && me.lead ? "YOU LEAD" : lead ? `${String(lead.name).toUpperCase()} LEADS` : "LEAD OPEN");
  for (const r of rows) {
    if (r.me) { if (r.state !== "in" && r.state !== "done") bits.push(`YOU ${r.state.toUpperCase()}${r.state === "down" && Number.isFinite(r.left) ? " " + Math.ceil(r.left) + "s" : ""}`); continue; }
    const st = r.state === "down" && Number.isFinite(r.left) ? `DOWN ${Math.ceil(r.left)}s` : r.state === "done" ? "IN" : String(r.state || "in").toUpperCase();
    bits.push(`${String(r.name).toUpperCase()} ${st}`);
  }
  const live = rows.filter((r) => r.state === "in" || r.state === "down" || r.state === "done").length;
  return ("CREW " + live + "/" + rows.length + " · " + bits.join(" · ")).slice(0, 96);
}

// the new host's enemies: one of each living enemy in the old host's last state (mg-npc.js squadNet rows:
// [idx, x, z, heading, anim, kind id, flags (1 = down or dead), y?, ...]), where it stood. extra(row, i) adds
// spawnEnemy's extras (a name, a look); after(p, row, i) sets the job's own fields (a patrol point, alert).
export function adoptSquad(sq, rows, { extra, after } = {}) {
  const out = [];
  if (!sq || !Array.isArray(rows)) return out;
  rows.forEach((row, i) => {
    if (!Array.isArray(row) || row.length < 7 || (row[6] & 1)) return;
    const kn = Object.keys(KINDS).find((n) => KINDS[n].id === row[5]);
    if (!kn || !Number.isFinite(row[1]) || !Number.isFinite(row[2])) return;
    const p = spawnEnemy(sq, kn, row[1], row[2], { h: Number.isFinite(row[3]) ? row[3] : 0, ...(extra ? extra(row, i) : {}) });
    if (!p) return;
    if (Number.isFinite(row[7])) p.pos.y = row[7];
    if (after) after(p, row, i);
    out.push(p);
  });
  return out;
}
// a plain object copy of the old host's state without the fields the new host rebuilds itself (its enemies: "e")
export function hostCopy(d, drop = ["e"]) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const o = JSON.parse(JSON.stringify(d));
  for (const k of drop) delete o[k];
  return o;
}

// ---------------------------------------------------------------- crew-mg2: what a member who's gone had on them
// When a member leaves the run (or their game drops) or is out for good, the loot they carried isn't lost: the host
// drops it where they were last seen (ctx.spotOf, activity.js) as a pickup any crew member can take (E there), in the
// job's shared state as S.dr = [{ x, z, y, ...what }]. The job decides what "what" is (bags, cash and weight, items)
// and still caps what one player carries; the server caps the job's loot as before.
export const DROP = Object.freeze({ r: 2.2, dy: 2.5, sec: 0.6, max: 16 });
const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
// a member's last place: activity.js's spotOf, else their peer's place now (null: nowhere known)
export function spotOf(ctx, id, q) {
  const s = ctx && typeof ctx.spotOf === "function" ? ctx.spotOf(id) : null;
  if (s) return s;
  const p = q && q.p;
  return p && Number.isFinite(p.x) && Number.isFinite(p.z) ? { x: p.x, y: Number.isFinite(p.y) ? p.y : 0, z: p.z } : null;
}
// drop `what` at `at` into the shared state's list (the oldest goes past DROP.max)
export function dropLoot(S, at, what = {}) {
  if (!S || !at || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return null;
  if (!Array.isArray(S.dr)) S.dr = [];
  if (S.dr.length >= DROP.max) S.dr.shift();
  const d = { ...what, x: r1(at.x), z: r1(at.z), y: r1(at.y) };
  S.dr.push(d);
  return d;
}
// the nearest drop within reach of (x, y, z): its index, or -1
export function dropNear(dr, x, y, z, r = DROP.r) {
  let best = -1, bd = r;
  (Array.isArray(dr) ? dr : []).forEach((d, i) => {
    const h = Math.hypot(d.x - x, d.z - z);
    if (h < bd && Math.abs((d.y || 0) - (y || 0)) < DROP.dy) { bd = h; best = i; }
  });
  return best;
}
// every member gone or out for good who still carries something (has(id)): drop(id, their last place or null, name);
// me too when I'm the host and out for good (my friends play on)
export function sweepCarried(ctx, has, drop) {
  for (const q of ctx.peers()) if ((q.gone || q.done === 2) && has(q.id)) drop(q.id, spotOf(ctx, q.id, q), q.name);
  if (ctx.owner && ctx.done === 2 && has(ctx.me)) drop(ctx.me, spotOf(ctx, ctx.me, null), "YOU");
}
// the tracker's markers for the drops, and a key that changes when they do
export const dropMarks = (dr, label = "Dropped loot") => (Array.isArray(dr) ? dr.map((d) => ({ at: [d.x, d.z, d.y], kind: "pickup", label })) : []);
export const dropKey = (dr) => (Array.isArray(dr) && dr.length ? "d" + dr.map((d) => d.x + "," + d.z).join(";") : "");
// the drops in the world: a dark bag each (everyone draws them from the shared state)
let dropGeo = null, dropMat = null;
export function showDrops(D, dr) {
  const list = Array.isArray(dr) ? dr : [];
  if (!D.dropG) {
    if (!list.length) return;
    try {
      dropGeo = dropGeo || new THREE.BoxGeometry(0.55, 0.4, 0.4);
      dropMat = dropMat || new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 0.9 });
      D.dropG = new THREE.Group(); scene.add(D.dropG);
    } catch { D.dropG = { children: [], add() {}, visible: false }; return; }
  }
  const G = D.dropG;
  while (G.children.length < list.length) G.add(new THREE.Mesh(dropGeo, dropMat));
  G.children.forEach((m, i) => { const d = list[i]; m.visible = !!d; if (d) m.position.set(d.x, (d.y || 0) + 0.2, d.z); });
}
export function hideDrops(D) {
  if (D && D.dropG) { if (D.dropG.parent) D.dropG.parent.remove(D.dropG); D.dropG = null; }
}
// a returning old host gives the run back (activity.js yieldHost): its own enemies go (the new host's game runs them
// now; this game draws the new host's from its state); keys: the job's squad fields on ctx.data
export function yieldSquads(D, keys = ["sq"]) {
  for (const k of keys) if (D && D[k]) { try { endSquad(D[k]); } catch { /* gone */ } D[k] = null; }
  clearHostEnemies();
}
