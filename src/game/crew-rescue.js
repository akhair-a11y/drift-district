// A casualty owns their clock. Friends can signal a held key, never award health.
// Rescue signals ride on private crew health messages, separate from public poses.
import { net } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { player, session } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { bigText, flash, overlayT, set_overlayT, wasted } from "./14-law-loop.js";
import { curW, godOn, maxHP, pl, rayBox } from "./18-combat-core.js";
import { DIRECT_HANDLERS, crew, netDirect } from "./23-online.js";
import { riding } from "./25-passengers.js";
import { race } from "./26-race-core.js";
import { mapOpen } from "./32-maps.js";
import { hold, match } from "./38-wrestling.js";
import { actCur, setDownedCheck } from "./activity.js";
import { ui } from "./ctx.js";
import { GETUP } from "./falls.js";
import { dropHeld, pickingUp } from "./weapon-drop.js";
import { missionByMinigame } from "./missions/catalogue.js";

const FREE_WINDOW = 20, HOLD = 2.5, REACH = 2.6;
let WINDOW = FREE_WINDOW;
let down = null, helping = null, serial = 0, nextHint = 0;
// 37.8 (src/game/mission-invites.js, each frame): on a crew job the revive window is CREW_MISSION_RULES.reviveWindowMs
// (30 s), and a crew job's own run (its minigame) lets a teammate revive you instead of putting you out at once
let inJobRun = false;
export function setRescueRules({ windowSec = FREE_WINDOW, jobRun = false } = {}) {
  WINDOW = Number.isFinite(windowSec) && windowSec > 0 ? windowSec : FREE_WINDOW;
  inJobRun = !!jobRun;
}
export const rescueWindow = () => WINDOW;
const eligible = () => session.mode === "foot" && (!actCur() || inJobRun) && !race && !match && !hold &&
  !riding && !player.swim && !player.air && !player.tumble && !player.climb && !player.attached;
// crew-mg: the players in my crew job's run who aren't in my crew (picked from nearby on the crew picker) revive and are
// revived like crew: their health and rescue signals ride on "jobHp" direct messages (this file's own, below)
let mates = new Set();
export function jobMates() {
  const c = actCur();
  if (!c || !c.ctx || !(c.phase === "count" || c.phase === "run") || !missionByMinigame(c.def.id)) return [];
  return c.members.filter((id) => id !== net.id && !crew.includes(id) && net.peers.has(id));
}
const refreshMates = () => { mates = new Set(jobMates()); return mates; };
const team = () => crew.active() || mates.size > 0;
const fresh = (p, now) => (crew.includes(p.id) || mates.has(p.id)) && p.st && now - p.rt * 1000 < 1200;
function canReach(p) {
  if (!(distance(p) <= REACH)) return false;
  const b = player.pos, a = p.st.p;
  const start = { x: b.x, y: b.y + 0.7, z: b.z };
  const delta = { x: a[0] - b.x, y: a[1] - b.y, z: a[2] - b.z };
  for (const c of nearColliders(b.x, b.z, REACH)) {
    if (rayBox(start, delta, (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, 0,
        (c.x1 - c.x0) / 2, c.y0 || 0, c.h, (c.z1 - c.z0) / 2) <= 1) return false;
  }
  return true;
}
function distance(p) {
  const a = p.st.p, b = player.pos;
  return a && Math.abs(a[1] - b.y) < 1.65 ? Math.hypot(a[0] - b.x, a[2] - b.z) : Infinity;
}

export const isDowned = () => !!down;
let hooked = false;   // (registered on the first frame: activity.js and this file import each other's modules)

export function rescueSignal(id) {
  if (down) return { down: down.id, left: Math.ceil(down.left), progress: Math.floor(down.progress * 100 / HOLD) };
  if (helping?.target === id) return { aid: helping.id };
  return null;
}

export function tryRescue() {
  refreshMates();
  if (!team() || !eligible() || player.down > 0 || pickingUp()) return false;
  const now = performance.now();
  if (![...net.peers.values()].some(p => fresh(p, now) && p.canRescue && p.crewHp > 0 &&
      !p.st.rc && (!p.st.ac || inMyRun(p)) && distance(p) < 100)) return false;
  // Use the regular street item so ammo stays with the gun and only one copy exists.
  player.vel?.set(0, 0, 0);
  const dropped = !godOn() && curW().id !== "fists" && dropHeld();
  down = { id: ++serial, left: WINDOW, win: WINDOW, progress: 0, medic: null, dropped, skip: 0 };
  helping = null;
  player.dvel.set(0, 0, 0);
  player.down = 2;
  player.downDur = 0;
  pl.atk = null; pl.block = false; pl.kbx = pl.kbz = 0;
  set_overlayT(2);
  bigText("DOWNED", "#ffd34d");
  return true;
}

function finish(saved) {
  const dropped = down.dropped;
  down = null;
  if (overlayT <= 0) return; // manual respawn already cleared the overlay
  set_overlayT(0);
  if (!saved) { wasted(); return; }
  player.down = GETUP;
  pl.hp = maxHP() * 0.4;
  pl.hurtT = 0; pl.flash = 0;
  if (ui.bigRef.current) ui.bigRef.current.style.opacity = "0";
  if (ui.mountRef.current) ui.mountRef.current.style.filter = "none";
  flash(dropped ? "REVIVED · E TO RECOVER YOUR WEAPON" : "REVIVED", "#9fe870", 3);
}

export function stepRescue(dt) {
  if (!hooked) { hooked = true; setDownedCheck(() => !!down); DIRECT_HANDLERS.set("jobHp", jobHpMsg); }
  refreshMates();
  stepInner(dt);
  if (mates.size) sendMates();   // (after this frame's help: the signal says who I'm reviving now)
}
// crew-mg: a helper or casualty in the same crew job's run counts (their game is in my run: its "ac" is my run's)
const inMyRun = (p) => { const c = actCur(), ac = p && p.st && p.st.ac; return !!(c && ac && ac[0] === c.sid); };
function stepInner(dt) {
  helping = null;
  if (!down && !team()) return;
  const now = performance.now();
  const held = keys.rescue && !mapOpen && !ui.menuOpenRef.current;
  if (down) {
    down.left -= dt;
    down.skip = held ? down.skip + dt : 0;
    if (overlayT <= 0 || !eligible() || !team() || down.left <= 0 || down.skip >= 1.5) {
      finish(false); return;
    }
    player.down = 2;
    set_overlayT(2);
    pl.hp = 0;
    let medic = null, alive = false;
    for (const p of net.peers.values()) {
      if (!fresh(p, now) || !p.canRescue || !(p.crewHp > 0)) continue;
      alive = true;
      if (p.st.m !== "f" || p.st.rc || (p.st.ac && !inMyRun(p)) || p.st.ai || p.st.rd || p.rescue?.aid !== down.id ||
          now - p.rescueAt > 750 || !canReach(p)) continue;
      medic = p;
      if (p.id === down.medic) break;
    }
    if (!alive && down.left < down.win - 1.5) { finish(false); return; }
    if (!medic || medic.id !== down.medic) down.progress = 0;
    down.medic = medic?.id;
    if (medic) down.progress += Math.min(dt, 0.1);
    if (down.progress >= HOLD) { finish(true); return; }
    const label = medic ? "REVIVING " + Math.floor(100 * down.progress / HOLD) + "%" : "DOWNED " + Math.ceil(down.left) + "s";
    if (label !== down.label) {
      down.label = label;
      bigText(label, "#ffd34d");
      flash(medic ? medic.name + " IS HELPING" : "HOLD J TO GIVE UP", "#ffffff", 1.5);
    }
    return;
  }
  if (overlayT > 0 || pl.hp <= 0 || !eligible() || player.down > 0) return;
  let target = null, nearest = Infinity;
  for (const p of net.peers.values()) {
    if (!fresh(p, now) || !p.rescue?.down || now - p.rescueAt > 1200 || p.crewHp !== 0) continue;
    const d = distance(p);
    if (d < nearest) { nearest = d; target = p; }
  }
  if (!target) return;
  const close = canReach(target);
  if (close && held) helping = { target: target.id, id: target.rescue.down };
  if (now < nextHint) return;
  nextHint = now + 200;
  const pos = target.st.p;
  const angle = Math.atan2(pos[0] - player.pos.x, player.pos.z - pos[2]);
  const bearing = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][(Math.round(angle * 4 / Math.PI) + 8) % 8];
  const hint = close ? (helping ? "REVIVING " + target.rescue.progress + "%" : "HOLD J TO REVIVE") :
    "DOWN · " + bearing + " " + Math.ceil(nearest) + " m";
  flash(target.name + " · " + hint + " · " + target.rescue.left + "s", "#ffd34d", 0.35);
}

// crew-mg: my health and rescue signal to the job mates who aren't in my crew (the crew gets them from 23-online.js),
// at the same pace: 150 ms while a rescue is on, 250 ms after a change, every 5 s otherwise
function sendMates() {
  const hp = Math.max(0, Math.round(pl.hp)), now = performance.now();
  for (const id of mates) {
    const p = net.peers.get(id);
    if (!p) continue;
    const rescue = rescueSignal(id);
    const interval = rescue ? 150 : hp === p.jobSentHp ? 5000 : 250;
    if (p.jobSentHp !== undefined && !!rescue === p.jobSentRescue && now - p.jobSentAt < interval) continue;
    netDirect(id, { k: "jobHp", hp, rescueVersion: 1, rescue });
    p.jobSentRescue = !!rescue; p.jobSentHp = hp; p.jobSentAt = now;
  }
}
// a job mate's health and rescue signal (only from a player in my crew job's run who isn't in my crew)
export function jobHpMsg(m, from) {
  if (!from || !m || crew.includes(m.f) || !jobMates().includes(m.f) || !Number.isFinite(m.hp)) return;
  from.canRescue = m.rescueVersion === 1;
  from.rescueAt = performance.now();
  const r = m.rescue;
  from.rescue = !from.canRescue ? null :
    Number.isSafeInteger(r?.aid) && r.aid > 0 ? { aid: r.aid } :
    Number.isSafeInteger(r?.down) && r.down > 0 && Number.isInteger(r.left) && r.left >= 0 && r.left <= 60 &&
    Number.isInteger(r.progress) && r.progress >= 0 && r.progress <= 100 ? { down: r.down, left: r.left, progress: r.progress } : null;
  from.crewHp = Math.max(0, Math.min(1000, Math.round(m.hp)));
}
// (registered on the first frame, with the downed check: 23-online.js and this file import each other)
