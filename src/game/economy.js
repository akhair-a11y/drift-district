/*
  Online plan 33.2: the one client money module.

  Signed-in players: Cash and Bank live on the server (worker/money.js). This module only mirrors them: it reads
  /api/wallet on sign-in, every ~30 s and after every money request, and tells listeners (onEcon). It never changes
  a balance itself and never sends an amount: a prize is asked for by kind and run id (requestPrize), and the server
  decides whether and how much to pay (worker/prizes.js).
  Guests: nothing here runs and no request is made. The old local wallet (localStorage dd_money, 38-wrestling.js
  addMoney / wallet) works exactly as before.
  Cheat mode (iamgod): no prize is asked for while it's on (cheats() below; 33.5 adds the server-side flag).

  econ (read it anywhere):  { on, loaded, cash, bank, last, error }
    on      true while signed in (the server's wallet is the money); false for guests
    loaded  true once the server's balances arrived
    last    the last prize paid { kind, amount } (the HUD shows "+$1,000" for a moment)
  startEconomy() once from the React shell. configureEconomy() swaps the network, clock and cheat test (check:economy).
*/
import { account, onAccount, sessionToken } from "./account.js";
import { PRIZES } from "../../worker/prizes.js";   // only to skip asking for a prize that doesn't exist; amounts stay the server's

export const ECON = { every: 30, timeoutMs: 8000 };
export const econ = { on: false, loaded: false, cash: 0, bank: 0, last: null, error: "" };

const env = {
  fetch: (...a) => globalThis.fetch(...a),
  now: () => Date.now(),
  cheats: () => false,              // set by 38-wrestling.js init() to the live iamgod flag
  notify: null,                     // (text) => on-screen note for a prize paid (38-wrestling.js wires flash)
};
export function configureEconomy(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

const subs = new Set();
// onEcon(fn): fn(copy of econ) on every change; returns the unsubscribe
export function onEcon(fn) { subs.add(fn); return () => subs.delete(fn); }
function set(next) {
  Object.assign(econ, next);
  const copy = { ...econ };
  for (const fn of subs) { try { fn(copy); } catch (e) { /* a listener's problem stays its own */ } }
}

// true when money is the server's (signed in); guests keep the local wallet
export const serverMoney = () => account.state === "signed";
export const cheatsOn = () => { try { return !!env.cheats(); } catch (e) { return false; } };

async function post(path, body) {
  let timer;
  try {
    const res = await Promise.race([
      env.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), ECON.timeoutMs); }),
    ]);
    const j = await res.json();
    return j && typeof j === "object" ? j : { ok: false, offline: true };
  } catch (e) { return { ok: false, offline: true }; } finally { clearTimeout(timer); }
}
const whole = (v) => Number.isSafeInteger(v) && v >= 0;
function take(r) {
  if (r && r.ok && whole(r.cash) && whole(r.bank)) { set({ cash: r.cash, bank: r.bank, loaded: true, error: "" }); return true; }
  return false;
}

// read the server's balances now (signed in only)
export async function refreshEcon() {
  const token = sessionToken();
  if (!serverMoney() || !token) return { ok: false, skipped: true };
  const r = await post("/api/wallet", { token });
  if (!serverMoney()) return { ok: false, skipped: true };   // signed out while we waited
  if (!take(r)) set({ error: r && r.error ? String(r.error) : "offline" });
  return r;
}

// ask the server to pay a prize: kind from worker/prizes.js PRIZES, id = this run's own id (pays once)
// resolves { ok, amount, cash, bank } | { ok: false, error } | { ok: false, skipped: "guest" | "cheats" | "bad" }
const sent = new Set();
export async function requestPrize(kind, id) {
  if (!serverMoney()) return { ok: false, skipped: "guest" };
  if (cheatsOn()) return { ok: false, skipped: "cheats" };
  if (typeof kind !== "string" || !Object.prototype.hasOwnProperty.call(PRIZES, kind) || id == null) return { ok: false, skipped: "bad" };
  id = String(id).replace(/[^A-Za-z0-9._-]/g, "").slice(0, 48);
  const key = kind + ":" + id;
  if (id.length < 4 || sent.has(key)) return { ok: false, skipped: "bad" };
  sent.add(key);
  const token = sessionToken();
  const r = await post("/api/prize", { token, kind, id });
  if (r && r.ok) {
    take(r);
    set({ last: { kind, amount: r.amount, at: env.now() } });
    if (env.notify && r.amount > 0) { try { env.notify("+$" + r.amount.toLocaleString("en-US") + " CASH"); } catch (e) { /* the HUD's problem */ } }
  } else refreshEcon();   // whatever happened, show what the server holds
  return r;
}
// a fresh run id for a prize (a run that ends once asks once)
export const prizeId = (base) => (String(base || "") + "." + env.now().toString(36) + Math.random().toString(36).slice(2, 6)).replace(/^\./, "");

export const hasPrize = (kind) => Object.prototype.hasOwnProperty.call(PRIZES, kind);
let started = false, timer = null, offAcc = null;
function follow(a) {
  if (a.state === "signed") { set({ on: true, loaded: false, error: "" }); refreshEcon(); }
  else { sent.clear(); set({ on: false, loaded: false, cash: 0, bank: 0, last: null, error: "" }); }
}
export function startEconomy() {
  if (started) return;
  started = true;
  offAcc = onAccount(follow);
  follow(account);
  timer = setInterval(() => { if (serverMoney()) refreshEcon(); }, ECON.every * 1000);
}
export function stopEconomy() { if (timer) clearInterval(timer); if (offAcc) offAcc(); timer = null; offAcc = null; started = false; }
