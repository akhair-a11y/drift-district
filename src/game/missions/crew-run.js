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
import { KINDS, spawnEnemy } from "../mg-npc.js";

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
