// Online plan 38.5: the browser's side of street races for cash (Race HQ, 28-race-flow.js). The server holds the money
// (worker/race-pots.js); this only asks it. It never sends an amount: the buy-in is in the pot's key (the grid id and
// one of RACE_POT.buyIns), and a finish report is who this game saw first across the line among the paid racers.
//  - buyIn(raceId, buyIn, laps): pays the organizer's buy-in from Cash when you ready up (signed in, cheats off);
//    leavePot(): your buy-in back before the start (after it you're out); startPot(): when the grid starts;
//    reportPot(rows, myTime): once the race is over (retries while the server says it's too soon), then watches the
//    pot until it's settled and says how it went.
//  - npcRacePrize(race, rows): a solo grid won against the AI rivals asks the server for its set prize once
//    (worker/prizes.js race-ai-*, by laps).
//  - Guests: nothing here makes a request (serverMoney() is false); their races are as before.
import { sessionToken } from "./account.js";
import { cheatsOn, prizeId, refreshEcon, requestPrize, serverMoney } from "./economy.js";
import { potKey, raceAiKind } from "./missions/data/jobs.js";

const env = {
  fetch: (...a) => globalThis.fetch(...a),
  sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
  note: () => {},          // (text, colour) on-screen note: 28-race-flow.js wires flash
  timeoutMs: 8000, pollMs: 3000, polls: 10,
};
export function configureRacePot(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

// the pot this browser paid into (one at a time)
export const pot = { key: null, buyIn: 0, state: null, total: 0, racers: [], me: null, winner: null, why: null, started: false, reported: false, statusAt: 0 };
function take(r) {
  if (!r || typeof r !== "object" || !r.pot) return;
  Object.assign(pot, { key: r.pot, buyIn: r.buyIn, state: r.state, total: r.total, racers: r.racers || [], me: r.me, winner: r.winner, why: r.why });
}
function clear() { Object.assign(pot, { key: null, buyIn: 0, state: null, total: 0, racers: [], me: null, winner: null, why: null, started: false, reported: false, statusAt: 0 }); }

async function post(path, body) {
  let timer;
  try {
    const res = await Promise.race([
      env.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: sessionToken(), ...body }) }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), env.timeoutMs); }),
    ]);
    const j = await res.json();
    return j && typeof j === "object" ? j : { ok: false, offline: true };
  } catch { return { ok: false, offline: true }; } finally { clearTimeout(timer); }
}
// may this browser stake money? (signed in, cheats off)
export const canStake = () => serverMoney() && !cheatsOn() && !!sessionToken();
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");

export async function buyIn(raceId, amount, laps) {
  if (!canStake() || !(amount > 0) || !raceId) return { ok: false, skipped: true };
  const key = potKey(raceId, amount);
  if (pot.key === key && pot.me === "in") return { ok: true, already: true };
  if (pot.key && pot.key !== key && pot.me === "in") await leavePot();
  const r = await post("/api/race/buyin", { pot: key, laps });
  if (r && r.ok) { clear(); take(r); }
  refreshEcon();
  return r;
}
export async function leavePot() {
  if (!pot.key || pot.me !== "in" || !serverMoney()) { clear(); return { ok: false, skipped: true }; }
  const key = pot.key;
  clear();
  const r = await post("/api/race/leave", { pot: key });
  refreshEcon();
  if (r && r.out) env.note("OUT OF THE RACE · YOUR BUY-IN STAYS IN THE POT", "#ffd38a");
  return r;
}
export async function startPot() {
  if (!pot.key || pot.me !== "in" || pot.started) return { ok: false, skipped: true };
  pot.started = true;
  const r = await post("/api/race/start", { pot: pot.key });
  take(r);
  if (r && r.refunded) { env.note("POT REFUNDED · ONLY ONE RACER PAID IN · RACING FOR FUN", "#ffd38a"); refreshEcon(); }
  else if (r && r.ok) env.note(`${usd(r.total)} POT · FIRST PAID RACER ACROSS THE LINE TAKES IT`, "#ffd34d");
  return r;
}
export async function potStatus() {
  if (!pot.key || !serverMoney()) return null;
  pot.statusAt = Date.now();
  const r = await post("/api/race/pot", { pot: pot.key });
  if (r && r.ok) take(r);
  return r;
}
// the first paid racer across the line in these results (race rows: { name, fin, out, ai }), lower case; "" if none
export function paidWinner(rows, names) {
  const paid = new Set((names || []).map((n) => String(n).toLowerCase()));
  const w = (rows || []).filter((r) => !r.ai && !r.out && r.fin > 0).sort((a, b) => a.fin - b.fin).find((r) => paid.has(String(r.name).toLowerCase()));
  return w ? String(w.name).toLowerCase() : "";
}
// once the race is over: this game's report, then wait for the pot to settle and say how it went
export async function reportPot(rows, myTime) {
  if (!pot.key || pot.me !== "in" || pot.reported || !serverMoney()) return { ok: false, skipped: true };
  pot.reported = true;
  const key = pot.key, winner = paidWinner(rows, pot.racers);
  let r = await post("/api/race/finish", { pot: key, winner, time: Number(myTime) || 0 });
  for (let i = 0; i < 4 && r && !r.ok && Number.isFinite(r.retryIn); i++) {
    await env.sleep(Math.min(60, r.retryIn) * 1000 + 250);
    r = await post("/api/race/finish", { pot: key, winner, time: Number(myTime) || 0 });
  }
  if (r && r.ok) take(r);
  for (let i = 0; i < env.polls && pot.key === key && pot.state === "started"; i++) { await env.sleep(env.pollMs); await potStatus(); }
  if (pot.key === key) {
    if (pot.state === "paid") env.note(pot.me === "won" ? `YOU WON THE POT · +${usd(pot.total)}` : `${String(pot.winner).toUpperCase()} WON THE ${usd(pot.total)} POT`, pot.me === "won" ? "#9fe870" : "#ffd38a");
    else if (pot.state === "refunded") env.note(`POT REFUNDED · ${String(pot.why || "no result").toUpperCase()}`, "#ffd38a");
  }
  refreshEcon();
  return r;
}
// a solo grid won against the AI rivals: the set prize, once ("too soon" waits the server's word and asks again)
export async function npcRacePrize(race, rows) {
  if (!serverMoney() || !race || race.prized || !(race.rivals && race.rivals.length)) return { ok: false, skipped: true };
  const first = (rows || [])[0];
  if (!first || !first.me || !(first.fin > 0) || first.out) return { ok: false, skipped: "lost" };
  race.prized = true;
  const kind = raceAiKind(race.laps || 1);
  let r = await requestPrize(kind, prizeId("race" + (race.id || "")));
  for (let i = 0; i < 3 && r && !r.ok && Number.isFinite(r.wait) && r.wait > 0 && r.wait <= 180; i++) {
    await env.sleep(r.wait * 1000 + 250);
    r = await requestPrize(kind, prizeId("race" + (race.id || "")));
  }
  return r;
}
export const potForget = clear;
