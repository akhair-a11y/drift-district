// Online plan 39 in the game (lane A-raidlive): raids, security and the vault, the player's side. The server decides
// everything (worker/raids.js, worker/property.js: who owns what, the money, the kit, whether the owner is online, the
// capture, the splits and the locks); this file asks and shows:
//
//  - At someone else's guarded home's board (property-signs.js), E: what a raid takes (a breach kit, 2% of the price;
//    the full price in cash and bank; the owner online); E again within 5 s buys the kit and starts the raid
//    (/api/raid/kit, /api/raid/start). The objective tracker (objectives.js) shows the steps: get inside (E at the
//    front door: the kit breaks the lock, or a breach charge on a Level 3 home's armoured door), reach the deed
//    terminal in the office, hold it for 60 s (the server counts; a defender in the room pauses it), get out.
//    The guards (house-guards-live.js) shoot on sight. Dying, or leaving the property for 2 minutes, ends it
//    (/api/raid/end, /api/raid/activity) and a card explains the lock (2 h on that house for a killed raider, 1 h on the
//    house for everyone after a failed raid). A capture shows what changed (/api/raid/capture's answer).
//  - The owner: "Your house is being raided" with a one-time Defend button (ENTER), which takes you to the house, inside
//    by the office (/api/raid/alerts, /api/raid/defend). The vault and selling are locked while it lasts (the server
//    refuses; the vault screen says so). A lost house gets its own card: 80% of the price in your bank, 90% of the vault
//    back as cash at your next spawn (/api/raid/spawn-cash, claimed once on every spawn), the cars at the impound lot,
//    the locker guns in your motel locker.
//  - Inside your own home (house-guards-live.js builds it): E at the laptop opens the security menu (your level, Level 2
//    Patrol and Level 3 Fortress with their price and daily upkeep: /api/security, /api/security/buy); E at the vault
//    door opens the vault screen (src/ui/VaultScreen.jsx: cash in and out through /api/vault, /api/vault/move). The
//    rights (owner only) go through home-actions.js. The laptop also sells the home (raid follow-ups): Sell, then a
//    confirm with what /api/security's `sale` says it pays (half of what you paid, plus the vault's cash), then
//    /api/home/sell; during a raid it's refused with a clear line (the server refuses too).
//  - Raid follow-ups: the board's shield / lock / ban and the friend flag come with /api/homes (property-signs.js), so
//    the boards aren't polled; a stranger a Level 3 Fortress's camera spots reports it (/api/raid/activity
//    { trespass: true }) and the owner's alerts poll shows "SOMEONE IS AT YOUR HOUSE" (rate-limited on the server).
// The HUD (src/ui/RaidHud.jsx) reads RL through onRaid(); it's mounted in the browser only. Gate: npm run check:raidlive.
import { net } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { boomFx } from "./10-damage-explosions.js";
import { flash, overlayT } from "./14-law-loop.js";
import { pl } from "./18-combat-core.js";
import { account, sessionToken } from "./account.js";
import { actCur, dismountNow } from "./activity.js";
import { econ, refreshEcon } from "./economy.js";
import { createHomeActions } from "./home-actions.js";
import {
  LV, enterHouse, friendlyTo, houseGuardState, houseOf, inHouse, inOffice, insideHouse, leaveHouse, setHouseLevel, setHouseRaid, worldAt,
} from "./house-guards-live.js";
import { securityCosts, SECURITY_LEVELS } from "./house-guards.js";
import { xzy } from "./missions/job-steps.js";
import { objBegin, objEnd, objProgress, objStep, objTarget } from "./objectives.js";
import { passiveRaid } from "./passive.js";
import { PROPERTY, isGuarded } from "./property-data.js";
import { guardedLine, refreshSignBoards, refreshSigns, signHooks, signRows } from "./property-signs.js";
import { RAID_RULES, breachKitCost } from "./raids.js";

export const RAID_API = Object.freeze({
  security: "/api/security", securityBuy: "/api/security/buy",
  kit: "/api/raid/kit", start: "/api/raid/start", alerts: "/api/raid/alerts", defend: "/api/raid/defend",
  activity: "/api/raid/activity", capture: "/api/raid/capture", end: "/api/raid/end", state: "/api/raid/state",
  spawnCash: "/api/raid/spawn-cash", vault: "/api/vault", vaultMove: "/api/vault/move", sell: "/api/home/sell",
});
export const RAIDCFG = {
  confirmMs: 5000, breachSec: 1.5, chargeSec: 4, termR: 1.6, reportSec: 1, activitySec: 5, alertSec: 5,
  outSec: RAID_RULES.emptyResetMs / 1000, cardSec: 9, killedLockH: 2, failedLockH: 1, shieldH: 24,
  trespassSec: 60,   // a stranger's game reports a Fortress camera spotting them at most once a minute per house
};
export const SELL_RAID = "You can't sell a house while it's being raided.";

// the outside world, swappable for the headless check
const env = { fetch: (...a) => globalThis.fetch(...a), base: "", now: () => Date.now() };
export function configureRaids(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

export const RL = {
  security: new Map(), confirm: null, raid: null, alerts: [], alertT: 0, card: null, menu: null, task: null, hint: "", prompt: null,
  spawnFor: null, spawnBusy: false, wasDown: false, busy: false, calls: 0, last: null, lastPaths: [], ver: 0, mine: new Set(),
  trespassSeen: new Set(), trespassSent: new Map(), lastTrespass: null,
};
const subs = new Set();
export function onRaid(fn) { subs.add(fn); return () => subs.delete(fn); }
function emit() { RL.ver++; for (const f of subs) { try { f(RL); } catch { /* a HUD's own trouble */ } } }

const signed = () => account.state === "signed" && !account.guest;
const money = (n) => "$" + Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");
const nameOf = (id) => (PROPERTY[id] ? PROPERTY[id].name : "the house");
async function post(path, body) {
  RL.calls++; RL.lastPaths.push(path); if (RL.lastPaths.length > 40) RL.lastPaths.shift();
  try {
    const res = await env.fetch(env.base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    const j = JSON.parse(await res.text());
    return j && typeof j.ok === "boolean" ? j : { ok: false, error: "That can't be reached right now." };
  } catch { return { ok: false, error: "That can't be reached right now." }; }
}
function call(path, body = {}) {
  const token = sessionToken();
  if (!signed() || !token) return Promise.resolve({ ok: false, skipped: true, error: "Sign in first." });
  return post(path, { token, ...body }).then((r) => { RL.last = r; return r; });
}
const me = () => (session.mode === "drive" && car ? car.pos : player.pos);
const alive = () => overlayT <= 0 && pl.hp > 0;
function card(kind, title, lines = [], tone = "info") { RL.card = { kind, title, lines, tone, until: env.now() + RAIDCFG.cardSec * 1000 }; emit(); }

// ---------------------------------------------------------------- security levels (the server's answer, else Level 1)
export function securityOf(id) { return RL.security.get(id) || null; }
// the guards' level: your own reading (the laptop), else the directory's (/api/homes: `security`, 1-3)
setHouseLevel((id) => securityOf(id) || (() => { const r = signRows().find((x) => x.id === id); return r && Number.isFinite(r.level) ? { level: r.level } : null; })());
export async function loadSecurity(id) {
  const r = await call(RAID_API.security, { id });
  if (r.ok) RL.security.set(id, normSecurity(id, r, securityOf(id)));
  emit();
  return r;
}
// /api/security: { level, paidUntil, lapsed, dailyUpkeep, raid, levels: [{ level, label, installCost, dailyUpkeep, ... }] }
function normSecurity(id, s, old = null) {
  const level = Number(s.level ?? 1) || 1;
  const offers = [2, 3].map((lv) => {
    const c = securityCosts(id, lv), o = (s.levels || []).find((x) => Number(x.level) === lv) || (old && old.offers.find((x) => x.level === lv)) || {};
    return { level: lv, label: o.label || SECURITY_LEVELS[lv].label, install: Number(o.installCost ?? o.install ?? c.installCost) || 0, daily: Number(o.dailyUpkeep ?? o.daily ?? c.dailyUpkeep) || 0 };
  });
  return { level, upkeep: Number(s.dailyUpkeep ?? securityCosts(id, level).dailyUpkeep) || 0, paidUntil: Number(s.paidUntil ?? 0) || 0, switchedOff: !!s.lapsed, raid: !!s.raid, offers, at: env.now() };
}
export async function buySecurity(id, level) {
  if (RL.busy) return { ok: false, error: "One moment." };
  RL.busy = true; emit();
  const r = await call(RAID_API.securityBuy, { id, level });
  RL.busy = false;
  if (r.ok) { RL.security.set(id, normSecurity(id, { ...r, level: r.level ?? level }, securityOf(id))); flash(`${SECURITY_LEVELS[level].label.toUpperCase()} INSTALLED`, "#9fe870", 2); try { refreshEcon(); } catch { /* the HUD catches up */ } }
  if (RL.menu && RL.menu.kind === "security") RL.menu.note = r.ok ? "" : r.error || "Refused.";
  emit();
  return r;
}

// ---------------------------------------------------------------- the vault screen's data and moves
export async function openVault(id) {
  RL.menu = { kind: "vault", id, data: null, note: "" }; emit();
  const r = await call(RAID_API.vault, { id });
  if (!RL.menu || RL.menu.id !== id) return r;
  if (r.ok) RL.menu.data = r; else RL.menu.note = r.error || "The vault can't be opened.";
  emit();
  return r;
}
// what VaultScreen.jsx takes: { tier, guarded, stored: { cash, ... }, onYou: { cash, ... } }
export function vaultView() {
  const m = RL.menu;
  if (!m || m.kind !== "vault") return null;
  const P = PROPERTY[m.id], d = m.data || {};
  return { tier: P ? P.kind : "house", guarded: isGuarded(P), stored: { cash: Number(d.stored) || 0, weapons: [], armour: [], gear: [], loot: [] },
    onYou: { cash: Number(econ.cash) || 0, weapons: [], armour: [], gear: [], loot: [] }, income: d.income, earned: d.earned, full: !!d.full, raided: isRaided(m.id) };
}
export async function vaultMove(move) {
  const m = RL.menu;
  if (!m || m.kind !== "vault") return { ok: false, error: "The vault is closed." };
  const r = await call(RAID_API.vaultMove, { id: m.id, move });
  if (r.ok) {
    if (m.data) m.data.stored = r.stored;
    if (Number.isFinite(r.cash)) { econ.cash = r.cash; if (Number.isFinite(r.bank)) econ.bank = r.bank; }
    try { refreshEcon(); } catch { /* the HUD catches up */ }
  } else if (isRaided(m.id) && move && move.dir === "out") r.error = "Your house is being raided: the vault stays shut until the raid ends.";
  emit();
  return r;
}
export function closeMenu() { if (RL.menu) { RL.menu = null; emit(); } }
const isRaided = (id) => RL.alerts.some((a) => a.propertyId === id) || !!signRows().find((r) => r.id === id && r.raided);

// ---------------------------------------------------------------- selling from inside (the laptop, owner only)
// Sell: read what it pays now (/api/security `sale`: half of what you paid, plus the vault's cash) and ask to confirm
export async function askSell(id) {
  const m = RL.menu;
  if (!m || m.kind !== "security" || m.id !== id) return { ok: false, error: "Open the laptop first." };
  if (isRaided(id)) { m.sell = null; m.note = SELL_RAID; emit(); return { ok: false, error: SELL_RAID }; }
  const r = await call(RAID_API.security, { id });
  if (RL.menu !== m) return r;
  if (r.ok) RL.security.set(id, normSecurity(id, r, securityOf(id)));
  if (r.ok && r.raid) { m.sell = null; m.note = SELL_RAID; emit(); return { ok: false, error: SELL_RAID }; }
  if (!r.ok || !r.sale) { m.sell = null; m.note = r.error || "This home can't be sold right now."; emit(); return { ok: false, error: m.note }; }
  const price = Math.max(0, Number(r.sale.price) || 0), vault = Math.max(0, Number(r.sale.vault) || 0);
  m.sell = { price, vault, total: price + vault }; m.note = "";
  emit();
  return { ok: true, ...m.sell };
}
export function cancelSell() { if (RL.menu && RL.menu.sell) { RL.menu.sell = null; emit(); } }
// Confirm: the server sells it (/api/home/sell; it refuses during a raid) and pays what it says; you're put out front
export async function confirmSell(id) {
  const m = RL.menu;
  if (!m || m.kind !== "security" || m.id !== id || !m.sell) return { ok: false, error: "Press Sell first." };
  if (RL.busy) return { ok: false, error: "One moment." };
  if (isRaided(id)) { m.sell = null; m.note = SELL_RAID; emit(); return { ok: false, error: SELL_RAID }; }
  RL.busy = true; emit();
  const r = await call(RAID_API.sell, { id });
  RL.busy = false;
  if (!r.ok) {
    if (RL.menu === m) { m.sell = null; m.note = /raid/i.test(r.error || "") ? SELL_RAID : r.error || "The sale didn't go through."; }
    emit();
    return r;
  }
  RL.security.delete(id);
  RL.menu = null;
  if (RL.check) RL.check = RL.check.filter((c) => c.propertyId !== id);   // a raid that just ended there: the sale settles it
  if (insideHouse() === id) leaveHouse();
  const vault = Number(r.vault) || 0;
  card("sold", "SOLD · " + nameOf(id).toUpperCase(), [`+${money(r.paid)} cash for the house (half of what you paid).`,
    vault > 0 ? `+${money(vault)} cash from the vault.` : "The vault was empty.", "The guards and the security level go with it."], "good");
  flash(`SOLD · +${money((Number(r.paid) || 0) + vault)}`, "#9fe870", 2.4);
  try { refreshEcon(); } catch { /* the HUD catches up */ }
  refreshSigns();
  emit();
  return r;
}

// ---------------------------------------------------------------- a stranger on a Fortress's property: the alarm
// house-guards-live.js hands us the pure rules' events; a camera spotting you (or the alarm when they open fire) on a
// Level 3 home that isn't yours or a friend's, with no raid of yours on it, tells the server (rate-limited there too)
function guardEvent(ev) {
  if (!ev || (ev.type !== "camera_spot" && ev.type !== "owner_alarm")) return;
  const id = LV.cur, row = LV.row;
  if (!id || !row || !row.owner || row.mine || friendlyTo(row) || (LV.level || 1) < 3) return;
  if (LV.raid === id || (RL.raid && RL.raid.id === id) || !signed()) return;
  const t = env.now(), last = RL.trespassSent.get(id) || -Infinity;
  if (t - last < RAIDCFG.trespassSec * 1000) return;
  RL.trespassSent.set(id, t);
  void call(RAID_API.activity, { id, trespass: true }).then((r) => {
    RL.lastTrespass = r;
    if (r && r.ok && r.alarm) flash("THE ALARM WENT OFF · THE OWNER KNOWS YOU'RE HERE", "#ff6b5c", 2);
  });
}
LV.onEvent = guardEvent;

// ---------------------------------------------------------------- at someone else's board: the raid's price, then go
signHooks.owned = (row, say, now) => {
  if (!isGuarded(PROPERTY[row.id])) return false;
  // the owner's friends can still raid it (an owner can't make rivals raid-proof by adding them to the list); the
  // guards turn on a friend only during that friend's own raid (house-guards-live.js friendlyTo)
  const guest = !!row.friend;
  if (RL.raid) { say(RL.raid.id === row.id ? "Your raid: get inside" : "Finish your raid first"); return true; }
  if (row.raided) { say("Under raid right now"); return true; }
  if (actCur()) { say("Finish what you're doing first"); return true; }
  const c = RL.confirm;
  if (c && c.id === row.id && now < c.until && c.ready) {
    RL.confirm = null; RL.prompt = null;
    void startRaid(row.id, say);
    return true;
  }
  RL.confirm = { id: row.id, until: now + RAIDCFG.confirmMs, ready: false };
  void loadState(row.id).then((st) => {
    if (!RL.confirm || RL.confirm.id !== row.id) return;
    const why = raidRefusal(st);
    if (why) { RL.confirm = null; RL.prompt = null; say(why); emit(); return; }
    const kit = Number(st.kitCost) || breachKitCost(row.id), price = Number(st.price) || PROPERTY[row.id].price;
    RL.confirm.ready = true; RL.confirm.until = now + RAIDCFG.confirmMs;
    RL.prompt = { id: row.id, name: row.name, owner: row.owner, kit, price, hasKit: !!st.hasKit, level: st.level || 1, until: env.now() + RAIDCFG.confirmMs };
    say(`${guest ? `You're on ${row.owner}'s guest list. ` : ""}Raid ${row.name}? ${st.hasKit ? "Breach kit ready" : "Breach kit " + money(kit)}. Needs ${money(price)} in cash and bank. E again to start`);
    emit();
  });
  return true;
};
// /api/raid/state { id }: what stops a raid here (null: nothing; the kit is bought on the second E)
export async function loadState(id) {
  const st = await call(RAID_API.state, { id });
  if (st.ok) noteState(id, st);
  return st;
}
const KIT_ONLY = /breach kit/i;
function raidRefusal(st) {
  if (!st || !st.ok) return (st && st.error) || "Can't check this house right now";
  if (!st.owner) return "Nobody owns this house";
  if (st.mine) return "Your home";
  if (!st.ownerOnline) return `${st.owner} isn't online: raids only while the owner is`;
  if (!st.hasKit && !st.canBuyKit) return st.kitError || "You can't buy a breach kit for this house";
  if (!st.canStart && st.startError && !(KIT_ONLY.test(st.startError) && !st.hasKit)) return st.startError;
  return null;
}
// a board's shield / lock / ban (World-clock times turned into this browser's clock) for its sign, as /api/homes gives
// them (lockUntil: the house's lock or my own ban, whichever ends later)
function noteState(id, st) {
  const row = signRows().find((r) => r.id === id), off = Date.now() - (Number(st.now) || Date.now());
  if (!row) return;
  const loc = (v) => (Number(v) > 0 ? Number(v) + off : 0);
  const sh = loc(st.shieldUntil), bn = loc(st.bannedUntil), lk = Math.max(loc(st.lockUntil), bn);
  if (sh !== row.shieldUntil || lk !== row.lockUntil || bn !== (row.bannedUntil || 0)) { row.shieldUntil = sh; row.lockUntil = lk; row.bannedUntil = bn; refreshSignBoards(); }
  if (Number.isFinite(st.level)) row.level = st.level;
}
export async function startRaid(id, say = (t) => flash(t, "#84edb3", 3)) {
  if (RL.busy) return { ok: false };
  RL.busy = true; emit();
  let r = await call(RAID_API.kit, { id });
  if (!r.ok && !r.hasKit && !/already/i.test(r.error || "")) { RL.busy = false; say(r.error || "No breach kit"); emit(); return r; }
  const kit = r.ok ? r.cost : null;
  r = await call(RAID_API.start, { id });
  RL.busy = false;
  if (!r.ok) { say(r.error || "The raid didn't start"); emit(); return r; }
  if (kit) try { refreshEcon(); } catch { /* the HUD catches up */ }
  beginRaid(id, r.raid || {});
  return r;
}
function raidSteps(id, armored) {
  const H = houseOf(id);
  const term = H ? xzy(worldAt(H, H.terminal), H.origin.y) : null, exit = H ? xzy(worldAt(H, H.exitIn), H.origin.y) : null;
  return [
    { id: "in", text: armored ? "Blow the armoured door (E at the front door)" : "Get inside (E at the front door)", at: H ? [H.door.x, H.door.z] : null, kind: "go" },
    { id: "office", text: "Reach the deed terminal in the office", at: term, kind: "go" },
    { id: "hold", text: "Hold the deed terminal for 60 s", at: term, kind: "hold" },
    { id: "out", text: "Get out of the house", at: exit, kind: "escape" },
  ];
}
function beginRaid(id, info) {
  const H = houseOf(id), row = signRows().find((x) => x.id === id), level = Number(info.level) || (row && row.level) || 1, armored = level >= 3;
  RL.raid = { id, name: nameOf(id), phase: "in", armored, price: info.price ?? PROPERTY[id].price, kitCost: info.kitCost ?? breachKitCost(id),
    startedAt: info.startedAt ?? env.now(), captureMs: 0, localMs: 0, sendMs: 0, reportT: 0, actT: 0, outT: 0, contested: false, result: null, endSent: false, quitAt: 0 };
  setHouseRaid(id);
  try { passiveRaid("start"); } catch { /* not ready */ }
  objBegin({ id: "raid-" + id, title: "RAID · " + RL.raid.name.toUpperCase(), subtitle: "RAID", steps: raidSteps(id, armored) });
  flash("RAID STARTED · GET INSIDE", "#ff6b5c", 2.2);
  refreshSigns();
  if (!H) flash("THE HOUSE ISN'T ON THIS MAP", "#ff6b5c", 2);
  emit();
}
// the raid ends for you (refused by the server, killed, left, quit, captured)
function finishRaid(pass, headline, lines, reason) {
  const R = RL.raid;
  if (!R) return;
  RL.raid = null; RL.task = null;
  setHouseRaid(null);
  try { passiveRaid("end"); } catch { /* not ready */ }
  objEnd({ pass, headline, reason, lines });
  refreshSigns();
  emit();
}
export async function endRaid(reason) {
  const R = RL.raid;
  if (!R || R.endSent) return null;
  R.endSent = true;
  const r = await call(RAID_API.end, { id: R.id, why: reason === "killed" ? "died" : "left" });
  const name = R.name;
  if (reason === "killed") {
    card("fail", "RAID FAILED · YOU WERE KILLED", [`You can't raid ${name} again for ${RAIDCFG.killedLockH} hours.`, `Nobody can raid it for the next ${RAIDCFG.failedLockH} hour.`, "Your breach kit is spent."], "bad");
    finishRaid(false, "RAID FAILED", [`Locked out of ${name} for ${RAIDCFG.killedLockH} h`], "You were killed");
  } else {
    const why = reason === "quit" ? "You called it off" : "You left the property";
    card("fail", "RAID FAILED · " + why.toUpperCase(), [`Nobody can raid ${name} for the next ${RAIDCFG.failedLockH} hour.`, "The guards are back on their posts.", "Your breach kit is spent."], "bad");
    finishRaid(false, "RAID FAILED", [`${name} is locked for ${RAIDCFG.failedLockH} h`], why);
  }
  return r;
}
function onCaptured(r) {
  const R = RL.raid;
  if (!R || R.result) return;
  R.result = r; R.phase = "out"; R.captureMs = RAID_RULES.captureHoldMs;
  const vault = r.vault || {}, lock = r.locker || {}, buy = r.buyout || {};
  const guns = (lock.toRaider || []).map((g) => String(g).toUpperCase());
  card("capture", "HOUSE TAKEN · " + R.name.toUpperCase(), [
    `The deed is yours: you paid ${money(buy.total ?? R.price)}.`,
    `Vault: +${money(vault.raiderCut)} cash (10%).`,
    guns.length ? `From the locker: ${guns.join(", ")}.` : "The locker was empty.",
    `The old owner's cars went to the impound lot (${(r.impoundedCars || []).length}).`,
    `Protected for ${RAIDCFG.shieldH} h: nobody can raid it back yet.`,
  ], "good");
  setHouseRaid(null);
  objStep("out");
  flash("THE DEED IS YOURS · GET OUT", "#9fe870", 2.4);
  try { refreshEcon(); } catch { /* the HUD catches up */ }
  refreshSigns();
  emit();
}
async function report(raiderInRoom) {
  const R = RL.raid;
  if (!R || R.reporting) return;
  R.reporting = true;
  const r = await call(RAID_API.capture, { id: R.id, inRoom: !!raiderInRoom });
  if (RL.raid !== R) return;
  R.reporting = false;
  if (r.ok && r.captured) { onCaptured(r); return; }
  if (r.ok) {
    if (Number.isFinite(r.captureMs)) { R.captureMs = r.captureMs; R.localMs = Math.max(r.captureMs, Math.min(R.localMs, r.captureMs + 1500)); }
    R.contested = !!r.contested;
  } else if (r.over || r.failed || /no active raid/i.test(r.error || "")) {   // the server ended it (gone 2 minutes, the money gone at the end)
    card("fail", "RAID OVER", [r.error || "The raid ended.", `Nobody can raid ${R.name} for the next ${RAIDCFG.failedLockH} hour.`], "bad");
    finishRaid(false, "RAID OVER", [], r.error || "The raid ended");
  }
  emit();
}

// ---------------------------------------------------------------- E: the front door, and the things inside
export function homeHint() { return RL.hint; }
function nearDoor() {
  if (session.mode !== "foot" || insideHouse()) return null;
  const p = player.pos;
  for (const row of signRows()) {
    if (!row.owner || !isGuarded(PROPERTY[row.id])) continue;
    const H = houseOf(row.id);
    if (H && Math.hypot(p.x - H.door.x, p.z - H.door.z) < 2.2 && Math.abs(p.y - landHeightAt(H.door.x, H.door.z, p.y + 1)) < 2) return { row, H };
  }
  return null;
}
function nearInside() {
  const id = insideHouse();
  if (!id || session.mode !== "foot") return null;
  const H = houseOf(id), p = player.pos, row = signRows().find((r) => r.id === id) || { id, owner: null };
  const raiding = RL.raid && RL.raid.id === id;
  // the nearest thing in reach: the door out, and the deed terminal for a raider, or the laptop and the vault for the rest
  const list = raiding ? [["exit", H.exitIn], ["terminal", H.terminal]] : [["exit", H.exitIn], ["laptop", H.laptop], ["vault", H.vault]];
  let what = null, bd = RAIDCFG.termR;
  for (const [k, l] of list) { const w = worldAt(H, l), d = Math.hypot(p.x - w.x, p.z - w.z); if (d < bd) { bd = d; what = k; } }
  return what ? { what, H, row } : null;
}
function actionsFor(row) {
  return createHomeActions({ playerId: "me", home: { id: row.id, tier: PROPERTY[row.id].kind, ownerId: row.mine ? "me" : "owner", allowedVisitors: friendlyTo(row) ? ["me"] : [] },
    api: { openVault: () => { void openVault(row.id); return { ok: true }; }, openLaptop: () => { RL.menu = { kind: "security", id: row.id, note: "" }; void loadSecurity(row.id); emit(); return { ok: true }; },
      exitHome: () => { leaveHouse(); return { ok: true }; } } });
}
// the E key (33-input-handlers.js): true when it was ours
export function homeKey() {
  if (RL.menu) { closeMenu(); return true; }
  const IN = nearInside();
  if (IN) {
    if (IN.what === "exit") {
      leaveHouse();
      if (RL.raid && RL.raid.phase === "out" && RL.raid.id === IN.H.id) {
        const R = RL.raid, v = R.result && R.result.vault;
        finishRaid(true, "HOUSE TAKEN", [`${R.name} is yours`, v ? `Vault +${money(v.raiderCut)}` : ""].filter(Boolean));
      }
      return true;
    }
    if (IN.what === "terminal") { if (RL.raid.phase === "office") { RL.raid.phase = "hold"; objStep("hold"); flash("PLUGGED IN · HOLD THE OFFICE", "#ffd38a", 1.8); emit(); } return true; }
    const A = actionsFor(IN.row);
    void A.runAction(IN.what, "me", IN.what === "laptop" ? { subAction: "security" } : {}).then((r) => { if (r && !r.ok) flash(r.error === "Owner only." ? "OWNER ONLY" : String(r.error || "").toUpperCase(), "#ffb347", 1.6); });
    return true;
  }
  const D = nearDoor();
  if (!D) return false;
  const { row, H } = D;
  if (RL.raid && RL.raid.id === row.id && RL.raid.phase === "in") {
    if (!RL.task) { RL.task = { kind: "breach", id: row.id, t: 0, need: RL.raid.armored ? RAIDCFG.chargeSec : RAIDCFG.breachSec }; emit(); }
    return true;
  }
  if (RL.raid && RL.raid.id === row.id) { enterHouse(row.id); return true; }
  if (row.mine || friendlyTo(row)) { enterHouse(row.id); return true; }
  flash("LOCKED · PRIVATE RESIDENCE", "#ffb347", 1.6);
  return true;
}
// other keys: ENTER (Defend, while the alert is up), BACKSPACE (call off your raid: twice)
export function raidKey(code) {
  if (code === "Enter" && RL.alerts.some((a) => a.defendAvailable)) { void defend(); return true; }
  if (code === "Backspace" && RL.raid && !RL.raid.result) {
    const t = env.now();
    if (t - RL.raid.quitAt < 4000) void endRaid("quit");
    else { RL.raid.quitAt = t; flash("BACKSPACE AGAIN TO CALL OFF THE RAID", "#ffb347", 2); }
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- the owner: alerts and Defend
export async function pollAlerts() {
  const r = await call(RAID_API.alerts, {});
  if (!r.ok) return r;
  const list = (r.alerts || []).map((a) => ({ propertyId: a.propertyId, name: nameOf(a.propertyId), raider: a.raider || null,
    defendAvailable: !!a.defendAvailable, startedAt: a.startedAt, captureMs: Number(a.captureMs) || 0, level: a.level || 1 }));
  const before = new Set(RL.alerts.map((a) => a.propertyId)), now = new Set(list.map((a) => a.propertyId));
  for (const a of list) if (!before.has(a.propertyId)) flash(`YOUR HOUSE IS BEING RAIDED · ${a.name.toUpperCase()}`, "#ff6b5c", 3);
  const ended = RL.alerts.filter((a) => !now.has(a.propertyId));
  RL.alerts = list;
  // raid follow-ups: a stranger on a Fortress's property (the server's alarm, rate-limited there): once per alarm
  for (const a of r.trespass || []) {
    const k = a.propertyId + ":" + a.at;
    if (RL.trespassSeen.has(k) || now.has(a.propertyId)) continue;
    RL.trespassSeen.add(k);
    if (RL.trespassSeen.size > 200) RL.trespassSeen.delete(RL.trespassSeen.values().next().value);
    const nm = nameOf(a.propertyId);
    flash(`SOMEONE IS AT YOUR HOUSE · ${nm.toUpperCase()}`, "#ffb347", 3);
    if (!RL.card || RL.card.kind === "trespass")   // (a raid's or a sale's card stays up; the flash still tells)
      card("trespass", "SOMEONE IS AT YOUR HOUSE", [`${nm}: your cameras caught ${a.who || "a stranger"} on the property.`, "Your guards are warning them off. The alarm stays quiet for a minute."], "info");
  }
  if (ended.length) { refreshSigns(); RL.check = ended.map((a) => ({ ...a, at: Date.now() })); }
  emit();
  return r;
}
export async function defend(id = (RL.alerts.find((a) => a.defendAvailable) || {}).propertyId) {
  const a = RL.alerts.find((x) => x.propertyId === id);
  if (!a || !a.defendAvailable || RL.busy) return { ok: false };
  if (!houseOf(id)) { flash("THE HOUSE ISN'T ON THIS MAP", "#ff6b5c", 2); return { ok: false }; }
  RL.busy = true; emit();
  const r = await call(RAID_API.defend, { id });
  RL.busy = false;
  if (!r.ok) { if (r.used) a.defendAvailable = false; flash(String(r.error || "Defend refused").toUpperCase(), "#ffb347", 2); emit(); return r; }
  a.defendAvailable = false;
  if (session.mode !== "foot") { const p = me(); try { dismountNow(p.x, p.z, 0); } catch { /* already out */ } }
  enterHouse(id, { at: "office" });
  flash("DEFEND YOUR HOUSE · HOLD THE OFFICE", "#9fe870", 2.4);
  emit();
  return r;
}
// after a raid on your house ended: still yours, or lost (the directory's re-read tells)
function settleChecks() {
  if (!RL.check || !RL.check.length) return;
  const rows = signRows();
  for (let i = RL.check.length - 1; i >= 0; i--) {
    const c = RL.check[i], row = rows.find((r) => r.id === c.propertyId);
    if ((!row || !(row.at >= c.at)) && Date.now() - c.at < 20000) continue;   // wait for a fresh list (20 s at most)
    RL.check.splice(i, 1);
    if (!row || !row.owner) continue;   // gone from the list, or sold (nobody took it in the raid)
    const P = PROPERTY[c.propertyId];
    if (row && row.mine) card("held", "RAID OVER · YOU KEPT " + c.name.toUpperCase(), ["The raiders are gone. Your guards are back on their posts.", "The vault and selling are open again."], "good");
    else card("lost", "YOU LOST " + c.name.toUpperCase(), [
      `The raider bought it out: ${money(P.price * RAID_RULES.buyoutOwnerPct)} (80%) went to your bank.`,
      "90% of the vault's cash comes back to you as cash at your next spawn.",
      "Your cars there went to the impound lot, free to collect.",
      "Your locker guns went to your motel locker (any that didn't fit were sold at half price).",
    ], "bad");
  }
}
// the old owner's 90%: asked for once on every spawn (the server pays it once)
async function claimSpawnCash() {
  if (RL.spawnBusy) return;
  RL.spawnBusy = true;
  const r = await call(RAID_API.spawnCash, {});
  RL.spawnBusy = false;
  const got = Number(r.claimed ?? r.amount ?? 0) || 0;
  if (r.ok && got > 0) {
    card("cash", "CASH FROM YOUR OLD VAULT", [`+${money(got)} cash: 90% of the vault of the house you lost in a raid.`], "good");
    try { refreshEcon(); } catch { /* the HUD catches up */ }
  }
  return r;
}

// ---------------------------------------------------------------- the step (35c-step-world.js, every frame)
export function stepRaidLive(dt) {
  const token = signed() ? sessionToken() : null;
  if (!token) {
    if (RL.raid || RL.alerts.length || RL.menu || RL.spawnFor) resetRaidLive();
    return;
  }
  // spawn cash: once for this sign-in, and again after each respawn
  const down = !alive();
  if (RL.spawnFor !== token || (RL.wasDown && !down)) { RL.spawnFor = token; void claimSpawnCash(); }
  RL.wasDown = down;
  const rows = signRows(), mine = rows.filter((r) => r.mine && isGuarded(PROPERTY[r.id]));
  // the owner's alerts (only while you own a guarded home)
  RL.alertT -= dt;
  if (RL.alertT <= 0 && (mine.length || RL.alerts.length)) { RL.alertT = RAIDCFG.alertSec; void pollAlerts(); }
  settleChecks();
  if (RL.card && env.now() > RL.card.until) { RL.card = null; emit(); }
  if (RL.prompt && env.now() > RL.prompt.until) { RL.prompt = null; emit(); }
  // what E does here (the HUD's hint)
  const IN = nearInside(), D = IN ? null : nearDoor();
  const hint = RL.menu ? "" : IN ? { exit: "E — LEAVE", terminal: RL.raid && RL.raid.phase === "office" ? "E — PLUG INTO THE DEED TERMINAL" : "", laptop: "E — SECURITY", vault: "E — VAULT" }[IN.what]
    : D ? (RL.raid && RL.raid.id === D.row.id && RL.raid.phase === "in" ? (RL.raid.armored ? "E — PLANT A BREACH CHARGE" : "E — BREAK THE LOCK") : D.row.mine || friendlyTo(D.row) || (RL.raid && RL.raid.id === D.row.id) ? "E — GO INSIDE" : "") : "";
  if (hint !== RL.hint) { RL.hint = hint; emit(); }
  stepDefence(dt);
  stepBoards(dt, rows);
  if (RL.raid) stepRaid(dt);
}
// the owner in their own house during a raid: tell the server when you're in the office (it pauses the capture)
function stepDefence(dt) {
  const id = insideHouse(), a = id && RL.alerts.find((x) => x.propertyId === id);
  if (!a) { RL.inRoom = null; return; }
  const H = houseOf(id), p = me(), inRoom = !!H && alive() && inOffice(H, p.x, p.y, p.z);
  RL.roomT = (RL.roomT || 0) - dt;
  if (inRoom !== RL.inRoom || (inRoom && RL.roomT <= 0)) {
    RL.inRoom = inRoom; RL.roomT = 2;
    void call(RAID_API.activity, { id, inRoom });
  }
}
// a board you walk up to (someone else's guarded home): its shield or lock, read now and then for the sign, only when
// the server's /api/homes didn't send them (an older server)
function stepBoards(dt, rows) {
  RL.boardT = (RL.boardT || 0) - dt;
  if (RL.boardT > 0) return;
  RL.boardT = 1;
  const p = me();
  for (const r of rows) {
    if (!r.owner || r.mine || r.cool || !isGuarded(PROPERTY[r.id])) continue;   // r.cool: /api/homes already has the times
    if (Math.hypot(p.x - r.x, p.z - r.z) > 45) continue;
    const seen = RL.boardAt && RL.boardAt.get(r.id);
    if (seen && env.now() - seen < 30000) continue;
    (RL.boardAt || (RL.boardAt = new Map())).set(r.id, env.now());
    void loadState(r.id);
  }
}
function stepRaid(dt) {
  const R = RL.raid, H = houseOf(R.id), p = me();
  if (!H) return;
  if (!alive() && !R.result) { void endRaid("killed"); return; }
  // the breach: stay at the door while the kit works (a Level 3 armoured door takes a charge and goes off)
  const T = RL.task;
  if (T && T.kind === "breach") {
    if (session.mode !== "foot" || Math.hypot(player.pos.x - H.door.x, player.pos.z - H.door.z) > 2.6) { RL.task = null; flash("BREACH STOPPED", "#ffb347", 1.2); emit(); }
    else {
      const before = Math.ceil(T.need - T.t);
      T.t += dt;
      const left = Math.ceil(T.need - T.t);
      if (left !== before && left > 0) flash((R.armored ? "BREACH CHARGE " : "BREAKING THE LOCK ") + left, "#ffd38a", 0.9);
      if (T.t >= T.need) {
        RL.task = null;
        if (R.armored) try { boomFx(H.door.x, 1, H.door.z, 0.7); } catch { /* headless */ }
        enterHouse(R.id);
        R.phase = "office"; objStep("office");
        flash(R.armored ? "DOOR BLOWN · FIND THE OFFICE" : "YOU'RE IN · FIND THE OFFICE", "#ffd38a", 1.8);
      }
      emit();
    }
  }
  const inside = insideHouse() === R.id && inHouse(H, p.x, p.y, p.z);
  // the office: walking up to the terminal plugs you in too
  if (R.phase === "office" && inside) {
    const w = worldAt(H, H.terminal);
    if (Math.hypot(p.x - w.x, p.z - w.z) < RAIDCFG.termR * 0.8) { R.phase = "hold"; objStep("hold"); flash("PLUGGED IN · HOLD THE OFFICE", "#ffd38a", 1.8); emit(); }
  }
  // the hold: the server counts (what we send: you in the office, a defender in it, the time since the last word)
  if (R.phase === "hold") {
    const raiderIn = inside && inOffice(H, p.x, p.y, p.z), owner = String((signRows().find((r) => r.id === R.id) || {}).owner || "").toLowerCase();
    let defenderIn = false;
    for (const q of net && net.peers ? net.peers.values() : []) if (owner && String(q.name || "").toLowerCase() === owner && inOffice(H, q.x, q.y, q.z)) defenderIn = true;
    R.defenderIn = defenderIn; R.raiderIn = raiderIn;
    if (raiderIn && !defenderIn && !R.contested) R.localMs = Math.min(RAID_RULES.captureHoldMs, R.localMs + dt * 1000);
    R.reportT -= dt;
    if (R.reportT <= 0 || (raiderIn !== R.wasIn)) { R.reportT = RAIDCFG.reportSec; R.wasIn = raiderIn; void report(raiderIn); }
    objProgress(null, Math.floor(Math.max(R.localMs, R.captureMs) / 1000), RAID_RULES.captureHoldMs / 1000);
    if (!raiderIn) objTarget(xzy(worldAt(H, H.terminal), H.origin.y));
  }
  // off the property: everyone gone 2 minutes ends it (the server keeps the clock; we tell it who's here)
  const line = guardedLine(R.id), on = inside || (line && line.contains(p.x, p.z));
  R.outT = on ? 0 : R.outT + dt;
  R.actT -= dt;
  if (R.actT <= 0 && !R.result) {
    R.actT = RAIDCFG.activitySec;
    void call(RAID_API.activity, { id: R.id, inside: !!on }).then((r) => {
      if (RL.raid !== R || !r || R.result) return;
      if (r.didReset || r.over || (r.ok === false && /no active raid/i.test(r.error || ""))) void endRaid("left");
    });
  }
  if (!on && !R.result && R.outT > 0) {
    const left = Math.max(0, Math.ceil(RAIDCFG.outSec - R.outT));
    if (left !== R.outShown && left % 15 === 0) { R.outShown = left; flash(`BACK ON THE PROPERTY IN ${left} S OR THE RAID ENDS`, "#ffb347", 2); }
    if (R.outT >= RAIDCFG.outSec + 2) void endRaid("left");
  }
}

// what the checks and the HUD read
export function raidState() {
  const R = RL.raid;
  return {
    raid: R ? { id: R.id, name: R.name, phase: R.phase, armored: R.armored, captureMs: Math.max(R.captureMs, R.localMs), contested: R.contested || !!R.defenderIn, raiderIn: !!R.raiderIn, outT: R.outT, result: R.result } : null,
    alerts: RL.alerts.slice(), card: RL.card,
    menu: RL.menu ? { kind: RL.menu.kind, id: RL.menu.id, name: nameOf(RL.menu.id), note: RL.menu.note || "", sell: RL.menu.sell || null, raided: isRaided(RL.menu.id) } : null, hint: RL.hint, prompt: RL.prompt,
    task: RL.task ? { kind: RL.task.kind, t: RL.task.t, need: RL.task.need } : null, security: RL.menu && RL.menu.kind === "security" ? securityOf(RL.menu.id) : null,
    guards: houseGuardState(), busy: RL.busy,
  };
}
export function resetRaidLive() {
  if (RL.raid) { setHouseRaid(null); RL.raid = null; }
  Object.assign(RL, { confirm: null, alerts: [], alertT: 0, card: null, menu: null, task: null, hint: "", prompt: null, spawnFor: null, check: null, busy: false, boardAt: null, inRoom: null, lastTrespass: null });
  RL.trespassSeen.clear(); RL.trespassSent.clear();
  RL.security.clear();
  emit();
}

// the HUD (browser only; never in the headless checks): a React root of its own over the game
let hudOn = false;
export function mountRaidHud() {
  if (hudOn || globalThis.__DD_HEADLESS || typeof document === "undefined" || !document.body) return;
  hudOn = true;
  import("../ui/RaidHud.jsx").then((m) => m.mountRaidHud()).catch(() => { hudOn = false; });
}
export { LV };
