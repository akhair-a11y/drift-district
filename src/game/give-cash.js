/*
  Online plan 33.5 (PLAN.md "Money"): the game side of losses, giving cash and cash bags. Signed-in players only;
  guests see and send nothing here (their local wallet works as before). Every number is the server's
  (worker/losses.js through src/game/economy.js): this file only says what happened and shows the answer.

  Death and arrest: 14-law-loop.js wasted() / busted() call cashFate(kind). In free roam (not in a minigame, a race or
  a test drive) the server takes 10% of Cash on a death (min $100, max $10,000) or 20% on an arrest (min $500, max
  $25,000), Bank untouched, once per event. A death right after another player hit you (2 s) names them as the killer:
  half the loss drops as a cash bag where you fell.
  Cash bags: the dropper's game shows the bag and tells everyone in the session ({ k: "cash", t: "bag" } direct
  messages, 23-online.js directMsg -> cashMsg). Walk or drive over it (signed in) and the server pays the first one
  to ask; their game tells the others it's gone. A bag lasts 5 minutes (then it's gone, money and all).
  Giving cash: on foot within 4 m of a friend on foot, a line shows "H — GIVE CASH TO <NAME>"; H opens a small panel
  ($100 / $500 / $1,000 / $5,000 / $10,000 or any whole amount, Enter gives, Esc closes). The server checks the
  $10,000 a day cap, that they're signed in and that it isn't you; the friend's game hears { k: "cash", t: "gift" }
  and re-reads its balance (it never trusts a number from another player).
  Cheats: updateCash() calls economy.js syncCheats() every frame (it only talks to the server when iamgod changes).
*/
import * as THREE from "three";
import { net, scene, online } from "./00-scene.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { flash, overlayT } from "./14-law-loop.js";
import { race } from "./26-race-core.js";
import { netDirect } from "./23-online.js";
import { remapEv } from "./32-maps.js";
import { actBusy } from "./activity.js";
import { ui } from "./ctx.js";
import { set_unlockQuiet } from "./18-combat-core.js";
import { gunLink, gunMsg } from "./weapon-drop.js";   // 36.4: death drops friends can pick up ride this message kind
import { cheatsOn, econ, giveCash, pickBag, prizeId, refreshEcon, reportLoss, serverMoney, syncCheats } from "./economy.js";

export const CASH = { giveRange: 4, keepRange: 6, killerSec: 2, bagLifeMs: 5 * 60000, pickFoot: 2.2, pickCar: 3.6, maxBags: 24,
  amounts: [100, 500, 1000, 5000, 10000], key: "KeyH" };
const BAG_ID = /^[0-9a-f]{12}$/;
const dollars = (n) => "$" + Math.round(n).toLocaleString("en-US");
const nowMs = () => Date.now();

// free roam: no minigame, race or race test drive running for me
export const freeRoam = () => !actBusy() && (!race || race.phase === "left") && !(session.mode === "drive" && car && car.racing);
const me = () => (session.mode === "drive" && car ? car.pos : player.pos);

/* ---------------- death and arrest ---------------- */
// the player who hit me in the last 2 seconds (23-online.js stamps from.hitMeT on every hit from a player)
export function recentKiller() {
  if (!online()) return null;
  const t = performance.now() / 1000 - CASH.killerSec;
  let best = null;
  for (const p of net.peers.values()) if ((p.hitMeT || -1e9) > t && (!best || p.hitMeT > best.hitMeT)) best = p;
  return best ? best.name : null;
}
export const fates = [];   // the last few losses reported (the checks read it): { kind, killer, at, r }
// 36.4 arms: what the weapon rules took on this event (death-weapons.js weaponFate), sent with the same report
export function cashFate(kind, arms) {
  if (!serverMoney() || !freeRoam()) return null;
  const killer = kind === "death" ? recentKiller() : null;
  const p = me(), spot = { x: p.x, y: p.y, z: p.z };
  const entry = { kind, killer, at: spot, r: null };
  fates.push(entry); if (fates.length > 8) fates.shift();
  return reportLoss(kind, killer, prizeId(kind), arms).then((r) => {
    entry.r = r;
    if (r && r.ok && r.bag && BAG_ID.test(r.bag.id)) {
      addBag(r.bag.id, spot.x, spot.y, spot.z, true);
      tellAll({ k: "cash", c: "bag", id: r.bag.id, x: spot.x, y: spot.y, z: spot.z });
    }
    return r;
  });
}

/* ---------------- cash bags ---------------- */
export const bags = new Map();   // id -> { id, x, y, z, made, mesh, asking, refused, retryAt }
let bagGeo = null, bagMat = null, tieMat = null;
function bagMesh() {
  if (!bagGeo) {
    bagGeo = new THREE.SphereGeometry(0.26, 12, 9);
    bagMat = new THREE.MeshStandardMaterial({ color: 0x3f8f45, emissive: 0x123d18, roughness: 0.8 });
    tieMat = new THREE.MeshStandardMaterial({ color: 0xd8c27a, roughness: 0.6 });
  }
  const g = new THREE.Group();
  const sack = new THREE.Mesh(bagGeo, bagMat); sack.scale.set(1, 0.85, 1); sack.position.y = 0.24;
  const neck = new THREE.Mesh(bagGeo, tieMat); neck.scale.set(0.32, 0.22, 0.32); neck.position.y = 0.47;
  g.add(sack, neck);
  return g;
}
function addBag(id, x, y, z, mine) {
  if (bags.has(id) || bags.size >= CASH.maxBags) return null;
  const b = { id, x, y, z, made: nowMs(), mine: !!mine, mesh: null, asking: false, refused: false, retryAt: 0 };
  try { b.mesh = bagMesh(); b.mesh.position.set(x, y, z); if (scene) scene.add(b.mesh); } catch (e) { b.mesh = null; }
  bags.set(id, b);
  return b;
}
function dropBagLocal(id) {
  const b = bags.get(id);
  if (!b) return;
  if (b.mesh && scene) scene.remove(b.mesh);
  bags.delete(id);
}
gunLink.send = (to, o) => netDirect(to, { k: "cash", c: "gun", ...o });   // 36.4 (weapon-drop.js doesn't import 23-online.js)
function tellAll(o) { if (online()) for (const p of net.peers.values()) netDirect(p.id, o); }
function tryPick(b) {
  b.asking = true;
  return pickBag(b.id).then((r) => {
    b.asking = false;
    if (r && r.ok) { dropBagLocal(b.id); tellAll({ k: "cash", c: "gone", id: b.id }); }
    else if (r && r.gone) dropBagLocal(b.id);
    else if (r && r.cheats) { if (!b.refused) flash("CHEATS ON · NO EARNINGS", "#ffd38a", 2.2); b.refused = true; }
    else b.retryAt = nowMs() + 3000;
    return r;
  });
}

/* ---------------- messages from other players (23-online.js directMsg) ---------------- */
const finite = (n) => Number.isFinite(n) && Math.abs(n) <= 20000;
// (36.4 fix: what kind of cash message it is goes in c, not t: netDirect sends { t: "d", to, ...o }, so a t of our own
// replaced the "d" and the room server dropped it. m.t still works for a message handed in directly.)
export function cashMsg(m, from) {
  if (!from || !m || typeof m !== "object") return;
  const t = m.c || m.t;
  if (t === "gun") { gunMsg(m, from); return; }   // 36.4: a friend asking for (or handing over) a gun dropped on death
  if (t === "bag") {
    if (serverMoney() && typeof m.id === "string" && BAG_ID.test(m.id) && finite(m.x) && finite(m.y) && finite(m.z)) addBag(m.id, m.x, m.y, m.z, false);
  } else if (t === "gone") {
    if (typeof m.id === "string") dropBagLocal(m.id);
  } else if (t === "gift") {
    if (!serverMoney()) return;
    const before = econ.cash, who = String(from.name || "A friend").toUpperCase().slice(0, 16);
    refreshEcon().then(() => {
      const got = econ.cash - before;
      flash(got > 0 ? `${who} GAVE YOU ${dollars(got)}` : `${who} SENT YOU CASH`, "#9fe870", 2.6);
    });
  }
}

/* ---------------- giving cash face to face ---------------- */
// the friend you could give to now: signed in yourself, in free roam, both on foot and within 4 m
const standing = (p) => !!(p && p.st && p.name && p.rig && p.rig.g && p.rig.g.visible);
const reachOf = (p) => (Math.abs((p.y || 0) - player.pos.y) < 2 ? Math.hypot(p.x - player.pos.x, p.z - player.pos.z) : Infinity);
const canGive = () => online() && serverMoney() && freeRoam() && overlayT <= 0 && session.mode === "foot";
export function giveTarget(range = CASH.giveRange) {
  if (!canGive()) return null;
  let best = null, bd = range;
  for (const p of net.peers.values()) {
    if (!standing(p)) continue;
    const d = reachOf(p);
    if (d <= bd) { best = p; bd = d; }
  }
  return best;
}
export const give = { open: false, peer: null, busy: false, last: null, el: null, hint: null, status: null, input: null };
const doc = () => (typeof document !== "undefined" && document && typeof document.createElement === "function" ? document : null);
function el(tag, css, text) {
  const d = doc().createElement(tag);
  if (css) d.style.cssText = css;
  if (text) d.textContent = text;
  return d;
}
function buildUI() {
  if (give.el || !doc() || !document.body) return;
  give.hint = el("div", "position:fixed;left:50%;bottom:24%;transform:translateX(-50%);padding:4px 10px;border-radius:8px;background:rgba(8,16,22,.62);color:#9fe870;font:600 13px system-ui,sans-serif;letter-spacing:.06em;pointer-events:none;opacity:0;transition:opacity .2s;z-index:40");
  const p = el("div", "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);min-width:280px;padding:16px;border-radius:12px;background:rgba(10,18,26,.94);border:1px solid rgba(159,232,112,.45);color:#e8f4ff;font:600 14px system-ui,sans-serif;display:none;z-index:60");
  const title = el("div", "margin-bottom:10px;letter-spacing:.06em;color:#9fe870");
  const row = el("div", "display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px");
  for (const a of CASH.amounts) {
    const b = el("button", "flex:1 0 auto;padding:6px 8px;border-radius:7px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:inherit;font:inherit;cursor:pointer", dollars(a));
    b.onclick = () => sendGive(a);
    row.appendChild(b);
  }
  const line = el("div", "display:flex;gap:6px");
  const input = el("input", "flex:1;min-width:0;padding:6px 8px;border-radius:7px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:inherit;font:inherit");
  input.type = "number"; input.min = "1"; input.max = String(CASH.amounts[CASH.amounts.length - 1]); input.step = "1"; input.placeholder = "Amount";
  const go = el("button", "padding:6px 12px;border-radius:7px;border:0;background:#9fe870;color:#0b1a10;font:inherit;cursor:pointer", "Give");
  go.onclick = () => sendGive(Math.floor(Number(input.value)));
  const no = el("button", "padding:6px 12px;border-radius:7px;border:1px solid rgba(255,255,255,.25);background:transparent;color:inherit;font:inherit;cursor:pointer", "Cancel");
  no.onclick = () => closeGive();
  line.append(input, go, no);
  const status = el("div", "margin-top:8px;min-height:18px;font-size:12px;color:#c9d6e2", "");
  p.append(title, row, line, status);
  document.body.appendChild(give.hint);
  document.body.appendChild(p);
  give.el = p; give.title = title; give.status = status; give.input = input;
}
export function openGive(peer) {
  if (!peer || give.open) return false;
  give.open = true; give.peer = peer; give.busy = false;
  buildUI();
  if (give.el) {
    give.title.textContent = "GIVE CASH TO " + String(peer.name).toUpperCase();
    give.status.textContent = `You carry ${dollars(econ.cash)}. Up to ${dollars(CASH.amounts[CASH.amounts.length - 1])} a day.`;
    give.input.value = "";
    give.el.style.display = "block";
  }
  try { ui.gameApi && ui.gameApi.current && ui.gameApi.current.releaseInputs(); } catch (e) { /* not ready */ }
  // free the mouse for the panel without opening the pause menu (33-input-handlers.js onLockChange)
  try { if (doc() && document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); } } catch (e) { /* no lock */ }
  return true;
}
export function closeGive() {
  give.open = false; give.peer = null; give.busy = false;
  if (give.el) give.el.style.display = "none";
}
// give this many dollars to the friend in the panel; resolves the server's answer
export async function sendGive(amount) {
  const peer = give.peer;
  if (!give.open || !peer || give.busy) return { ok: false, skipped: "closed" };
  if (!Number.isSafeInteger(amount) || amount <= 0) { if (give.status) give.status.textContent = "Enter a whole dollar amount."; return { ok: false, skipped: "bad" }; }
  give.busy = true;
  if (give.status) give.status.textContent = "Giving…";
  const r = await giveCash(peer.name, amount);
  give.busy = false;
  give.last = r;
  if (r && r.ok) {
    if (r.gave > 0) { netDirect(peer.id, { k: "cash", c: "gift" }); flash(`GAVE ${dollars(r.gave)} TO ${String(r.to || peer.name).toUpperCase()}`, "#9fe870", 2.4); }
    closeGive();
  } else if (give.status) give.status.textContent = (r && r.error) || "That didn't go through.";
  return r;
}
// the H key (the horn key, only on foot near a friend; O is the job board) (and Enter / Esc while the panel is open); true when it was ours
export function cashKey(code) {
  if (give.open) {
    if (code === "Escape") { closeGive(); return true; }
    if (code === "Enter" || code === "NumpadEnter") { sendGive(Math.floor(Number(give.input ? give.input.value : 0))); return true; }
    return true;   // the panel has the keyboard: the game doesn't drive or shoot under it
  }
  if (code !== CASH.key) return false;
  if (ui.menuCtl && ui.menuCtl.current && ui.menuCtl.current.isOpen) return false;
  const p = giveTarget();
  return p ? openGive(p) : false;
}
function onKey(ev) {
  if (ev.repeat && !give.open) return;
  const typing = ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA");
  if (typing && !give.open) return;
  const e = give.open ? ev : remapEv(ev);
  if (!e) return;
  if (give.open && typing && e.code !== "Escape" && e.code !== "Enter" && e.code !== "NumpadEnter") { ev.stopPropagation(); return; }   // digits into the box
  if (cashKey(e.code)) { ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); if (!typing || e.code !== "Backspace") ev.preventDefault(); }
}

/* ---------------- every frame (14-law-loop.js updateLaw) ---------------- */
let wasCheats = false, keyOn = false;
export function initCash() {
  for (const id of [...bags.keys()]) dropBagLocal(id);
  closeGive();
  try { buildUI(); } catch (e) { /* no page (a test) */ }
  if (!keyOn && typeof window !== "undefined" && window.addEventListener) { window.addEventListener("keydown", onKey, true); keyOn = true; }
}
export function updateCash(dt) {
  syncCheats();
  const c = serverMoney() && cheatsOn();
  if (c && !wasCheats) flash("CHEATS ON · NO EARNINGS", "#ffd38a", 2.4);
  wasCheats = c;
  // bags: age out, pick up the one under you
  const t = nowMs();
  if (bags.size) {
    const p = me(), reach = session.mode === "drive" ? CASH.pickCar : CASH.pickFoot;
    const can = serverMoney() && freeRoam() && overlayT <= 0;
    for (const b of [...bags.values()]) {
      if (t - b.made > CASH.bagLifeMs) { dropBagLocal(b.id); continue; }
      if (b.mesh) { b.mesh.rotation.y += dt * 1.6; b.mesh.position.y = b.y + 0.05 + Math.sin(t / 300) * 0.04; }
      if (can && !b.asking && !b.refused && t >= b.retryAt && Math.hypot(b.x - p.x, b.z - p.z) < reach && Math.abs(b.y - p.y) < 2.5) tryPick(b);
    }
  }
  // the give prompt; the panel closes when the friend walks off or the moment passes
  const tg = give.open ? null : giveTarget();
  if (give.open && (!give.peer || net.peers.get(give.peer.id) !== give.peer || !canGive() || !standing(give.peer) || reachOf(give.peer) > CASH.keepRange)) closeGive();
  if (give.hint) {
    give.hint.style.opacity = tg ? "1" : "0";
    if (tg) give.hint.textContent = "H — GIVE CASH TO " + String(tg.name).toUpperCase();
  }
  give.near = tg;
}
