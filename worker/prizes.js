// Online plan 33.2: minigame and DD Arena prizes, paid by the server into Cash.
// The browser only says what it won (a kind from the table below) and a run id; the amount always comes from this
// table. A run id pays once (the ledger's UNIQUE(user, reason, source) with source "<kind>:<id>"), and a kind can't
// pay again sooner than its shortest real play time (gap, seconds, shared by kinds in the same group), nor any prize
// within MIN_GAP of the last one, nor more than DAY_CAP in 24 hours. So a payout typed in the browser console earns
// at most what playing would, and an unknown kind, a repeat id or a too-fast claim is refused.
// Cheat mode: the client asks nothing while iamgod is on (src/game/economy.js); 33.5: the server's own cheat flag
// (worker/losses.js) makes wallets().change refuse the prize, answered here as 403 "Cheats on: no earnings."
// Plan range (PLAN.md "Money"): street race win, minigame win $1,000 - $5,000. Balance pass in stage 40.
// Minigames that became missions (37.5) aren't in this table: the mission pays them (see the note in PRIZES).
// 38.5 (src/game/missions/data/jobs.js): side jobs (taxi, ambulance, firefighter, vigilante: one prize per finished
// run, by tier, one shared "sidejob" group) and street races won against the AI rivals (by length).
import { RACE_AI_PRIZES, SIDE_PRIZES } from "../src/game/missions/data/jobs.js";
import { EVENT_PRIZES } from "../src/game/missions/daily.js";   // 38.6: street events (ev-<kind>, $300-$3,000, one shared group)

export const PRIZES = {
  // DD Arena (src/game/38-wrestling.js): win, or a small fee for showing up. A match takes 40 s or more.
  "arena-win": { amount: 1000, gap: 40, group: "arena" },
  "arena-lose": { amount: 100, gap: 40, group: "arena" },
  // activity wins (src/game/activity.js, one prize per won run). gap = lobby + countdown + the quickest real win
  drag: { amount: 1000, gap: 30 },
  sumo: { amount: 1500, gap: 30 },
  range: { amount: 1000, gap: 50 },
  "heli-skyline": { amount: 2000, gap: 60 },
  "heli-hop": { amount: 2000, gap: 60 },
  "heli-ringroad": { amount: 2000, gap: 60 },
  obstacle: { amount: 2000, gap: 60 },
  tankbattle: { amount: 2500, gap: 60 },
  manhunt: { amount: 2500, gap: 90 },
  pvr: { amount: 2500, gap: 90 },
  royale: { amount: 4000, gap: 90 },
  deathmatch: { amount: 4000, gap: 120 },
  vip: { amount: 3000, gap: 120 },
  zombies: { amount: 3000, gap: 150 },
  "zombies-endless": { amount: 3000, gap: 150, group: "zombies" },
  // 37.5: BOUNTY BOARD (bounty), LAST STAND (holdout; its endless mode never wins, so never paid) and the Meridian Job
  // (heist) are no longer prizes: they're real missions paid once through /api/mission/finish (worker/missions.js,
  // src/game/missions/data/existing.js), so a claim for them here is refused as an unknown prize.
  ...SIDE_PRIZES,      // 38.5: sj-<service>-<tier>, $250-$1,000 a run
  ...RACE_AI_PRIZES,   // 38.5: race-ai-1 / -3 / -5, a street race won against the AI rivals
  ...EVENT_PRIZES,     // 38.6: ev-<kind>, a street event stepped into and won (src/game/missions/street-events.js)
};
export const MIN_GAP = 20;          // seconds between any two prizes (no two games end that close)
export const DAY_CAP = 75000;       // most prize money in any 24 hours
const ID = /^[A-Za-z0-9._-]{4,48}$/;

const groupOf = (kind) => (PRIZES[kind] && PRIZES[kind].group) || kind;

// wallet: wallets(storage) from money.js; sql: the World's storage.sql; now(): ms
export function prizes(wallet, sql, now = Date.now) {
  const query = (q, ...a) => sql.exec(q, ...a).toArray();
  // { ok, amount, cash, bank } or { ok: false, error, status, wait? }. No await anywhere: the checks and the payment
  // run as one piece of the Durable Object's single thread.
  function pay(uid, kind, id) {
    const p = typeof kind === "string" && Object.prototype.hasOwnProperty.call(PRIZES, kind) ? PRIZES[kind] : null;
    if (!p) return { ok: false, error: "Unknown prize.", status: 400 };
    if (typeof id !== "string" || !ID.test(id)) return { ok: false, error: "Bad prize id.", status: 400 };
    const source = kind + ":" + id;
    wallet.balance(uid);   // opens the wallet (first access) so the ledger reads below see it
    if (query("SELECT 1 FROM ledger WHERE user_id = ? AND reason = 'prize' AND source = ?", uid, source).length)
      return { ok: false, error: "Already paid.", status: 409 };
    const t = now(), rows = query("SELECT source, at, amount FROM ledger WHERE user_id = ? AND reason = 'prize' AND at > ? ORDER BY id DESC",
      uid, t - 86400000);
    const g = groupOf(kind);
    for (const r of rows) {
      const since = (t - Number(r.at)) / 1000, k = String(r.source).split(":")[0];
      const need = groupOf(k) === g ? p.gap : MIN_GAP;
      if (since < need) return { ok: false, error: "Too soon.", wait: Math.ceil(need - since), status: 429 };
    }
    const today = rows.reduce((s, r) => s + Number(r.amount), 0);
    if (today + p.amount > DAY_CAP) return { ok: false, error: "That's all the prize money for today.", status: 429 };
    try {
      const w = wallet.change(uid, p.amount, "prize", source);
      return { ok: true, amount: p.amount, cash: w.cash, bank: w.bank };
    } catch (e) {
      if (/cheats/i.test(e.message)) return { ok: false, error: e.message + ".", cheats: true, status: 403 };   // 33.5
      return { ok: false, error: /already/i.test(e.message) ? "Already paid." : "That didn't go through.", status: 400 };
    }
  }
  return { pay };
}
