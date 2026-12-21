/*
  Online plan 40.2 (PLAN.md "Keeping a shared world fair"): passive mode in the browser. The server decides
  (worker/passive.js); this file asks it and keeps its answer; passive-pvp.js gates player-vs-player damage by it.

  Toggle: MENU -> ONLINE -> PASSIVE MODE (src/ui/OnlinePanel.jsx), signed-in players only. Guests have no passive
  mode (nothing on the server to hold its cooldown; their play is unchanged). At most one switch every 2 minutes,
  either way (checked here for the message, and by the server, which decides). It can't be switched on during a raid
  or within 5 minutes of one (raid hook below).

  While passive, in free roam: no damage either way between you and other players: shots, punches, knives, axes,
  grenades, rockets and their blasts, and hits on each other's cars (passive-pvp.js passiveBlocks, used by
  18-combat-core.js hitPed / rayHit / lock-on, 19-melee-npc.js meleeHit, 23-online.js netDirect and the pvp / carhit
  handlers, chain-boom.js peerBooms). Your bullets pass through a passive player (and theirs through you), and lock-on skips them. No jobs either: the
  mission engine refuses to start one (missions/engine.js blocked) and the server refuses /api/mission/start and
  accepting an invite. Police, NPCs and traffic still treat you as usual.
  Minigames (deathmatch, royale, PvR, wrestling and the rest) are opt-in fights: passive doesn't apply inside them.
  While a minigame runs for you, you aren't passive for anyone (your state says so), and you're passive again when
  it ends.
  Others see it: my state carries ps: 1 while I'm passive (23-online.js sendState -> passive-pvp.js
  passiveNet); their game tints my name tag a pale ghost blue and fades it (passive-pvp.js tintTags).

  Files: this one holds the state, the server calls and the menu's snapshot, and imports only account.js (the menu,
  src/ui/OnlinePanel.jsx, loads it on its own); passive-pvp.js holds the game side (the damage gates, the name tags,
  what my state sends) and plugs the game in here (bindPassive).

  Raid hook (39.3): passiveRaid("start") when a raid you're in starts (passive goes off at once, and can't come back
  on), passiveRaid("end") when it ends (5 more minutes before it can). The server has the same hook
  (worker/passive.js Passive.raid) and holds the real lock.
*/
import { account, onAccount, sessionToken } from "./account.js";

export const PASSIVE_CFG = { cooldownMs: 2 * 60000, raidMs: 5 * 60000, timeoutMs: 8000 };
// on: the server's last word; waitUntil / raidUntil: wall-clock ms when switching (on) is allowed again
export const passive = { on: false, waitUntil: 0, raid: false, raidUntil: 0, busy: false, note: "", loaded: false };

const env = { fetch: (...a) => globalThis.fetch(...a), now: () => Date.now() };
// the game side (passive-pvp.js bindPassive): is a minigame running for me, the on-screen note
const game = { busy: () => false, flash: null };
export function bindPassive(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) game[k] = o[k]; }
export function configurePassive(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }
const subs = new Set();
export function onPassive(fn) { subs.add(fn); return () => subs.delete(fn); }
function changed() { const s = passiveUi(); for (const f of subs) { try { f(s); } catch { /* the listener's own problem */ } } }

const signed = () => account.state === "signed";
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

// ---- the state the gates read (passive-pvp.js)
export const passiveOn = () => signed() && passive.on;                 // switched on (jobs refused)
export const passiveEff = () => passiveOn() && !game.busy();           // and in free roam: no PvP either way

// ---- switching
// why a switch can't happen now (the same rules the server keeps), or null
export function passiveWhy(on) {
  if (!signed()) return "Sign in to use passive mode.";
  if (passive.busy) return "One moment…";
  if (!!on === passive.on) return null;
  const t = env.now();
  if (passive.waitUntil > t) return `You can switch passive mode again in ${mmss(passive.waitUntil - t)}.`;
  if (on && passive.raid) return "Not during a raid.";
  if (on && passive.raidUntil > t) return `Not within 5 minutes of a raid (${mmss(passive.raidUntil - t)} left).`;
  return null;
}
async function post(body) {
  let timer;
  try {
    const res = await Promise.race([
      env.fetch("/api/passive", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), PASSIVE_CFG.timeoutMs); }),
    ]);
    const j = await res.json();
    return j && typeof j === "object" ? j : { ok: false, offline: true };
  } catch { return { ok: false, offline: true }; } finally { clearTimeout(timer); }
}
// the server's answer (ok or not, it carries the state)
function adopt(r) {
  if (!r || typeof r.on !== "boolean") return false;
  const t = env.now(), ms = (v) => (Number.isFinite(v) && v > 0 ? Math.min(v, 3600e3) : 0);
  passive.on = r.on; passive.raid = !!r.raid; passive.loaded = true;
  passive.waitUntil = t + ms(r.wait); passive.raidUntil = t + ms(r.raidWait);
  return true;
}
export async function refreshPassive() {
  const token = sessionToken();
  if (!signed() || !token) { resetPassive(); return { ok: false, skipped: true }; }
  const r = await post({ token });
  if (signed()) adopt(r);
  changed();
  return r;
}
export async function setPassive(on) {
  on = !!on;
  const why = passiveWhy(on);
  if (why) { passive.note = why; changed(); return { ok: false, error: why, client: true }; }
  if (on === passive.on) return { ok: true, again: true, on };
  passive.busy = true; passive.note = ""; changed();
  let r;
  try { r = await post({ token: sessionToken(), on }); } finally { passive.busy = false; }
  if (!signed()) { resetPassive(); return { ok: false, skipped: true }; }
  adopt(r);
  if (r && r.ok) {
    passive.note = "";
    try { if (game.flash) game.flash(on ? "PASSIVE MODE ON · NO PVP, NO JOBS" : "PASSIVE MODE OFF", on ? "#9fd8ff" : "#ffd34d", 2); } catch { /* HUD not up */ }
  } else passive.note = (r && r.error) || "Couldn't reach the server. Try again.";
  changed();
  return r;
}
export function togglePassive() { return setPassive(!passive.on); }
export function resetPassive() {
  Object.assign(passive, { on: false, waitUntil: 0, raid: false, raidUntil: 0, busy: false, note: "", loaded: false });
  changed();
}
// 39.3's hook (see the top): the server holds the real lock; this keeps the game and the menu in step at once
export function passiveRaid(phase) {
  if (phase === "start") { passive.raid = true; passive.on = false; passive.raidUntil = env.now() + PASSIVE_CFG.raidMs; }
  else if (phase === "end") { passive.raid = false; passive.raidUntil = env.now() + PASSIVE_CFG.raidMs; }
  changed();
}

// what the menu shows
export function passiveUi() {
  const t = env.now();
  return { signed: signed(), on: passive.on, active: passiveEff(), busy: passive.busy, note: passive.note, loaded: passive.loaded,
    wait: Math.max(0, Math.ceil((passive.waitUntil - t) / 1000)), raid: passive.raid,
    raidWait: Math.max(0, Math.ceil((passive.raidUntil - t) / 1000)), why: passiveWhy(!passive.on) };
}

// signing in reads the server's state; signing out forgets it
onAccount((a) => { if (a.state === "signed") refreshPassive(); else if (passive.loaded || passive.on) resetPassive(); });
