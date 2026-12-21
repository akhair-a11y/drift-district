/*
  Online plan 36.3 (A-locker): a weapon locker in each home you own (docs/online/stage-36.md, PLAN.md "Weapons and the
  locker"). The server (worker/lockers.js, routes /api/lockers and /api/locker/* in worker/world.js) decides which homes
  you have, the slots, whether a gun is yours and how many rounds go in; this file shows it and asks.

  - Signed-in players only. A guest sees nothing new and makes no call.
  - Where: the home interiors (34.2 / 34.5 vault room) aren't in the live game yet, so the locker stands beside the door
    of each home you own (property-data.js doorOf; the motel room is everyone's), LOCKER.side metres along the front,
    clear of the garage door's E (owned-cars.js). A tan ring marks it. Apartments that share a building door share one
    spot: the panel has a tab per home. When the interiors go live, `spotsFor` moves next to the vault room's lockers.
  - E opens a small panel: the locker's slots (Take, or Swap when the carry limit (36.2) has that slot filled by a gun
    of yours: yours goes into the same locker slot), the guns on you (Store), and guns of yours put away at the gun
    shop (Store). A gun that isn't yours on the server (a pickup, a police drop, a minigame loaner, the iamgod loadout)
    can't be stored; neither can a gun while iamgod is on. Lockers of homes you sold still list their guns (Take).
  - A gun in a locker stays there across sign-out and sign-in: the server leaves it out of your load and the gun shop
    says IN YOUR LOCKER (guns-owned.js inLocker).
  Hooks: stepLocker (20-weapons.js updateCombat), lockerHint (35b-step-people.js, the on-foot prompt), E through its
  own key listener (capture phase, like give-cash.js). Gate: check:locker.
*/
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { player, session } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { flash, overlayT } from "./14-law-loop.js";
import { WEAPONS, WI, godOn, pl, set_unlockQuiet } from "./18-combat-core.js";
import { remapEv } from "./32-maps.js";
import { account, onAccount, sessionToken } from "./account.js";
import { actCur } from "./activity.js";
import { carryBlocker, carryOffer, carrySlot, leaveHand, stash, takeStash } from "./carry-limit.js";
import { RES } from "./dense-residential.js";
import { groundDecal } from "./ground-order.js";
import { inLocker, ownedFree, ownsGun, setStoredGuns } from "./guns-owned.js";
import { GUNS } from "./shop-buy.js";
import { ammoCap, boxOf } from "./gunshop.js";
import { NEWMAP } from "./map-mode.js";
import { own } from "./owned-cars.js";
import { PROPERTY, doorOf, plotsFrom, resolveDoors } from "./property-data.js";
import { wetStep } from "./road-surface.js";

// side: how far along the front from the door (the garage's E reaches 3.5 m from the door: owned-cars.js OWNED.doorR)
// tries: [along the front, out from the front] in metres, first dry and clear one wins (a step out keeps it off the
// fence line that some plots have at their front)
export const LOCKER = { side: 5.6, tries: [[5.6, 1.2], [-5.6, 1.2], [5.6, 0], [-5.6, 0], [7, 1.2], [-7, 1.2], [8.5, 1.2], [-8.5, 1.2], [12, 0.6], [-12, 0.6]], r: 1.6, keepR: 5, ringSeen: 60 };

// the outside world, swappable for the headless check
const env = { fetch: (...a) => globalThis.fetch(...a), base: "" };
export function configureLocker(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

// homes: the server's list ({ id, name, kind, slots, sold?, items: [{ slot, weapon, ammo }] }); open: { key, at } while
// the panel is open (at = the home whose locker the panel shows)
export const lk = { homes: [], loaded: false, busy: false, open: null, calls: 0, last: null, user: null };

const signed = () => account.state === "signed" && !account.guest;
const W = (id) => WEAPONS && WEAPONS[WI[id]];
const nameOf = (id) => (W(id) ? W(id).name : String(id).toUpperCase());
const isGun = (id) => !!GUNS && Object.prototype.hasOwnProperty.call(GUNS, id) && GUNS[id] > 0;

async function post(path, body) {
  lk.calls++;
  try {
    const res = await env.fetch(env.base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    const j = JSON.parse(await res.text());
    return j && typeof j.ok === "boolean" ? j : { ok: false, error: "Your locker can't be reached right now." };
  } catch (e) { return { ok: false, error: "Your locker can't be reached right now." }; }
}
function call(path, body = {}) {
  const token = sessionToken();
  if (!signed() || !token) return Promise.resolve({ ok: false, skipped: true });
  return post(path, { token, ...body }).then((r) => { lk.last = r; return r; });
}
function take(r) {
  if (r && Array.isArray(r.homes)) { lk.homes = r.homes; lk.loaded = true; markers(); }
  if (r && Array.isArray(r.stored)) setStoredGuns(r.stored);
}

/* ---------------- the server's list ---------------- */
export async function refreshLockers() {
  const r = await call("/api/lockers");
  if (r.ok) take(r);
  render();
  return r;
}
export const homeOf = (id) => lk.homes.find((h) => h.id === id) || null;

/* ---------------- where the lockers stand ---------------- */
// beside the door of each home you own (sold homes have no spot); homes sharing a door share a spot
export function spotsFor(homes = lk.homes) {
  if (!NEWMAP) return [];
  if (!doorOf("motel") && RES && (RES.lots || []).length) resolveDoors(plotsFrom(RES));
  const out = new Map();
  for (const h of homes) {
    if (h.sold) continue;
    const d = doorOf(h.id);
    if (!d) continue;
    const { x, z } = spotBy(d);
    const key = x.toFixed(1) + "," + z.toFixed(1);
    if (!out.has(key)) out.set(key, { key, x, z, homes: [] });
    out.get(key).homes.push(h.id);
  }
  return [...out.values()];
}
// along the house front from the door, on the first side that is dry and clear of walls, fences and hedges
const clearAt = (x, z, r) => !nearColliders(x, z, r + 0.5).some((c) => !c.off && (c.y0 || 0) < 2.2 && Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < r);
const spotCache = new Map();
export function spotBy(d) {
  const k = d.x.toFixed(2) + "," + d.z.toFixed(2);
  if (spotCache.has(k)) return spotCache.get(k);
  const at = ([o, f]) => ({ x: d.x + Math.cos(d.h) * o + Math.sin(d.h) * f, z: d.z - Math.sin(d.h) * o + Math.cos(d.h) * f });
  let s = null;
  try { s = LOCKER.tries.map(at).find((p) => clearAt(p.x, p.z, 0.7) && !wetStep(p.x, p.z)) || null; } catch (e) { s = null; }
  s ||= at(LOCKER.tries[0]);
  spotCache.set(k, s);
  return s;
}
// the locker spot you're standing at (on foot, free roam), or null
export function nearLocker() {
  if (!signed() || !lk.loaded || session.mode !== "foot" || (actCur && actCur())) return null;
  let best = null, bd = LOCKER.r;
  for (const s of spotsFor()) { const d = Math.hypot(player.pos.x - s.x, player.pos.z - s.z); if (d < bd) { bd = d; best = s; } }
  return best;
}
const used = (h) => (h ? h.items.length : 0);
export function lockerHint(kU) {
  if (!signed() || lk.open) return "";
  const s = nearLocker();
  if (!s) return "";
  const h = homeOf(s.homes[0]);
  return `${kU} — WEAPON LOCKER` + (s.homes.length === 1 && h ? ` (${used(h)} OF ${h.slots})` : "");
}

/* ---------------- what a gun can do here (exported for the check) ---------------- */
const carried = (id) => !!(pl && pl.inv[id] && pl.inv[id].owned);
// a gun on you or put away at the gun shop: can it go in? { ok } or { ok: false, why }
export function canStore(id) {
  if (!isGun(id)) return { ok: false, why: "MELEE STAYS WITH YOU" };
  if (godOn && godOn()) return { ok: false, why: "NOT WITH CHEATS ON" };
  if (inLocker(id)) return { ok: false, why: carried(id) ? "NOT YOURS: YOUR OWN IS IN A LOCKER" : "ALREADY IN A LOCKER" };
  if (!ownsGun(id)) return { ok: false, why: "NOT YOURS (ONLY GUNS YOU BOUGHT)" };
  return { ok: true };
}
// a gun in a locker slot: take it, swap it for the gun of yours in its carry slot, or why not
export function canTake(id) {
  if (godOn && godOn()) return { ok: false, why: "NOT WITH CHEATS ON" };
  if (carried(id)) return { ok: false, why: `YOU CARRY A ${nameOf(id)} (DROP IT FIRST)` };
  const old = carryBlocker(id);
  if (!old) return { ok: true };
  if (ownedFree(old)) return { ok: true, swap: old };
  return { ok: false, why: `YOUR ${(carrySlot(id) || "").toUpperCase()} SLOT HOLDS A ${nameOf(old)} THAT ISN'T YOURS (DROP IT FIRST)` };
}
// the rounds that go in with a gun: what it holds on you, or what it had when put away (a fresh box if nobody knows)
function roundsOf(id) {
  const w = W(id);
  if (carried(id)) return (pl.inv[id].mag | 0) + (pl.inv[id].res | 0);
  if (stash[id]) return (stash[id][0] | 0) + (stash[id][1] | 0);
  return w ? w.mag + boxOf(w)[0] : 0;
}
function offYou(id) {
  if (carried(id)) { const inv = pl.inv[id]; inv.owned = false; inv.mag = 0; inv.res = 0; leaveHand(id); }
  takeStash(id);
}
function onYou(id, ammo) {
  const w = W(id), inv = pl && pl.inv[id];
  if (!w || !inv) return;
  inv.owned = true;
  const mag = Math.min(w.mag, Math.max(0, ammo | 0));
  inv.mag = mag; inv.res = Math.min(Math.max(0, (ammo | 0) - mag), ammoCap(w));
}

/* ---------------- what the buttons do (the check calls these too) ---------------- */
export async function storeGun(home, id) {
  if (lk.busy) return { ok: false, busy: true };
  const can = canStore(id);
  if (!can.ok) { flash(can.why, "#ffd27a", 2); return { ok: false, error: can.why }; }
  lk.busy = true; render();
  const r = await call("/api/locker/store", { home, weapon: id, ammo: roundsOf(id) });
  lk.busy = false;
  if (r.ok) { offYou(id); take(r); flash(`${nameOf(id)} STORED · ${r.ammo} ROUNDS`, "#9fe870", 2); }
  else { if (Array.isArray(r.homes)) take(r); flash(String(r.error || "REFUSED").toUpperCase(), "#ffb08a", 2.4); }
  render();
  return r;
}
export async function takeGun(home, slot) {
  if (lk.busy) return { ok: false, busy: true };
  const h = homeOf(home), it = h && h.items.find((x) => x.slot === slot);
  if (!it) return { ok: false, error: "empty" };
  const can = canTake(it.weapon);
  if (!can.ok) { flash(can.why, "#ffd27a", 2.4); return { ok: false, error: can.why }; }
  lk.busy = true; render();
  const body = { home, slot };
  if (can.swap) body.put = { weapon: can.swap, ammo: roundsOf(can.swap) };
  const r = await call("/api/locker/take", body);
  lk.busy = false;
  if (r.ok) {
    if (r.put) offYou(r.put.weapon);
    onYou(r.weapon, r.ammo);
    take(r);
    flash(r.put ? `${nameOf(r.weapon)} TAKEN · ${nameOf(r.put.weapon)} STORED` : `${nameOf(r.weapon)} TAKEN · ${r.ammo} ROUNDS`, "#9fe870", 2);
  } else { if (Array.isArray(r.homes)) take(r); flash(String(r.error || "REFUSED").toUpperCase(), "#ffb08a", 2.4); }
  render();
  return r;
}

/* ---------------- the panel (plain DOM) ---------------- */
let el = null;
export function openLocker(s = nearLocker()) {
  if (!s || !signed()) return false;
  if (godOn && godOn()) { flash("TURN CHEATS OFF TO USE YOUR LOCKER", "#ffd27a", 2); return true; }
  lk.open = { key: s.key, x: s.x, z: s.z, homes: s.homes, at: s.homes[0] };
  try { if (document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); } } catch (e) { /* no pointer lock */ }
  refreshLockers();
  render();
  return true;
}
export function closeLocker() {
  lk.open = null;
  if (el) { try { el.remove ? el.remove() : el.parentNode && el.parentNode.removeChild(el); } catch (e) { /* gone */ } el = null; }
}
export function lockerShow(at) { if (lk.open && lk.open.homes.includes(at)) { lk.open.at = at; render(); } }
// the rows the panel shows (exported for the check): the locker's slots, the guns on you, guns put away at the shop
export function panelRows() {
  const o = lk.open;
  if (!o) return null;
  const h = homeOf(o.at), sold = lk.homes.filter((x) => x.sold && x.items.length);
  const slots = [];
  for (let i = 0; h && i < h.slots; i++) {
    const it = h.items.find((x) => x.slot === i);
    if (!it) { slots.push({ slot: i, empty: true }); continue; }
    const c = canTake(it.weapon);
    slots.push({ slot: i, weapon: it.weapon, ammo: it.ammo, act: c.ok ? (c.swap ? `Swap for your ${nameOf(c.swap).toLowerCase()}` : "Take") : null, why: c.ok ? "" : c.why });
  }
  const full = !h || used(h) >= h.slots;
  const guns = (WEAPONS || []).filter((w) => isGun(w.id));
  const onYouRows = guns.filter((w) => carried(w.id)).map((w) => {
    const c = canStore(w.id);
    return { weapon: w.id, ammo: roundsOf(w.id), act: c.ok && !full ? "Store" : null, why: c.ok ? (full ? "LOCKER FULL" : "") : c.why };
  });
  const atShop = guns.filter((w) => !carried(w.id) && ownedFree(w.id)).map((w) => ({ weapon: w.id, ammo: roundsOf(w.id), act: full ? null : "Store", why: full ? "LOCKER FULL" : "" }));
  const fromSold = [];
  for (const x of sold) for (const it of x.items) { const c = canTake(it.weapon); fromSold.push({ home: x.id, slot: it.slot, weapon: it.weapon, ammo: it.ammo, act: c.ok && !c.swap ? "Take" : null, why: c.ok ? (c.swap ? "MAKE ROOM IN THAT SLOT FIRST" : "") : c.why }); }
  return { home: h, slots, onYou: onYouRows, atShop, fromSold, full };
}
const hEl = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
const btn = (label, fn, off) => {
  const b = hEl("button", `margin-left:8px;padding:4px 10px;background:${off ? "#2a2f27" : "#3b4030"};color:#ece8dc;border:1px solid #c8b48a;border-radius:4px;cursor:${off ? "default" : "pointer"};font:600 12px sans-serif;opacity:${off ? 0.5 : 1}`, label);
  b.onclick = (ev) => { if (ev && ev.stopPropagation) ev.stopPropagation(); if (!off) fn(); };
  return b;
};
function render() {
  if (!lk.open || typeof document === "undefined" || !document.body) return;
  if (el) { try { el.remove(); } catch (e) { /* gone */ } el = null; }
  const R = panelRows(), at = lk.open.at, busy = lk.busy;
  el = hEl("div", "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;min-width:380px;max-width:92vw;max-height:80vh;overflow:auto;background:rgba(29,32,23,0.95);color:#ece8dc;border:1px solid #c8b48a;border-radius:8px;padding:14px 16px;font:13px sans-serif");
  el.appendChild(hEl("div", "font:700 15px sans-serif;margin-bottom:6px;letter-spacing:.5px", `WEAPON LOCKER · ${String((PROPERTY[at] || {}).name || at).toUpperCase()}`));
  if (lk.open.homes.length > 1) {
    const tabs = hEl("div", "margin-bottom:8px");
    for (const id of lk.open.homes) tabs.appendChild(btn((PROPERTY[id] || {}).name || id, () => lockerShow(id), id === at));
    el.appendChild(tabs);
  }
  if (!R.home) el.appendChild(hEl("div", "opacity:.75;margin:6px 0", lk.loaded ? "No locker here." : "Loading…"));
  else el.appendChild(hEl("div", "opacity:.75;margin-bottom:8px", `Slots used ${used(R.home)} of ${R.home.slots} · one gun with its rounds per slot`));
  const line = (label, note, act, fn) => {
    const l = hEl("div", "display:flex;align-items:center;justify-content:space-between;margin:4px 0;gap:8px");
    l.appendChild(hEl("span", "", label + (note ? " — " + note : "")));
    if (act) l.appendChild(btn(act, fn, busy));
    el.appendChild(l);
  };
  for (const s of R.slots) {
    if (s.empty) line(`Slot ${s.slot + 1}`, "empty");
    else line(`Slot ${s.slot + 1}: ${nameOf(s.weapon)}`, `${s.ammo} rounds${s.why ? " · " + s.why : ""}`, s.act, () => takeGun(at, s.slot));
  }
  el.appendChild(hEl("div", "font:700 13px sans-serif;margin:12px 0 4px", "ON YOU"));
  if (!R.onYou.length) el.appendChild(hEl("div", "opacity:.75", "No guns on you."));
  for (const g of R.onYou) line(nameOf(g.weapon), `${g.ammo} rounds${g.why ? " · " + g.why : ""}`, g.act, () => storeGun(at, g.weapon));
  if (R.atShop.length) {
    el.appendChild(hEl("div", "font:700 13px sans-serif;margin:12px 0 4px", "PUT AWAY AT THE GUN SHOP"));
    for (const g of R.atShop) line(nameOf(g.weapon), `yours${g.why ? " · " + g.why : ""}`, g.act, () => storeGun(at, g.weapon));
  }
  if (R.fromSold.length) {
    el.appendChild(hEl("div", "font:700 13px sans-serif;margin:12px 0 4px", "LEFT IN HOMES YOU SOLD"));
    for (const g of R.fromSold) line(`${nameOf(g.weapon)} (${(PROPERTY[g.home] || {}).name || g.home})`, `${g.ammo} rounds${g.why ? " · " + g.why : ""}`, g.act, () => takeGun(g.home, g.slot));
  }
  el.appendChild(btn("Close (E)", () => closeLocker()));
  document.body.appendChild(el);
}

/* ---------------- E, the rings, every frame ---------------- */
// a key (after the player's own key map): true when the locker used it
export function lockerKey(code) {
  if (lk.open && (code === "KeyE" || code === "Escape")) { closeLocker(); return true; }
  if (code === "KeyE" && !carryOffer && !(overlayT > 0) && !(own && own.menu) && nearLocker()) return openLocker();   // (the garage list open: E is its)
  return false;
}
function onKey(ev) {
  if (ev.repeat) return;
  const typing = ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA");
  if (typing) return;
  const e = remapEv ? remapEv(ev) : ev;
  if (!e) return;
  if (lockerKey(e.code)) { if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); if (ev.stopPropagation) ev.stopPropagation(); if (ev.preventDefault) ev.preventDefault(); }
}
let rings = [], ringMat = null;
function markers() {
  if (!scene) return;
  for (const r of rings) { scene.remove(r); r.geometry.dispose(); }
  rings = [];
  if (!signed()) return;
  ringMat ||= groundDecal(new THREE.MeshBasicMaterial({ color: 0xc8b48a, transparent: true, opacity: 0.75, depthWrite: false }), 0.06);
  for (const s of spotsFor()) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.9, 32).rotateX(-Math.PI / 2), ringMat);
    m.position.set(s.x, landHeightAt(s.x, s.z, 0.5) + 0.06, s.z);
    m.name = "locker-ring"; m.userData.locker = s.key;
    scene.add(m); rings.push(m);
  }
}
let started = false;
export function startLocker() {
  if (started) return;
  started = true;
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("keydown", onKey, true);
  onAccount((a) => {
    const who = a && a.state === "signed" && !a.guest ? a.name : null;
    if (who === lk.user) return;
    lk.user = who; lk.homes = []; lk.loaded = false; closeLocker(); markers();
    if (who) refreshLockers();
  });
}
let ringsFor = -1;
export function stepLocker() {
  if (!started) startLocker();
  if (!signed()) { if (lk.open) closeLocker(); return; }
  if (ringsFor !== lk.homes.length && lk.loaded) { markers(); if (rings.length) ringsFor = lk.homes.length; }   // the doors appear once the world is built
  for (const r of rings) r.visible = Math.hypot(player.pos.x - r.position.x, player.pos.z - r.position.z) < LOCKER.ringSeen;
  if (lk.open) {
    for (const k in keys) keys[k] = false;   // you stand still while the panel is open
    if (session.mode !== "foot" || (godOn && godOn()) || Math.hypot(player.pos.x - lk.open.x, player.pos.z - lk.open.z) > LOCKER.keepR) closeLocker();
  }
}
