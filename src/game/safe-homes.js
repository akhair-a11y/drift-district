/*
  Online plan 34.1-34.5 in the game for the safe homes (A-mountaudit): the motel room and the six apartments. The
  guarded houses, villas and mansions are raid-live.js / house-guards-live.js (stage 39); this file does the homes
  nobody can raid. The server decides everything (worker/property.js: prices, who owns what, the vault; /api/homes,
  /api/home/buy, /api/home/sell, /api/vault, /api/vault/move); the game asks and shows.

  - The front door: at the motel room's door and at each apartment building's door (property-data.js doorOf; the
    four Eastridge flats share a building, so do the two Sunset Row ones) an entrance stands a few metres along the
    front, clear of the garage's E at the door (owned-cars.js) and the weapon locker beside it (locker.js).
    "E — GO INSIDE · MOTEL ROOM" (everyone's, guests too) or "E — APARTMENTS" (the building's list: price, vault,
    garage; Buy asks twice, Go inside for the ones you own). Guests: "Sign in to buy an apartment".
  - Inside: your own private copy of the room (home-interior.js: the motel's one room, an apartment's two), built the
    first time and kept high above its door (SH_CFG.skyY, above the guarded homes' insides). Wanted stars wait outside.
    E at: the door (leave), the bed (sleep here: you wake up here when you come back after a long break; resume.js
    homeSpawn), the wardrobe (the look studio), the laptop (LaptopMenu.jsx: overview, the job board, garage slots,
    "Safe home: no raids", sell an apartment), the vault (VaultScreen.jsx, apartments only: $20,000 of cash).
    Rights go through home-actions.js (createHomeActions: owner only for the bed, the vault and selling).
  Hooks: safeHomeKey (33-input-handlers.js, E), safeHomeHint (35b-step-people.js), stepSafeHomes (35c-step-world.js).
  The HUD (src/ui/SafeHomeHud.jsx) reads SH through onSafeHome() and is mounted in the browser only.
  Gate: check:mounts.
*/
import { scene } from "./00-scene.js";
import { addCollider, lastCollider, nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { player, session } from "./05-player.js";
import { addStars, law } from "./11-wanted.js";
import { clearPolice, flash } from "./14-law-loop.js";
import { openStyle } from "./17-garage-style.js";
import { account, onAccount, sessionToken } from "./account.js";
import { addDeck, DECKS } from "./decks.js";
import { RES } from "./dense-residential.js";
import { econ, refreshEcon } from "./economy.js";
import { createHomeActions, HOME_TIER_SPECS } from "./home-actions.js";
import { buildHome } from "./home-interior.js";
import { spotBy } from "./locker.js";
import { NEWMAP } from "./map-mode.js";
import { PROPERTIES, PROPERTY, doorOf, isGuarded, plotsFrom, resolveDoors } from "./property-data.js";
import { resumeHooks } from "./resume.js";
import { wetStep } from "./road-surface.js";

export const SAFE_IDS = PROPERTIES.filter((p) => !isGuarded(p) && !p.where.fixed).map((p) => p.id);
export const SH_CFG = {
  skyY: 1000, skyStep: 14, wallH: 3.1, r: 1.3, inR: 1.35, closeR: 3, confirmMs: 6000, refreshS: 60, nearM: 40,
  // where the entrance stands along the house front from the door: [along, out] metres (the locker takes one side)
  tries: [[-4.6, 1.2], [4.6, 1.2], [-4.6, 0.4], [4.6, 0.4], [-7, 1.2], [7, 1.2], [-9, 0.8], [9, 0.8], [-4.6, 2.4], [4.6, 2.4]],
  spawnKey: "dd_spawn_home",
};

const env = { fetch: (...a) => globalThis.fetch(...a), now: () => Date.now(), storage: () => globalThis.localStorage };
export function configureSafeHomes(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

export const SH = { rows: new Map(), loaded: false, menu: null, inside: null, held: 0, busy: false, note: "", confirm: null, refreshT: 0, ver: 0, calls: 0, last: null, user: null };
const subs = new Set();
export function onSafeHome(fn) { subs.add(fn); return () => subs.delete(fn); }
function emit() { SH.ver++; for (const f of subs) { try { f(SH); } catch { /* a HUD's own trouble */ } } }
const signed = () => account.state === "signed" && !!sessionToken();
const money = (n) => "$" + Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");

async function call(path, body = {}) {
  SH.calls++; SH.last = path;
  try {
    const res = await env.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: sessionToken(), ...body }) });
    const j = await res.json();
    return j && typeof j === "object" ? j : { ok: false, error: "No answer from the server." };
  } catch { return { ok: false, error: "Can't reach the server right now." }; }
}

// ---------------------------------------------------------------- who owns what (/api/homes)
export async function refreshSafeHomes() {
  if (!signed()) { SH.rows.clear(); SH.loaded = false; emit(); return null; }
  const r = await call("/api/homes");
  if (r && r.ok && Array.isArray(r.homes)) {
    SH.rows.clear();
    for (const h of r.homes) if (SAFE_IDS.includes(h.id)) SH.rows.set(h.id, h);
    SH.loaded = true; SH.open = r.open !== false;
    emit();
  }
  return r;
}
// yours: the motel always; an apartment when the server says so
export const ownsHome = (id) => id === "motel" || !!(SH.rows.get(id) && SH.rows.get(id).mine);
onAccount(() => { if (SH.user !== account.name) { SH.user = account.name; SH.rows.clear(); SH.loaded = false; SH.refreshT = 0; if (SH.menu) SH.menu = null; emit(); } });

// ---------------------------------------------------------------- the entrances (one per door; shared by a building)
const clearAt = (x, z, r) => !nearColliders(x, z, r + 0.5).some((c) => !c.off && (c.y0 || 0) < 2.2 && Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < r);
let ENT = null;
export function entrances() {
  if (ENT) return ENT;
  if (!NEWMAP) return [];
  if (!doorOf("motel") && RES && (RES.lots || []).length) resolveDoors(plotsFrom(RES));
  if (!doorOf("motel")) return [];
  const byDoor = new Map();
  for (const id of SAFE_IDS) {
    const d = doorOf(id);
    if (!d) continue;
    const k = d.x.toFixed(1) + "," + d.z.toFixed(1);
    if (!byDoor.has(k)) byDoor.set(k, { key: k, door: d, homes: [] });
    byDoor.get(k).homes.push(id);
  }
  ENT = [...byDoor.values()].map((e) => {
    const d = e.door, lock = spotBy(d);
    const at = ([o, f]) => ({ x: d.x + Math.cos(d.h) * o + Math.sin(d.h) * f, z: d.z - Math.sin(d.h) * o + Math.cos(d.h) * f });
    let s = null;
    try {
      s = SH_CFG.tries.map(at).find((p) => Math.hypot(p.x - lock.x, p.z - lock.z) > 2.6 && Math.hypot(p.x - d.x, p.z - d.z) > 3.9 && clearAt(p.x, p.z, 0.6) && !wetStep(p.x, p.z)) || null;
    } catch { s = null; }
    s ||= at(SH_CFG.tries[0]);
    return { ...e, x: s.x, z: s.z, h: d.h, motel: e.homes.includes("motel") };
  });
  return ENT;
}
export function nearEntrance() {
  if (session.mode !== "foot" || SH.inside) return null;
  let best = null, bd = SH_CFG.r;
  for (const e of entrances()) {
    const d = Math.hypot(player.pos.x - e.x, player.pos.z - e.z);
    if (d < bd && Math.abs(player.pos.y - landHeightAt(e.x, e.z, player.pos.y + 1)) < 2.2) { bd = d; best = e; }
  }
  return best;
}
const entranceOf = (id) => entrances().find((e) => e.homes.includes(id)) || null;

// ---------------------------------------------------------------- the insides (built on first use)
const ROOMS = new Map();   // id -> { id, prop, origin, end, built, room, cols, floor, ceil, actions }
export function roomOf(id) {
  if (ROOMS.has(id)) return ROOMS.get(id);
  const prop = PROPERTY[id], e = entranceOf(id);
  if (!prop || isGuarded(prop) || !e) return null;
  const idx = SAFE_IDS.indexOf(id);
  const R = { id, prop, origin: { x: e.door.x, y: SH_CFG.skyY + idx * SH_CFG.skyStep, z: e.door.z }, end: prop.kind === "motel" ? 4 : 8,
    built: false, room: null, cols: [], floor: null, ceil: null, actions: null };
  ROOMS.set(id, R);
  return R;
}
function build(R) {
  if (!R.built) {
    const rnd = Math.random;   // three.js ids its objects with Math.random: a local generator keeps the seeded one as it was
    let st = 0x5afe + SAFE_IDS.indexOf(R.id);
    Math.random = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
    let home;
    try { home = buildHome(scene, R.prop.kind); } finally { Math.random = rnd; }
    R.room = home.room; R.actions = { ...home.actions };
    const g = R.room.group;
    g.position.set(R.origin.x, R.origin.y, R.origin.z); g.updateMatrix();
    const Y = R.origin.y, ox = R.origin.x, oz = R.origin.z, top = Y + SH_CFG.wallH, end = R.end;
    const col = (x0, x1, z0, z1) => { addCollider(ox + x0, ox + x1, oz + z0, oz + z1, top, Y + 0.001); R.cols.push(lastCollider); };
    col(-4.3, -4.0, -3.8, 3.8); col(end, end + 0.3, -3.8, 3.8);
    col(-4.3, end + 0.3, 3.5, 3.8); col(-4.3, end + 0.3, -3.8, -3.5);
    if (end > 4) { col(3.94, 4.06, 1.0, 3.5); col(3.94, 4.06, -3.5, -1.0); }   // the apartment's partition (a 2 m opening)
    R.built = true;
  }
  if (!R.floor || !DECKS.includes(R.floor)) {
    const Y = R.origin.y, ox = R.origin.x, oz = R.origin.z;
    R.floor = addDeck(ox - 4.4, oz - 3.9, ox + R.end + 0.4, oz + 3.9, Y, Y);
    R.ceil = addDeck(ox - 4.4, oz - 3.9, ox + R.end + 0.4, oz + 3.9, Y + 3.3, Y + 3.3);
  }
  R.room.group.visible = true;
  for (const c of R.cols) c.off = false;
  return R;
}
function shelve(R) { if (!R || !R.room) return; R.room.group.visible = false; for (const c of R.cols) c.off = true; }
const worldAt = (R, l) => ({ x: R.origin.x + l[0], z: R.origin.z + l[1], y: R.origin.y });
function teleport(x, y, z, h) {
  player.air = null; player.down = 0; player.tumble = null; player.climb = null; player.vel.set(0, 0, 0);
  player.pos.set(x, y, z); player.heading = h; player.tilt = 0;
  if (player.rig) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, h, 0, "YXZ"); }
}

export function enterSafeHome(id) {
  if (session.mode !== "foot" || SH.inside) return false;
  if (!ownsHome(id)) return false;
  const R = roomOf(id);
  if (!R) return false;
  build(R);
  if (!SH.held) SH.held = law.stars | 0;   // nobody sees you in here: your stars wait for you outside
  law.stars = 0; law.heat = 0; law.reports.length = 0; law.contact = false;
  try { clearPolice(); } catch { /* not ready */ }
  const w = worldAt(R, [0, 2.55]);
  teleport(w.x, R.origin.y + 0.02, w.z, Math.PI);
  SH.inside = id; SH.menu = null; SH.confirm = null;
  flash(R.prop.name.toUpperCase(), "#c9f6ff", 1.6);
  emit();
  return true;
}
export function leaveSafeHome() {
  const id = SH.inside;
  if (!id) return false;
  const R = roomOf(id), e = entranceOf(id);
  SH.inside = null; SH.menu = null;
  if (e) {
    const x = e.x + Math.sin(e.h) * 0.9, z = e.z + Math.cos(e.h) * 0.9;
    teleport(x, landHeightAt(x, z, 0.5), z, e.h);
  }
  shelve(R);
  if (SH.held) { addStars(Math.max(0, SH.held - (law.stars | 0))); SH.held = 0; }
  emit();
  return true;
}
export const insideSafeHome = () => SH.inside;

// the thing inside you're standing at: exit, bed, wardrobe, laptop, vault (apartments)
export function nearInside() {
  const id = SH.inside;
  if (!id || session.mode !== "foot") return null;
  const R = roomOf(id);
  if (!R || !R.actions) return null;
  let what = null, bd = SH_CFG.inR;
  for (const [k, l] of Object.entries(R.actions)) {
    const w = worldAt(R, l), d = Math.hypot(player.pos.x - w.x, player.pos.z - w.z);
    if (d < bd) { bd = d; what = k; }
  }
  return what ? { what, R } : null;
}

// ---------------------------------------------------------------- the bed: where you wake up after a long break
function spawnStore() { try { return env.storage(); } catch { return null; } }
export function spawnHome() {
  const st = spawnStore(), name = account.state === "signed" ? String(account.name || "").toLowerCase() : "";
  if (!st || !name) return null;
  try { const j = JSON.parse(st.getItem(SH_CFG.spawnKey) || "null"); return j && j[name] && SAFE_IDS.includes(j[name]) ? j[name] : null; } catch { return null; }
}
export function setSpawnHome(id) {
  const st = spawnStore(), name = account.state === "signed" ? String(account.name || "").toLowerCase() : "";
  if (!st || !name || !SAFE_IDS.includes(id)) return false;
  let j = {};
  try { j = JSON.parse(st.getItem(SH_CFG.spawnKey) || "{}") || {}; } catch { j = {}; }
  j[name] = id;
  try { st.setItem(SH_CFG.spawnKey, JSON.stringify(j)); } catch { return false; }
  return true;
}
// resume.js (32.3): "at home" is the entrance of the home whose bed you slept in, if it's still yours
resumeHooks.homeSpawn = () => {
  const id = spawnHome();
  if (!id || (SH.loaded && !ownsHome(id))) return null;
  const e = entranceOf(id);
  return e ? { x: e.x + Math.sin(e.h) * 0.9, z: e.z + Math.cos(e.h) * 0.9, h: e.h } : null;
};

// ---------------------------------------------------------------- the actions (rights through home-actions.js)
function actionsFor(id) {
  const P = PROPERTY[id];
  return createHomeActions({
    playerId: "me", home: { id, tier: P.kind, ownerId: ownsHome(id) ? "me" : "owner", allowedVisitors: [] },
    api: {
      exitHome: () => { leaveSafeHome(); return { ok: true }; },
      setSpawn: () => {
        if (!signed()) { flash("SIGN IN TO SAVE YOUR SPAWN", "#ffb347", 1.8); return { ok: false, error: "Sign in first." }; }
        if (!setSpawnHome(id)) return { ok: false, error: "Couldn't save that here." };
        flash(`YOU'LL WAKE UP HERE · ${P.name.toUpperCase()}`, "#9fe870", 2.2);
        SH.note = `You'll wake up at ${P.name} after a long break.`; emit();
        return { ok: true };
      },
      saveLook: () => { try { openStyle(); } catch { /* the studio isn't up */ } return { ok: true }; },
      openLaptop: () => { SH.menu = { kind: "laptop", id }; SH.note = ""; unlock(); emit(); return { ok: true }; },
      openVault: () => { void openVault(id); return { ok: true }; },
      openGarage: () => { flash("YOUR GARAGE IS AT THE FRONT DOOR", "#c9f6ff", 1.8); return { ok: true }; },
    },
  });
}
function unlock() { try { if (globalThis.document && document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch { /* not locked */ } }
export async function runHomeAction(what, payload = {}) {
  const id = SH.inside || (SH.menu && SH.menu.id);
  if (!id) return { ok: false, error: "You're not home." };
  const r = await actionsFor(id).runAction(what, "me", payload);
  if (r && !r.ok && r.error) flash(r.error === "Owner only." ? "OWNER ONLY" : String(r.error).toUpperCase(), "#ffb347", 1.6);
  return r;
}

// the vault (apartments): cash only, the server's cap
export async function openVault(id) {
  if (!signed()) { flash("SIGN IN TO USE THE VAULT", "#ffb347", 1.6); return { ok: false }; }
  SH.menu = { kind: "vault", id, data: null }; SH.note = ""; unlock(); emit();
  const r = await call("/api/vault", { id });
  if (!SH.menu || SH.menu.id !== id || SH.menu.kind !== "vault") return r;
  if (r.ok) SH.menu.data = r; else SH.note = r.error || "The vault can't be opened.";
  emit();
  return r;
}
export function vaultView() {
  const m = SH.menu;
  if (!m || m.kind !== "vault") return null;
  const P = PROPERTY[m.id], d = m.data || {};
  return { tier: P.kind, guarded: false, stored: { cash: Number(d.stored) || 0, weapons: [], armour: [], gear: [], loot: [] },
    onYou: { cash: Number(econ.cash) || 0, weapons: [], armour: [], gear: [], loot: [] }, full: !!d.full };
}
export async function vaultMove(move) {
  const m = SH.menu;
  if (!m || m.kind !== "vault") return { ok: false, error: "The vault is closed." };
  const r = await call("/api/vault/move", { id: m.id, move });
  if (r.ok) {
    if (m.data) m.data.stored = r.stored;
    if (Number.isFinite(r.cash)) econ.cash = r.cash;
    if (Number.isFinite(r.bank)) econ.bank = r.bank;
    void refreshEcon();
  } else SH.note = r.error || "That didn't go through.";
  emit();
  return r;
}

// buying and selling an apartment (the server checks the money, that you don't own it yet, and the list price)
export async function buyHome(id) {
  const P = PROPERTY[id];
  if (!P || P.kind !== "apartment") return { ok: false, error: "No such apartment." };
  if (!signed()) { SH.note = "Sign in to buy an apartment."; emit(); return { ok: false, error: SH.note }; }
  if (SH.busy) return { ok: false, busy: true };
  const now = env.now(), c = SH.confirm;
  if (!c || c.id !== id || c.kind !== "buy" || now > c.until) {
    SH.confirm = { id, kind: "buy", until: now + SH_CFG.confirmMs };
    SH.note = `Buy ${P.name} for ${money(P.price)}? Press Buy again to confirm.`; emit();
    return { ok: false, confirm: true };
  }
  SH.confirm = null; SH.busy = true; emit();
  const r = await call("/api/home/buy", { id });
  SH.busy = false;
  if (r && r.ok) { SH.note = `${P.name} is yours.`; flash(`BOUGHT ${P.name.toUpperCase()}`, "#9fe870", 2.4); void refreshEcon(); await refreshSafeHomes(); }
  else SH.note = (r && r.error) || "That didn't go through.";
  emit();
  return r;
}
export async function sellHome(id) {
  const P = PROPERTY[id];
  if (!P || P.kind !== "apartment" || !ownsHome(id)) return { ok: false, error: "You don't own this home." };
  if (SH.busy) return { ok: false, busy: true };
  const now = env.now(), c = SH.confirm;
  if (!c || c.id !== id || c.kind !== "sell" || now > c.until) {
    SH.confirm = { id, kind: "sell", until: now + SH_CFG.confirmMs };
    SH.note = `Sell ${P.name}? You get half of what you paid, and the vault's cash. Press Request sale again to confirm.`; emit();
    return { ok: false, confirm: true };
  }
  SH.confirm = null; SH.busy = true; emit();
  const r = await call("/api/home/sell", { id });
  SH.busy = false;
  if (r && r.ok) {
    SH.note = `Sold ${P.name} for ${money(r.paid)}${r.vault ? ` (+${money(r.vault)} from the vault)` : ""}.`;
    flash(`SOLD ${P.name.toUpperCase()}`, "#9fe870", 2.4);
    void refreshEcon(); await refreshSafeHomes();
    if (SH.inside === id) { SH.menu = null; leaveSafeHome(); }
  } else SH.note = (r && r.error) || "That didn't go through.";
  emit();
  return r;
}

// the building's list (the apartments behind one door)
export function buildingRows(e = SH.menu && SH.menu.kind === "building" ? entrances().find((x) => x.key === SH.menu.key) : null) {
  if (!e) return [];
  return e.homes.map((id) => {
    const P = PROPERTY[id], row = SH.rows.get(id) || {};
    return { id, name: P.name, kind: P.kind, price: P.price, vault: P.vault, garage: P.garage, locker: P.locker, mine: ownsHome(id), stored: row.stored || 0 };
  });
}
export function laptopView() {
  const m = SH.menu;
  if (!m || m.kind !== "laptop") return null;
  const P = PROPERTY[m.id], spec = HOME_TIER_SPECS[P.kind] || HOME_TIER_SPECS.apartment;
  return { id: m.id, tier: P.kind, name: P.name, address: P.kind === "motel" ? "Starlite Motor Inn" : P.name.replace(/\s+\S+$/, ""),
    ownerId: ownsHome(m.id) ? "me" : "owner", garageSlots: P.garage, vaultCap: P.vault, guards: 0, isOwner: ownsHome(m.id), spec };
}
export function closeSafeMenu() { if (!SH.menu) return false; SH.menu = null; SH.note = ""; SH.confirm = null; emit(); return true; }
export const safeMenuOpen = () => !!SH.menu;

// ---------------------------------------------------------------- E, the prompt, the step
export function safeHomeHint(kU) {
  if (SH.menu) return "";
  const IN = nearInside();
  if (IN) {
    const own = ownsHome(SH.inside), v = IN.what;
    return v === "exit" ? `${kU} — LEAVE` : v === "bed" ? `${kU} — SLEEP HERE (SPAWN)` : v === "wardrobe" ? `${kU} — WARDROBE`
      : v === "laptop" ? `${kU} — LAPTOP` : v === "vault" ? (own ? `${kU} — VAULT` : "") : "";
  }
  const e = nearEntrance();
  if (!e) return "";
  if (e.motel) return `${kU} — GO INSIDE · MOTEL ROOM`;
  const mine = e.homes.filter(ownsHome);
  return mine.length === 1 && e.homes.length === mine.length ? `${kU} — GO INSIDE` : `${kU} — APARTMENTS` + (mine.length ? ` · ${mine.length} YOURS` : " FOR SALE");
}
// E (33-input-handlers.js): true when the key was ours
export function safeHomeKey() {
  if (SH.menu) { closeSafeMenu(); return true; }
  const IN = nearInside();
  if (IN) {
    if (IN.what === "vault" && !ownsHome(SH.inside)) return false;
    void runHomeAction(IN.what, IN.what === "laptop" ? { subAction: "overview" } : {});
    return true;
  }
  const e = nearEntrance();
  if (!e) return false;
  if (e.motel) { enterSafeHome("motel"); return true; }
  SH.menu = { kind: "building", key: e.key }; SH.note = signed() ? "" : "Sign in to buy an apartment."; SH.confirm = null;
  unlock();
  if (signed()) void refreshSafeHomes();
  emit();
  return true;
}
// every frame (35c-step-world.js)
export function stepSafeHomes(dt) {
  if (!NEWMAP) return;
  if (SH.inside && player.pos.y < SH_CFG.skyY - 50) {   // put somewhere else (a respawn, a teleport): the room is empty now
    const R = roomOf(SH.inside); SH.inside = null; SH.menu = null; shelve(R);
    if (SH.held) { addStars(Math.max(0, SH.held - (law.stars | 0))); SH.held = 0; }
    emit();
  }
  if (SH.menu && SH.menu.kind === "building") {
    const e = entrances().find((x) => x.key === SH.menu.key);
    if (!e || session.mode !== "foot" || Math.hypot(player.pos.x - e.x, player.pos.z - e.z) > SH_CFG.closeR) closeSafeMenu();
  }
  if (SH.confirm && env.now() > SH.confirm.until) SH.confirm = null;
  SH.refreshT -= dt;
  if (signed() && SH.refreshT <= 0) {
    const p = player.pos, near = SH.inside || entrances().some((e) => Math.hypot(p.x - e.x, p.z - e.z) < SH_CFG.nearM);
    if (near || !SH.loaded) { SH.refreshT = SH_CFG.refreshS; void refreshSafeHomes(); }
    else SH.refreshT = 5;
  }
  mountSafeHomeHud();
}
export function resetSafeHomes() {
  if (SH.inside) leaveSafeHome();
  Object.assign(SH, { menu: null, confirm: null, note: "", busy: false, refreshT: 0 });
  emit();
}
export function goInside(id) { closeSafeMenu(); return enterSafeHome(id); }

// the HUD (browser only; never in the headless checks): a React root of its own over the game
let hudOn = false;
export function mountSafeHomeHud() {
  if (hudOn || globalThis.__DD_HEADLESS || typeof document === "undefined" || !document.body) return;
  hudOn = true;
  import("../ui/SafeHomeHud.jsx").then((m) => m.mountSafeHomeHud()).catch(() => { hudOn = false; });
}
