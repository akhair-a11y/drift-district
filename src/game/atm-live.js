/*
  Online plan 33.3 in the game (A-mountaudit): the Meridian Trust ATMs. The rules and the 8 spots are atm.js (shared
  with the server); the money is the server's (`/api/bank` in worker/world.js moves your own money between Cash and
  Bank through worker/money.js, and settles the 0.5% daily fee above $25,000 first). This file only shows and asks.

  - An ATM (a slim kiosk with a lit screen) stands at each of atm.js ATM_SPOTS, on the new map. A spot that the city
    built over is nudged to the nearest clear, dry ground within 8 m (placeAtms, once the world is built).
  - On foot within ATM_LIVE.r m: "E — ATM" (35b-step-people.js prompt). E opens the ATM screen (src/ui/AtmScreen.jsx):
    your Cash and Bank, an amount, Deposit / Withdraw, or all of it. Guests get "Sign in to use the bank". E or Esc
    closes it, and so does walking away.
  Hooks: atmKey (33-input-handlers.js, E), atmHint (35b-step-people.js), stepAtms (35c-step-world.js). Gate:
  check:mounts (and check:bank for the rules).
*/
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { player, session } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { account, sessionToken } from "./account.js";
import { ATM_SPOTS, BANK_RULES } from "./atm.js";
import { econ, refreshEcon } from "./economy.js";
import { NEWMAP } from "./map-mode.js";

export const ATM_LIVE = { r: 1.7, closeR: 4, nudge: 8 };

const env = { fetch: (...a) => globalThis.fetch(...a), now: () => Date.now() };
export function configureAtms(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

export const AT = { spots: null, open: null, busy: false, note: "", ver: 0, meshes: [], calls: 0, last: null };
const subs = new Set();
export function onAtm(fn) { subs.add(fn); return () => subs.delete(fn); }
function emit() { AT.ver++; for (const f of subs) { try { f(AT); } catch { /* a HUD's own trouble */ } } }
const signed = () => account.state === "signed" && !!sessionToken();

async function post(path, body) {
  AT.calls++; AT.last = path;
  try {
    const res = await env.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json();
    return j && typeof j === "object" ? j : { ok: false, error: "No answer from the bank." };
  } catch { return { ok: false, error: "Can't reach the bank right now." }; }
}

// where each ATM stands: its atm.js spot, or the nearest clear dry ground (the city may have built over a spot)
const clearAt = (x, z, r) => !nearColliders(x, z, r + 0.5).some((c) => !c.off && (c.y0 || 0) < 2.2 && Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < r);
export function placeAtms() {
  if (AT.spots) return AT.spots;
  AT.spots = ATM_SPOTS.map((s) => {
    let at = { x: s.x, z: s.z };
    if (!clearAt(at.x, at.z, 0.8)) {
      let found = null;
      for (let d = 1.5; d <= ATM_LIVE.nudge && !found; d += 1.5)
        for (let a = 0; a < 16 && !found; a++) {
          const x = s.x + Math.cos((a / 16) * Math.PI * 2) * d, z = s.z + Math.sin((a / 16) * Math.PI * 2) * d;
          if (clearAt(x, z, 0.8)) found = { x, z };
        }
      if (found) at = found;
    }
    return { id: s.id, label: s.label, x: at.x, z: at.z, y: landHeightAt(at.x, at.z, 50) };
  });
  return AT.spots;
}

// the kiosks (built once; two shared materials, one shared geometry per part)
let built = false;
function buildAtms() {
  if (built || !NEWMAP || !scene) return;
  built = true;
  // three.js ids its objects with Math.random: build on a local generator so the kiosks never shift the seeded
  // Math.random the headless checks replay (like car-register.js buildShops; no difference in the browser)
  const rnd = Math.random;
  let st = 0x3a7;
  Math.random = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  try { buildKiosks(); } finally { Math.random = rnd; }
}
function buildKiosks() {
  const body = new THREE.BoxGeometry(0.72, 1.7, 0.5), screen = new THREE.PlaneGeometry(0.46, 0.32);
  const shell = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.55, metalness: 0.35 });
  const lit = new THREE.MeshBasicMaterial({ color: 0x7fd3c8 });
  for (const s of placeAtms()) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(body, shell); b.position.y = 0.85; g.add(b);
    const sc = new THREE.Mesh(screen, lit); sc.position.set(0, 1.22, 0.252); g.add(sc);
    g.position.set(s.x, s.y, s.z);
    // face the nearest open side: toward where the spot was nudged from, else +z
    const src = ATM_SPOTS.find((q) => q.id === s.id), dx = s.x - src.x, dz = s.z - src.z;
    g.rotation.y = Math.hypot(dx, dz) > 0.1 ? Math.atan2(dx, dz) : 0;
    g.userData.atm = s.id;
    scene.add(g);
    AT.meshes.push(g);
  }
}

// the ATM you're standing at (on foot, new map), or null
export function nearAtm() {
  if (!NEWMAP || session.mode !== "foot") return null;
  let best = null, bd = ATM_LIVE.r;
  for (const s of placeAtms()) {
    const d = Math.hypot(player.pos.x - s.x, player.pos.z - s.z);
    if (d < bd && Math.abs(player.pos.y - s.y) < 2.5) { bd = d; best = s; }
  }
  return best;
}
export function atmHint(kU) {
  if (AT.open) return "";
  const s = nearAtm();
  return s ? `${kU} — ATM · ${BANK_RULES.bankName.toUpperCase()}` : "";
}
export const atmOpen = () => !!AT.open;
export function openAtm(s = nearAtm()) {
  if (!s) return false;
  AT.open = { id: s.id, label: s.label, x: s.x, z: s.z };
  AT.note = signed() ? "" : "Sign in to use the bank. Guests keep their cash on them.";
  try { if (globalThis.document && document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch { /* not locked */ }
  if (signed()) void refreshEcon();
  mountAtmHud();
  emit();
  return true;
}
export function closeAtm() { if (!AT.open) return false; AT.open = null; AT.note = ""; emit(); return true; }
// E (33-input-handlers.js): true when the key was ours
export function atmKey() {
  if (AT.open) { closeAtm(); return true; }
  return openAtm();
}

// what the screen shows
export function atmView() {
  if (!AT.open) return null;
  return { id: AT.open.id, label: AT.open.label, bank: BANK_RULES.bankName, signed: signed(), cash: Number(econ.cash) || 0, savings: Number(econ.bank) || 0,
    loaded: !!econ.loaded, busy: AT.busy, note: AT.note, feeOver: BANK_RULES.freeThreshold, feePct: BANK_RULES.dailyFeeRate * 100 };
}

// Deposit (Cash -> Bank) or withdraw (Bank -> Cash) a whole dollar amount, or "all"; the server decides
export async function bankMove(type, amount) {
  if (!AT.open) return { ok: false, error: "The ATM is closed." };
  if (!signed()) { AT.note = "Sign in to use the bank."; emit(); return { ok: false, error: AT.note }; }
  if (type !== "deposit" && type !== "withdraw") return { ok: false, error: "Pick deposit or withdraw." };
  const have = type === "deposit" ? Number(econ.cash) || 0 : Number(econ.bank) || 0;
  const n = amount === "all" ? Math.floor(have) : Math.floor(Number(amount));
  if (!Number.isSafeInteger(n) || n <= 0) { AT.note = amount === "all" ? (type === "deposit" ? "No cash on you." : "Nothing in the bank.") : "Enter a whole dollar amount."; emit(); return { ok: false, error: AT.note }; }
  if (AT.busy) return { ok: false, busy: true };
  AT.busy = true; AT.note = ""; emit();
  const r = await post("/api/bank", { token: sessionToken(), type, amount: n });
  AT.busy = false;
  if (r && r.ok) {
    if (Number.isFinite(r.cash)) econ.cash = r.cash;
    if (Number.isFinite(r.bank)) econ.bank = r.bank;
    AT.note = `${type === "deposit" ? "Deposited" : "Withdrew"} $${n.toLocaleString("en-US")}`;
    flash(type === "deposit" ? "DEPOSITED" : "WITHDRAWN", "#9fe870", 1.4);
    void refreshEcon();
  } else AT.note = (r && r.error) || "That didn't go through.";
  emit();
  return r;
}

// every frame (35c-step-world.js): build the kiosks once, close the screen when you walk off
export function stepAtms() {
  if (!NEWMAP) return;
  buildAtms();
  if (AT.open && (session.mode !== "foot" || Math.hypot(player.pos.x - AT.open.x, player.pos.z - AT.open.z) > ATM_LIVE.closeR)) closeAtm();
}

// the screen (browser only; never in the headless checks): a React root of its own over the game
let hudOn = false;
export function mountAtmHud() {
  if (hudOn || globalThis.__DD_HEADLESS || typeof document === "undefined" || !document.body) return;
  hudOn = true;
  import("../ui/AtmScreen.jsx").then((m) => m.mountAtmScreen()).catch(() => { hudOn = false; });
}
