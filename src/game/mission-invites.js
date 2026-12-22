/*
  Online plan 37.7 in the game (A-mountaudit): crew job invites. The pure rules are missions/join.js (G-37-7: the 30 s
  invite window, auto-expiry counts as a decline) and the card is src/ui/MissionInviteCard.jsx; the server decides who
  is invited, the split and the pay (worker/missions.js: /api/mission/start with crew names, /api/mission/accept).

  - A leader in a crew (R60 crew.js, online) who takes a job on the job board (O, or the laptop's Jobs tab) starts it
    with the crew invited: each member's account name (their name in the room). A name the server refuses (a guest, a
    player already on a job) is dropped and the rest tried again, like the minigame bridge (missions/engine.js).
  - A signed-in crew member's game asks for its invites every MI_CFG.pollS seconds while they're in a crew and not on a
    job (missions.refresh(): /api/mission/status). A new invite shows the invite card: the job, the leader, the crew,
    your share of the pay and a 30 s countdown. Accept (or ENTER) joins through /api/mission/accept (the server's yes);
    Decline (or BACKSPACE) or letting it run out declines. The leader's game runs the job's steps; the server pays
    every accepted member their share once the leader finishes.
  Hooks: crewStart (src/ui/job-board.jsx loadMods: the board's start), stepMissionInvites (35c-step-world.js),
  inviteKey (33-input-handlers.js: ENTER / BACKSPACE while the card is up). Gate: check:mounts (check:missionjoin for
  the pure rules).
*/
import { net } from "./00-scene.js";
import { flash } from "./14-law-loop.js";
import { crew } from "./23-online.js";
import { account, sessionToken } from "./account.js";
import { missions } from "./missions/engine.js";
import { missionById } from "./missions/catalogue.js";
import { INVITE_CONSTANTS, getInviteCountdownMs } from "./missions/join.js";

export const MI_CFG = { pollS: 4 };
const env = { now: () => Date.now(), engine: () => missions };
export function configureInvites(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

export const MI = { card: null, seen: new Set(), pollT: 0, busy: false, ver: 0, polls: 0 };
const subs = new Set();
export function onInvites(fn) { subs.add(fn); return () => subs.delete(fn); }
function emit() { MI.ver++; for (const f of subs) { try { f(MI); } catch { /* a HUD's own trouble */ } } }
const signed = () => account.state === "signed" && !!sessionToken();
const live = (c) => !!c && (c.phase === "starting" || c.phase === "run" || c.phase === "finishing");

// the other players in my crew, by their names in the room (their account names when signed in)
export function crewNames() {
  if (!crew || !crew.active || !crew.active()) return [];
  const out = [];
  for (const id of crew.snapshot().members) {
    if (id === net.id) continue;
    const p = net.peers && net.peers.get(id), n = p && typeof p.name === "string" ? p.name.trim() : "";
    if (n && !out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
  }
  return out;
}

// the job board's start: with my crew invited when I'm in one (signed in); solo otherwise
export async function crewStart(id, opts = {}) {
  const E = env.engine(), crewList = signed() ? crewNames() : [];
  if (!crewList.length) return E.start(id, opts);
  let names = crewList.slice();
  for (let i = 0; i <= crewList.length; i++) {
    const r = await E.start(id, { ...opts, crew: names });
    if (r && r.ok) {
      if (names.length) flash(`CREW INVITED · ${names.length} PLAYER${names.length === 1 ? "" : "S"}`, "#9fe870", 2);
      return r;
    }
    const err = String((r && r.error) || "").toLowerCase();
    const who = names.slice().sort((a, b) => b.length - a.length).find((n) => err.includes(n.toLowerCase()));
    if (!who) return r;
    names = names.filter((n) => n !== who);
  }
  return E.start(id, opts);
}

// what the card shows (null: none)
export function inviteView() {
  const c = MI.card;
  if (!c) return null;
  return { ...c, leftMs: getInviteCountdownMs({ invites: { me: { status: "pending", expiresAt: c.until } } }, "me", env.now()) };
}

export async function answerInvite(accept) {
  const c = MI.card;
  if (!c || MI.busy) return { ok: false };
  MI.busy = true; emit();
  const r = await env.engine().acceptInvite(c.ref, !!accept);
  MI.busy = false; MI.card = null;
  if (accept) flash(r && r.ok ? `ON THE JOB${Number.isFinite(c.sharePct) ? ` · ${c.sharePct}% OF THE PAY` : ""}` : String((r && r.error) || "COULDN'T JOIN").toUpperCase(), r && r.ok ? "#9fe870" : "#ffb347", 2.4);
  emit();
  return r;
}
// ENTER accepts, BACKSPACE declines while the card is up (33-input-handlers.js): true when the key was ours
export function inviteKey(code) {
  if (!MI.card || MI.busy) return false;
  if (code === "Enter") { void answerInvite(true); return true; }
  if (code === "Backspace") { void answerInvite(false); return true; }
  return false;
}

function pick(status) {
  const t = env.now();
  for (const v of (status && status.invites) || []) {
    if (!v || !v.ref || MI.seen.has(v.ref)) continue;
    if (Number.isFinite(v.expires) && Number.isFinite(status.now) && v.expires <= status.now) continue;
    MI.seen.add(v.ref);
    const def = missionById(v.id);
    return { ref: v.ref, id: v.id, name: def ? def.name : v.id, leader: v.leader || "", players: v.players || 2, maxPlayers: def ? def.crew.max : 4,
      sharePct: Number.isFinite(v.sharePct) ? v.sharePct : null, payout: def ? def.payout.max : null, until: t + INVITE_CONSTANTS.expireMs };
  }
  return null;
}

// every frame (35c-step-world.js)
export function stepMissionInvites(dt) {
  const E = env.engine();
  if (MI.card && env.now() >= MI.card.until && !MI.busy) { void answerInvite(false); return; }   // ran out: a decline
  if (!signed() || !(net.state === "on") || !crew.active() || live(E.current())) { MI.pollT = 0; return; }
  MI.pollT -= dt;
  if (MI.pollT > 0 || MI.card) return;
  MI.pollT = MI_CFG.pollS;
  MI.polls++;
  void E.refresh().then(() => {
    if (MI.card || live(E.current())) return;
    const c = pick(E.status());
    if (c) { MI.card = c; mountInviteHud(); flash(`JOB INVITE · ${String(c.leader).toUpperCase()}`, "#ffd34d", 1.8); emit(); }
  }).catch(() => {});
}
export function resetInvites() { MI.card = null; MI.seen.clear(); MI.pollT = 0; MI.busy = false; emit(); }

// the card (browser only; never in the headless checks): a React root of its own over the game
let hudOn = false;
export function mountInviteHud() {
  if (hudOn || globalThis.__DD_HEADLESS || typeof document === "undefined" || !document.body) return;
  hudOn = true;
  import("../ui/InviteHud.jsx").then((m) => m.mountInviteHud()).catch(() => { hudOn = false; });
}
