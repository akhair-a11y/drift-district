/*
  Online plan 31.4: the signed-in player's save, kept on the server (worker/saves.js). Guests save nothing here.

  - On sign-in the save is loaded and applied: health, armour, weapons carried, look and settings. Position, wanted
    level and age then decide where you appear (32.3, resume.js); a new account starts at the normal spawn.
  - While signed in: a save every 30 s (only when something changed), and a closing save when the page is hidden
    or closed (sendBeacon, so it survives the tab closing). The server also refuses saves closer than 5 s apart.
  - Settings carry over from this browser for a new account (nothing else is imported: PLAN.md decisions).
  startSaves() once from the React shell; configure() swaps the network for the headless check (check:save).
*/
import { boot, ui } from "./ctx.js";
import { account, beforeSignOut, onAccount, sessionToken } from "./account.js";
import { player, session } from "./05-player.js";
import { car } from "./04-vehicles.js";
import { WEAPONS, pl } from "./18-combat-core.js";
import { law } from "./11-wanted.js";
import { applySpawn } from "./resume.js";   // 32.3: where you appear
import { setOwnedGuns, setStoredGuns } from "./guns-owned.js";   // 36.1: owned guns, from the server (36.3: and in lockers)

export const SAVES = { every: 30, timeoutMs: 8000 };
const env = {
  fetch: (...a) => globalThis.fetch(...a),
  beacon: (url, body) => { try { return !!(globalThis.navigator && navigator.sendBeacon && navigator.sendBeacon(url, body)); } catch (e) { return false; } },
  now: () => Date.now(),
};
export function configureSaves(o = {}) { Object.assign(env, o); }
export const saveState = { loaded: false, last: "", sent: 0, applied: null, lastAt: 0 };

const r1 = (v) => Math.round(v * 10) / 10;
// what we save, from the running game
export function gatherSave() {
  const drive = session && session.mode === "drive" && car;
  const src = drive ? car : player;
  const weapons = {};
  if (pl && pl.inv && WEAPONS) for (const w of WEAPONS) { const iv = pl.inv[w.id]; if (iv && iv.owned && w.id !== "fists") weapons[w.id] = [iv.mag | 0, iv.res | 0]; }
  const d = {
    pos: src && src.pos ? { x: r1(src.pos.x), y: r1(src.pos.y), z: r1(src.pos.z), h: Math.round((src.heading || 0) * 100) / 100 } : undefined,
    mode: drive ? "drive" : "foot",
    out: true,
    hp: pl ? Math.round(pl.hp) : 100, armor: pl ? Math.round(pl.armor) : 0,
    stars: law ? law.stars | 0 : 0,
    weapons,
  };
  if (ui.lookRef && ui.lookRef.current) d.look = ui.lookRef.current;
  if (ui.cfgRef && ui.cfgRef.current) d.cfg = ui.cfgRef.current;
  return d;
}
// put a loaded save into the running game
export function applySave(s, tries = 0) {
  if (!s || typeof s !== "object") return;
  if (!pl && tries < 40) { setTimeout(() => applySave(s, tries + 1), 250); return; }   // the game is still starting
  saveState.applied = s;
  if (pl) {
    if (typeof s.hp === "number" && s.hp > 0) pl.hp = Math.min(100, s.hp);
    if (typeof s.armor === "number") pl.armor = Math.min(100, Math.max(0, s.armor));
    if (s.weapons && pl.inv) for (const [id, v] of Object.entries(s.weapons)) { const iv = pl.inv[id]; if (iv && Array.isArray(v)) { iv.owned = true; iv.mag = v[0] | 0; iv.res = v[1] | 0; } }
  }
  if (s.cfg && typeof s.cfg === "object" && ui.setCfg) ui.setCfg((c) => ({ ...c, ...s.cfg }));
  if (s.look && typeof s.look === "object" && ui.setLook) ui.setLook((l) => ({ ...l, ...s.look }));
}

async function post(path, body) {
  let timer;
  try {
    const res = await Promise.race([
      env.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), SAVES.timeoutMs); }),
    ]);
    return await res.json();
  } catch (e) { return { ok: false, offline: true }; } finally { clearTimeout(timer); }
}

// 32.3: once the world is built, put the player where the rejoin rules say (resume.js); the server's clock decides age
function placeOnLoad(save, now, tries = 0) {
  if (!boot.ready && tries < 240) { setTimeout(() => placeOnLoad(save, now + 250, tries + 1), 250); return; }
  if (save) applySpawn(save, now);
}
export async function loadSave() {
  const token = sessionToken();
  if (!token) return null;
  const r = await post("/api/load", { token });
  if (!r || !r.ok) return null;
  saveState.loaded = true;
  if (Array.isArray(r.stored)) setStoredGuns(r.stored);   // 36.3: guns in your lockers (before the owned list's listeners run)
  if (Array.isArray(r.guns)) setOwnedGuns(r.guns);   // 36.1: the guns you own (the server already left others out of the save)
  if (r.save) applySave(r.save);
  placeOnLoad(r.save || null, typeof r.now === "number" ? r.now : env.now());
  return r.save || null;
}
// a save now (skipped when nothing changed since the last one, unless final)
export async function saveNow(final = false, noBeacon = false) {
  const token = sessionToken();
  if (!token || !saveState.loaded) return { ok: false, skipped: true };
  const data = gatherSave(), text = JSON.stringify(data);
  if (!final && text === saveState.last) return { ok: true, same: true };
  if (final && !noBeacon && env.beacon("/api/save", JSON.stringify({ token, data, final: true }))) { saveState.last = text; saveState.sent++; return { ok: true, beacon: true }; }
  const r = await post("/api/save", { token, data, final });
  if (r && r.ok) { saveState.last = text; saveState.sent++; saveState.lastAt = env.now(); }
  return r;
}

let started = false, timer = null;
export function startSaves() {
  if (started) return;
  started = true;
  onAccount((a) => {
    if (a.state === "signed") { saveState.loaded = false; saveState.last = ""; loadSave(); }
    else saveState.loaded = false;
  });
  if (account.state === "signed") loadSave();
  beforeSignOut(() => saveNow(true, true));
  timer = setInterval(() => { if (account.state === "signed") saveNow(false); }, SAVES.every * 1000);
  if (globalThis.addEventListener) {
    globalThis.addEventListener("pagehide", () => { if (account.state === "signed") saveNow(true); });
    if (globalThis.document) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && account.state === "signed") saveNow(true); });
  }
}
export function stopSaves() { if (timer) clearInterval(timer); timer = null; started = false; }
