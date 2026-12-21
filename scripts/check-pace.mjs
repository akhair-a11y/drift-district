// Online plan 40.5 (npm run check:pace): balance, the tutorial and the stats screen.
//  - Pace: a headless economy simulation of fresh signed-in accounts, each playing a realistic mix (side jobs, Rep 1
//    jobs and the bigger ones they open, minigame and race prizes, street events, a car sold to the chop shop, the
//    day's challenges; a pistol, ammo, armour, clothes and repairs bought; one death or one arrest; a few failed jobs)
//    through the real server code (worker-harness: the World Durable Object, /api/mission/start + finish with plausible
//    loot within each job's limits, /api/prize, /api/buy, /api/loss, /api/home/buy) with realistic play times on a fake
//    clock. Targets (PLAN.md "Money": starter apartment fast, mansion in about 20-30 hours; stage 40.5: within an hour):
//    the $40,000 starter apartment (the cheapest buyable home) is affordable in 55-90 minutes for the median account (most
//    accounts within 90 minutes, none in under 40 or over 120), a guarded house takes hours (3+), the mansion 18-32 hours.
//    The purchase itself goes through /api/home/buy (the server says it's affordable, not this script).
//  - Stats: /api/stats matches the database (jobs, earned this week and in all, the biggest payout, homes, cars, guns,
//    reputation, deaths, arrests), a new week starts at 0, guests get 401; the screen and the MENU > ONLINE row render.
//  - Tutorial: shown once per account (another account gets its own; a reload carries on; an account with jobs done is
//    just marked as seen), queued behind the objective title and end cards (never over them), guests see nothing.
//  - 4 players, one simulated hour: one booted game (signed in, the tutorial and the objective tracker running, crew jobs
//    through the mission engine) and three more accounts against the same World: no console errors, every ledger adds up.
// Exit code 1 on any failure.   npm run check:pace   (node scripts/check-pace.mjs --report prints every run)
import { makeWorld } from "./worker-harness.mjs";
import { allMissions, missionById, CONTACT_IDS } from "../src/game/missions/catalogue.js";
import { PROPERTIES, PROPERTY } from "../src/game/property-data.js";
import { EARNER_REASONS, weekStart, WEEK_MS } from "../worker/leaderboards.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const REPORT = process.argv.includes("--report");

// ---------------------------------------------------------------- the targets (docs/handoff/pace.md)
export const PACE = {
  seeds: 24,                  // short runs (fresh accounts), seeds 1..24
  aptMedian: [55, 90],        // minutes of play until the $40,000 starter apartment is bought, the median account (PLAN: "about 1-2 hours"; the owner kept $40,000 on Dec 21)
  aptMostBy: 90,              // at least half the accounts within 90 minutes
  aptFastest: 40,             // nobody sooner than this (not much faster)
  aptSlowest: 120,            // nobody slower than this
  houseHours: [3, 8],         // the first guarded house ($150,000), hours of play (3 hours a day)
  mansionHours: [18, 32],     // the landmark mansion ($1,500,000) after the apartment and a house (PLAN: about 20-30)
};
const STARTER = PROPERTIES.filter((p) => p.kind === "apartment").sort((a, b) => a.price - b.price)[0];

// ---------------------------------------------------------------- the simulated player
const rngOf = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// kinds of play: w = how often a player picks it (when something of it is ready), run = seconds the job itself takes,
// travel = seconds getting to its start. Jobs come from the catalogue by id prefix; only solo-able jobs (a solo player).
export const CATS = {
  side: { w: 14, kind: "side", run: [120, 220] },                                                   // taxi, ambulance, fire, vigilante
  holdup: { w: 14, pre: ["hold-"], run: [70, 140], travel: [40, 100], combat: true },
  house: { w: 16, pre: ["rob-"], run: [200, 330], travel: [60, 120], combat: true },
  courier: { w: 8, pre: ["courier-"], run: [150, 260], travel: [40, 100], drive: true },
  gang: { w: 8, pre: ["turf-", "lab-"], run: [240, 400], travel: [60, 120], combat: true },
  getaway: { w: 5, pre: ["getaway-"], run: [200, 320], travel: [40, 100], drive: true },
  board: { w: 6, ids: ["bounty-board", "last-stand", "meridian-job"], run: [300, 500], travel: [40, 100], combat: true },
  export: { w: 5, pre: ["export-"], run: [200, 330], travel: [40, 100], drive: true },
  contract: { w: 6, pre: ["hit-"], run: [240, 400], travel: [40, 100], combat: true },
  big: { w: 6, pre: ["cargo-", "smuggle-", "hostage-", "jewel-", "bank-"], run: [360, 560], travel: [60, 120], combat: true },
  minigame: { w: 6, kind: "mg", run: [150, 270] },                                                   // won 65% of the time
  race: { w: 4, kind: "race", run: [200, 380] },                                                     // won 55% of the time
  chop: { w: 2, kind: "chop", run: [150, 220] },
};
// which kinds of play move each daily challenge (src/game/missions/daily.js DAILY): a player follows the board's "Today"
const DAILY_CATS = { holdups: ["holdup"], "export-clean": ["export"], "race-win": ["race"], "house-any": ["house"], "house-mid-night": ["house"],
  "house-high": ["house"], "side-jobs": ["side"], "gang-job": ["gang"], courier: ["courier"], bounty: ["board"], contract: ["contract"],
  getaway: ["getaway"], "any-3": ["holdup", "house", "courier", "gang", "getaway", "board", "export", "contract", "big"] };
const MG = ["drag", "sumo", "range", "heli-skyline", "obstacle", "tankbattle"];
const SIDE = ["taxi", "ambulance", "fire", "vigilante"];

// one account from sign-up: plays `hours` (in sessions of `session` hours a day), buys the homes in `plan` as soon as it
// can (the first at its price, the next ones with $20,000 to spare). marks: minutes of play at each purchase.
export async function simulate({ seed = 1, hours = 1, session = 3, stopAtEnd = true, plan = [STARTER.id], log = false, W = null, name = null, t0 = 1_800_000_000_000 + 9 * 3600e3 } = {}) {
  const R = rngOf(seed), rr = (a, b) => a + R() * (b - a), pick = (a) => a[Math.floor(R() * a.length)];
  W = W || await makeWorld({ t: t0 });
  const { call, clock, db } = W;
  name = name || "Pace_" + seed;
  const su = await call("/api/signup", { name, password: "long enough 9" });
  if (!su || !su.ok) throw new Error("sign up " + name + ": " + JSON.stringify(su));
  const tok = su.token, uid = db.prepare("SELECT id FROM users WHERE name = ?").get(name).id;
  W.world.wallet.balance(uid);
  const out = { seed, name, tok, uid, W, marks: {}, played: 0, jobs: 0, fails: 0, deaths: 0, arrests: 0, prizes: 0, spent: 0, bought: [] };
  let n = 0;
  const bal = () => db.prepare("SELECT cash, bank FROM wallets WHERE user_id = ?").get(uid);
  const total = () => { const b = bal(); return b.cash + b.bank; };
  const adv = (s) => { clock.t += Math.round(s * 1000); out.played += s; };
  const id = () => `p${seed}x${++n}t${clock.t}`.slice(0, 40);
  const buy = async (kind, item, qty) => { const r = await call("/api/buy", { token: tok, kind, item, qty, id: id() }); if (r && r.ok) out.spent += r.price; return r; };
  const L = (m) => { if (log) console.log(`  ${(out.played / 60).toFixed(1).padStart(6)}m $${String(total()).padStart(8)} ${m}`); };
  // what this player does besides jobs (decided once): clothes, armour; one death or one arrest somewhere in 15-40 min
  const wantClothes = R() < 0.5, wantArmour = R() < 0.5;
  const lossKind = R() < 0.5 ? "death" : "arrest", lossAt = rr(15, 40) * 60;
  let lossDone = false, pistol = false, armour = false, clothes = false, combatN = 0, sess = 0;
  const targets = plan.map((x) => PROPERTY[x]);
  let tIdx = 0;
  adv(60);   // the tutorial's cards and a look around
  while (out.played < hours * 3600) {
    const day = Math.floor(out.played / (session * 3600));
    if (day > sess) {   // the next day's session: the rest of the day passes; a guarded home's vault is emptied
      sess = day; clock.t += (24 - session) * 3600e3;
      for (const h of out.bought) if (PROPERTY[h].kind !== "apartment") {
        const v = await call("/api/vault/move", { token: tok, id: h, move: { kind: "cash", dir: "out", amount: "all" } });
        if (v && v.ok && v.moved) L(`vault income out $${v.moved}`);
      }
    }
    const tot = total();
    if (!pistol && tot >= 2000) { const r = await buy("weapon", "pistol"); if (r.ok) { pistol = true; await buy("ammo", "pistol", 2); adv(60); L("bought a pistol and 2 boxes"); } }
    if (wantArmour && !armour && tot >= 5000) { const r = await buy("armour", "vest"); if (r.ok) { armour = true; L("armour"); } }
    if (wantClothes && !clothes && tot >= 6000) { await buy("clothes", "top:hoodie"); await buy("clothes", "bottom:joggers"); clothes = true; adv(90); L("clothes"); }
    while (tIdx < targets.length && total() >= targets[tIdx].price + (tIdx ? 20000 : 0)) {
      const p = targets[tIdx];
      const r = await call("/api/home/buy", { token: tok, id: p.id });
      if (!r || !r.ok) throw new Error(`${name}: the server refused ${p.id} with ${total()}: ${JSON.stringify(r)}`);
      out.marks[p.id] = +(out.played / 60).toFixed(1); out.bought.push(p.id); tIdx++;
      L(`BOUGHT ${p.name} for $${p.price.toLocaleString("en-US")}`);
    }
    if (tIdx >= targets.length && stopAtEnd) break;
    if (bal().cash > 8000 && R() < 0.5) { await call("/api/bank", { token: tok, type: "deposit", amount: bal().cash - 1500 }); adv(30); L("banked at an ATM"); }
    // what next: the kinds of play with something ready, the day's open challenges three times as likely
    const st = await call("/api/mission/status", { token: tok });
    const ready = new Set(st.missions.filter((m) => m.status === "ready").map((m) => m.id));
    const jobsOf = (c) => allMissions().filter((d) => !d.test && ready.has(d.id) && d.crew.min <= 1 && !d.heist && !d.requires && (c.ids ? c.ids.includes(d.id) : c.pre && c.pre.some((p) => d.id.startsWith(p))));
    const opts = Object.entries(CATS).filter(([, c]) => (!c.pre && !c.ids) || jobsOf(c).length);
    const todo = new Set(((st.daily && st.daily.list) || []).filter((x) => !x.done).map((x) => x.id));
    const wOf = ([cn, c]) => c.w * (Object.entries(DAILY_CATS).some(([d, cs]) => todo.has(d) && cs.includes(cn)) ? 3 : 1);
    let x = R() * opts.reduce((s, o) => s + wOf(o), 0), cat = opts[0];
    for (const o of opts) { x -= wOf(o); if (x <= 0) { cat = o; break; } }
    const [cn, c] = cat;
    const travel = c.travel ? rr(...c.travel) : 30, run = rr(...c.run);
    const forceLoss = !lossDone && out.played >= lossAt && (lossKind === "death" ? c.combat : c.combat || c.drive);
    if (!c.pre && !c.ids) {   // prizes and the chop shop
      adv(travel + run);
      if (c.kind === "chop") {
        const model = R() < 0.6 ? "sedan" : pick(["van", "taxi", "pickup", "suv"]);
        const r = await call("/api/car/chop", { token: tok, car: { key: "k" + id(), model, col: 1, mods: {}, damage: Math.floor(rr(5, 35)), wanted: 0, flags: { street: true } } });
        L(`chop shop: ${model} ${r.ok ? "$" + r.paid : r.error}`);
      } else {
        let kind = null;
        if (c.kind === "side") { const tr = R(); kind = `sj-${pick(SIDE)}-${tr < 0.4 ? 1 : tr < 0.8 ? 2 : 3}`; }
        else if (c.kind === "mg") kind = R() < 0.65 ? pick(MG) : null;
        else kind = R() < 0.55 ? (run > 300 ? "race-ai-3" : "race-ai-1") : null;
        if (kind) { const r = await call("/api/prize", { token: tok, kind, id: id() }); if (r.ok) out.prizes++; L(`${kind} ${r.ok ? "$" + r.amount : r.error}`); }
        else L(`${cn}: lost`);
        if (c.kind === "race" && R() < 0.4) await buy("repair", "car", Math.floor(rr(10, 40)));
      }
    } else {
      const jobs = jobsOf(c).sort((a, b) => b.payout.max - a.payout.max);
      const d = R() < 0.6 ? jobs[0] : pick(jobs);   // mostly the best-paying one that's ready
      adv(travel);
      const s = await call("/api/mission/start", { token: tok, id: d.id });
      if (!s.ok) { L(`start ${d.id}: ${s.error}`); adv(20); continue; }
      if (forceLoss || R() < (c.combat ? 0.1 : 0.07)) {   // the job goes wrong: part of it played, no pay
        adv(run * rr(0.4, 0.8));
        await call("/api/mission/fail", { token: tok, mtoken: s.mtoken });
        out.fails++;
        if (forceLoss) {
          lossDone = true;
          const r = lossKind === "death" ? await call("/api/loss", { token: tok, kind: "death", id: id(), hand: pistol ? "pistol" : undefined })
            : await call("/api/loss", { token: tok, kind: "arrest", id: id(), guns: pistol ? ["pistol"] : [] });
          if (r.revoked && r.revoked.includes("pistol")) pistol = false;   // dropped (death) or taken (arrest): bought again
          out[lossKind === "death" ? "deaths" : "arrests"]++;
          L(`${lossKind === "death" ? "WASTED" : "BUSTED"} on ${d.id}: -$${r.lost}`); adv(45);
        } else L(`failed ${d.id}`);
        continue;
      }
      adv(Math.max(run, d.limits.minTime + 2));
      let loot = Math.round(d.limits.maxLoot * rr(0.35, 0.85));
      if (d.lootStep) loot = Math.floor(loot / d.lootStep) * d.lootStep;
      const flags = [];
      if (d.bonuses.scouted && R() < 0.35) flags.push("scouted");
      if (d.bonuses.night && R() < 0.25) flags.push("night");
      for (const f of ["melee", "car", "quiet"]) if (d.bonuses[f] && R() < 0.4) flags.push(f);
      const r = await call("/api/mission/finish", { token: tok, mtoken: s.mtoken, result: { loot, flags, cheats: false, time: run } });
      if (!r.ok) throw new Error(`${name}: ${d.id} finish refused: ${JSON.stringify(r)}`);
      out.jobs++;
      L(`${d.id} $${r.total}`);
      if (c.combat && ++combatN % 2 === 0 && pistol) await buy("ammo", "pistol", 1);
      if (c.drive && R() < 0.4) await buy("repair", "car", Math.floor(rr(10, 45)));
    }
    if (R() < 0.12) {   // a street event on the way
      adv(rr(60, 120));
      const k = pick(["ev-mugging", "ev-carjack", "ev-chase", "ev-shootout"]);
      const r = await call("/api/prize", { token: tok, kind: k, id: id() });
      if (r.ok) out.prizes++;
      L(`${k} ${r.ok ? "$" + r.amount : r.error}`);
    }
    const dl = await call("/api/mission/daily", { token: tok });   // the board pays finished challenges
    if (dl && dl.list) for (const x of dl.list) if (x.paidNow) L(`daily ${x.id} $${x.reward}`);
  }
  return out;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// ---------------------------------------------------------------- 1. pace
let STATS_RUN = null;
await guard("pace: the first hour", async () => {
  expect(STARTER && STARTER.kind === "apartment" && PROPERTIES.filter((p) => p.kind === "apartment").every((p) => p.price >= STARTER.price),
    `the starter apartment is ${STARTER.name}, $${STARTER.price.toLocaleString("en-US")} (the cheapest buyable home)`);
  const mins = [];
  for (let s = 1; s <= PACE.seeds; s++) {
    const r = await simulate({ seed: s, hours: 2, log: REPORT && s === 1 });
    const m = r.marks[STARTER.id] ?? 999;
    mins.push(m);
    if (REPORT) console.log(`  seed ${s}: ${m} min, ${r.jobs} jobs, ${r.fails} failed, ${r.prizes} prizes, spent $${r.spent}, ${r.deaths} death(s), ${r.arrests} arrest(s)`);
  }
  const med = median(mins), within = mins.filter((m) => m <= PACE.aptMostBy).length;
  expect(med >= PACE.aptMedian[0] && med <= PACE.aptMedian[1], `the median fresh account buys the starter apartment after ${med} minutes of play (target ${PACE.aptMedian.join("-")})`, [...mins].sort((a, b) => a - b));
  expect(within * 2 >= mins.length, `${within} of ${mins.length} accounts afford it within ${PACE.aptMostBy} minutes`, mins);
  expect(Math.min(...mins) >= PACE.aptFastest && Math.max(...mins) <= PACE.aptSlowest, `fastest ${Math.min(...mins)} min, slowest ${Math.max(...mins)} min (not under ${PACE.aptFastest}, not over ${PACE.aptSlowest})`);
  // the run the stats are checked on: one hour of seed 1, apartment bought on the way
  STATS_RUN = await simulate({ seed: 1, hours: 1, stopAtEnd: false });
  expect(STATS_RUN.bought.includes(STARTER.id) || mins[0] > 60, "seed 1 plays its hour (and buys the apartment if it can)", STATS_RUN.marks);
});

await guard("pace: the higher tiers", async () => {
  const plan = [STARTER.id, "house-orchard", "mansion-vista"];
  for (const seed of [1, 2]) {
    const r = await simulate({ seed, hours: 60, stopAtEnd: true, plan });
    const h = (id) => (r.marks[id] != null ? +(r.marks[id] / 60).toFixed(1) : null);
    if (REPORT) console.log(`  long seed ${seed}: apartment ${h(STARTER.id)} h, house ${h("house-orchard")} h, mansion ${h("mansion-vista")} h (${r.jobs} jobs)`);
    expect(h("house-orchard") >= PACE.houseHours[0] && h("house-orchard") <= PACE.houseHours[1], `seed ${seed}: the first guarded house ($150,000) after ${h("house-orchard")} hours of play (target ${PACE.houseHours.join("-")})`);
    expect(h("mansion-vista") >= PACE.mansionHours[0] && h("mansion-vista") <= PACE.mansionHours[1], `seed ${seed}: the mansion ($1,500,000) after ${h("mansion-vista")} hours (target ${PACE.mansionHours.join("-")}; PLAN: about 20-30)`);
  }
});

// the chop shop fast path (docs/handoff/pace.md): a player who only steals and chops street cars, one every 2 minutes
// for 25 minutes, gets at most 4 sales a day (4 minutes apart) at 10-20% of the value, and it's an earning: the Earners
// board and the stats count it, and the cheat flag pays nothing for it (check:register)
await guard("pace: the chop shop fast path", async () => {
  const W = await makeWorld({ t: 1_800_000_000_000 + 9 * 3600e3 }), { call, clock, db } = W;
  const su = await call("/api/signup", { name: "Pace_Chop", password: "long enough 9" });
  const uid = db.prepare("SELECT id FROM users WHERE name = ?").get("Pace_Chop").id;
  let sold = 0, got = 0, k = 0;
  for (let t = 0; t < 25 * 60; t += 120) {
    const r = await call("/api/car/chop", { token: su.token, car: { key: "chopfast" + String(++k).padStart(3, "0"), model: "suv", col: 1, mods: {}, damage: 0, wanted: 0, flags: { street: true } } });
    if (r.ok) { sold++; got += r.paid; }
    clock.t += 120 * 1000;
  }
  const most = 4 * Math.round(28000 * 0.2);
  if (REPORT) console.log(`  chop-only, 25 min: ${sold} sales, $${got}`);
  expect(sold === 4 && got > 0 && got <= most, `chop-only for 25 minutes: ${sold} sales, $${got.toLocaleString("en-US")} (at most 4 a day, 10-20% of an SUV's $28,000: <= $${most.toLocaleString("en-US")})`);
  const rows = db.prepare("SELECT reason, source, amount FROM ledger WHERE user_id = ? AND source LIKE 'chop:%'").all(uid);
  expect(rows.length === 4 && rows.every((x) => x.reason === "carsale" && EARNER_REASONS.includes(x.reason)), "each chop sale is a carsale earning in the ledger", rows);
  const st = await call("/api/stats", { token: su.token });
  expect(st && st.ok && st.earned.total === got && st.biggest && st.biggest.what === "Chop shop", `the stats count it: earned $${st && st.earned.total}, biggest "${st && st.biggest && st.biggest.what}"`, st && st.earned);
});

// ---------------------------------------------------------------- 2. stats
async function statsMatch(r, label) {
  const { W, uid, tok } = r, { db, call } = W;
  const s = await call("/api/stats", { token: tok });
  if (!s || !s.ok) { fail(`${label}: /api/stats answered ${JSON.stringify(s)}`); return null; }
  const rows = db.prepare("SELECT reason, source, amount, at FROM ledger WHERE user_id = ?").all(uid);
  const earn = rows.filter((x) => EARNER_REASONS.includes(x.reason) && x.amount > 0);
  const wk = weekStart(W.clock.t);
  const jobsDone = db.prepare("SELECT m.result FROM missions m JOIN mission_members k ON k.ref = m.ref WHERE k.user_id = ? AND k.status IN ('leader', 'accepted') AND m.state = 'done'").all(uid)
    .filter((x) => { try { return !JSON.parse(x.result).cheats; } catch { return false; } }).length;   // a cheated job paid nothing and isn't a job done
  const top = earn.reduce((b, x) => (!b || x.amount > b.amount ? x : b), null);
  const homes = db.prepare("SELECT prop_id FROM owned_properties WHERE user_id = ?").all(uid).map((x) => x.prop_id).filter((x) => x !== "motel").sort();
  const guns = db.prepare("SELECT weapon FROM owned_weapons WHERE user_id = ? ORDER BY weapon").all(uid).map((x) => x.weapon);
  const cars = db.prepare("SELECT COUNT(*) AS n FROM vehicles WHERE owner = ? AND status = 'registered'").all(uid)[0].n;
  const st = await call("/api/mission/status", { token: tok });
  const deaths = new Set(db.prepare("SELECT event_id FROM weapon_losses WHERE user_id = ? AND kind = 'death'").all(uid).map((x) => x.event_id)).size;
  const arrests = new Set(db.prepare("SELECT event_id FROM weapon_losses WHERE user_id = ? AND kind = 'arrest'").all(uid).map((x) => x.event_id)).size;
  expect(s.jobs === jobsDone && (r.jobs == null || s.jobs === r.jobs), `${label}: jobs done ${s.jobs} (the database: ${jobsDone})`);
  expect(s.earned.total === earn.reduce((a, x) => a + x.amount, 0) && s.earned.week === earn.filter((x) => x.at >= wk).reduce((a, x) => a + x.amount, 0),
    `${label}: earned $${s.earned.total} in all, $${s.earned.week} this week (job pay and prizes in the ledger)`);
  expect(top ? s.biggest && s.biggest.amount === top.amount && typeof s.biggest.what === "string" && s.biggest.what.length > 1 : s.biggest === null,
    `${label}: biggest payout ${s.biggest ? "$" + s.biggest.amount + " (" + s.biggest.what + ")" : "none"}`);
  expect(JSON.stringify(s.homes.map((h) => h.id).sort()) === JSON.stringify(homes) && JSON.stringify(s.guns) === JSON.stringify(guns) && s.cars + s.craft === cars,
    `${label}: homes ${JSON.stringify(homes)}, guns ${JSON.stringify(guns)}, ${cars} registered vehicle(s)`);
  expect(CONTACT_IDS.every((c) => s.rep[c] && s.rep[c].level === st.rep[c].level && s.rep[c].xp === st.rep[c].xp), `${label}: reputation with all six contacts as the job board has it`);
  expect(s.deaths === deaths && s.arrests === arrests && (r.deaths == null || (s.deaths === r.deaths && s.arrests === r.arrests)), `${label}: ${s.deaths} death(s), ${s.arrests} arrest(s) (as reported)`);
  return s;
}

await guard("stats: /api/stats", async () => {
  const r = STATS_RUN;
  const s = await statsMatch(r, "after an hour of play");
  if (!s) return;
  expect(s.jobs > 0 && s.earned.total > 0 && s.earned.week === s.earned.total, "a fresh account's first hour: everything it earned is this week's");
  const { W } = r, { call, raw, clock, db } = W;
  // a registered car shows; a new week starts at 0 while the total stays
  const reg = await call("/api/car/register", { token: r.tok, car: { key: "statscar01", model: "sedan", col: 1, mods: {}, damage: 5, wanted: 0, flags: { street: true } } });
  const after = await call("/api/stats", { token: r.tok });
  expect(reg.ok && after.cars === s.cars + 1, "registering a car adds one to cars", reg);
  clock.t = weekStart(clock.t) + WEEK_MS + 3600e3;
  const next = await call("/api/stats", { token: r.tok });
  expect(next.ok && next.earned.week === 0 && next.earned.total === after.earned.total && next.weekStart === weekStart(clock.t), "the next Monday (Arizona): earned this week is back to 0, in all unchanged");
  // a cheated job and a death that cost nothing still count right: jobs don't count the cheated one, deaths count both
  W.world.missions.allowTest = true;
  const j = await call("/api/mission/start", { token: r.tok, id: "courier-test" });
  clock.t += 20000;
  await call("/api/mission/finish", { token: r.tok, mtoken: j.mtoken, result: { loot: 0, cheats: true } });
  const cashNow = db.prepare("SELECT cash FROM wallets WHERE user_id = ?").get(r.uid).cash;
  if (cashNow > 0) await call("/api/bank", { token: r.tok, type: "deposit", amount: cashNow });   // no Cash on you: the next death costs nothing
  const z = await call("/api/loss", { token: r.tok, kind: "death", id: "statsdeath01" });
  const again = await call("/api/loss", { token: r.tok, kind: "death", id: "statsdeath01" });
  const s2 = await statsMatch({ ...r, jobs: null, deaths: null }, "after a cheated job and a free death");
  expect(s2 && s2.jobs === next.jobs && s2.deaths === next.deaths + 1 && z.ok && z.lost === 0 && again.ok && again.lost === 0, "the cheated job isn't a job done; the free death counts once", { s2: s2 && [s2.jobs, s2.deaths], next: [next.jobs, next.deaths], z });
  const guest = await raw("/api/stats", {});
  expect(guest.status === 401 && guest.json && !guest.json.ok, "no token: 401, nothing read");
});

await guard("stats: the screen", async () => {
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const { StatsScreen } = await vite.ssrLoadModule("/src/ui/StatsScreen.jsx");
    const { OnlinePanel } = await vite.ssrLoadModule("/src/ui/OnlinePanel.jsx");
    const data = await STATS_RUN.W.call("/api/stats", { token: STATS_RUN.tok });
    const html = renderToString(React.createElement(StatsScreen, { data, signed: true }));
    const money = (n) => "$" + n.toLocaleString("en-US");
    expect(/data-stats="1"/.test(html) && html.includes(money(data.earned.total)) && html.includes(String(data.jobs)) && (html.match(/data-rep=/g) || []).length === 6 && (!data.biggest || html.includes(money(data.biggest.amount))),
      "the stats screen shows the server's numbers (jobs, earned, biggest payout) and a reputation row per contact");
    const guest = renderToString(React.createElement(StatsScreen, { signed: false }));
    expect(/data-stats="guest"/.test(guest) && /Sign in/.test(guest), "guests: a note to sign in");
    const props = (n, extra) => ({ net: n, api: { current: {} }, name: "Ana", setName() {}, head: {}, btn: () => ({}), ...extra });
    const closed = renderToString(React.createElement(OnlinePanel, props({ state: "off", peers: new Map() }, { initialRooms: [] })));
    const open = renderToString(React.createElement(OnlinePanel, props({ state: "off", peers: new Map() }, { initialRooms: [], statsOpen: true })));
    expect(/STATS/.test(closed) && /data-stats-toggle="0"/.test(closed) && /data-stats-toggle="1"/.test(open) && /data-stats=/.test(open), "MENU > ONLINE has a STATS row (closed until opened; opens the screen)");
  } finally { await vite.close(); }
});

// ---------------------------------------------------------------- 3. tutorial (the controller)
const TU = await import("../src/game/tutorial.js");
const memStore = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
await guard("tutorial: once per account, behind the objective cards", async () => {
  const { TIPS, createTutorial, FIRST_DELAY, GAP, NEW_JOBS } = TU;
  expect(TIPS.length === 6 && TIPS[0].kind === "phone" && ["money", "board", "checklist", "plates", "homes"].every((id) => TIPS.some((t) => t.id === id && t.kind === "tip")),
    "a 'how to make money' phone message and five tips: money, the job board (O), the checklist, Clean Plates, homes");
  expect(TIPS.find((t) => t.id === "homes").text.includes("$" + STARTER.price.toLocaleString("en-US")) && /O/.test(TIPS.find((t) => t.id === "board").title), "the homes tip names the starter price; the board tip names O");
  const store = memStore();
  let cards = false, blocked = false, asks = 0, jobs = 0;
  const T1 = createTutorial({ storage: store, cardsUp: () => cards, blocked: () => blocked, stats: async () => { asks++; return { ok: true, jobs }; } });
  const run = (sec, dt = 0.25) => { for (let t = 0; t < sec; t += dt) T1.tick(dt); };
  let b = await T1.begin("Ann");
  expect(b.ok && b.queued === 6 && asks === 1 && !T1.state().cur, "a new account: six cards queued, nothing yet", b);
  run(FIRST_DELAY - 0.5);
  expect(!T1.state().cur, `nothing in the first ${FIRST_DELAY} s`);
  cards = true; run(5);
  expect(!T1.state().cur && T1.state().queue.length === 6, "an objective card is up: the queue waits");
  cards = false; run(1);
  expect(T1.state().cur && T1.state().cur.id === "phone", "the card's gone: the phone message shows");
  run(3); cards = true; run(0.25);
  expect(!T1.state().cur && T1.state().queue[0] === "phone" && T1.state().deferred === 1, "a job's title card comes up mid-message: the message goes back to the front of the queue");
  run(4); cards = false; run(GAP + 0.3);
  expect(T1.state().cur && T1.state().cur.id === "phone", "and shows again once the card is gone");
  blocked = true; run(0.25);
  expect(!T1.state().cur, "the pause menu: hidden (queued)");
  blocked = false;
  const order = [];
  for (let i = 0; i < 400 && (T1.state().cur || T1.state().queue.length); i++) { const c = T1.state().cur; if (c && order[order.length - 1] !== c.id) order.push(c.id); run(0.5); }
  expect(order.join() === TIPS.map((t) => t.id).join() && T1.seen("Ann"), "every card once, in order; then the account is marked as seen", order);
  b = await T1.begin("Ann");
  expect(b.seen && asks === 1 && !T1.state().queue.length, "signed in again: nothing (and no server ask)");
  b = await T1.begin("Bob");
  expect(b.queued === 6 && asks === 2, "another account in the same browser gets its own tutorial", b);
  run(FIRST_DELAY + 1); run(TIPS[0].sec + GAP + 1);
  expect(T1.state().cur && T1.state().cur.id === "money", "Bob: two cards in");
  T1.stop();
  const T2 = createTutorial({ storage: store, stats: async () => { asks++; return { ok: true, jobs: 0 }; } });
  b = await T2.begin("bob");
  expect(b.queued === 4 && T2.state().queue[0] === "board" && asks === 2, "a reload mid-way (names not case-sensitive): carries on from the third card, no server ask", T2.state().queue);
  T2.skipAll();
  expect(T2.seen("Bob") && !T2.state().cur, "SKIP: done for good");
  jobs = NEW_JOBS;
  b = await T1.begin("Vet");
  expect(b.veteran && T1.seen("Vet") && !T1.state().queue.length, `an account with ${NEW_JOBS}+ paid jobs (the server says): marked as seen, nothing shown`, b);
  let asks3 = 0;
  const T3 = createTutorial({ storage: memStore(), stats: async () => { asks3++; await new Promise((r) => setTimeout(r, 5)); return { ok: true, jobs: 0 }; } });
  const [x1, x2] = await Promise.all([T3.begin("Cy"), T3.begin("Cy")]);
  expect(asks3 === 1 && [x1, x2].filter((x) => x.queued === 6).length === 1 && T3.state().queue.length === 6, "two sign-in events at once: one server ask, one queue", [x1, x2]);
  expect(/MESSAGE/.test(TU.tipHtml(TIPS[0], 5)) && /TIP 1 OF 5/.test(TU.tipHtml(TIPS[1], 5)) && !/#ff4fd8|#7a5cff/i.test(TU.tipHtml(TIPS[2], 1)), "the cards draw (a phone message, numbered tips, the HUD's muted colours)");
});

// ---------------------------------------------------------------- 4. the booted game: 4 players, one hour
await guard("4 players, one simulated hour", async () => {
  const errors = [];
  const origErr = console.error;
  console.error = (...a) => { errors.push(a.map(String).join(" ").slice(0, 300)); };
  const onRej = (e) => errors.push("unhandled rejection: " + String(e && e.stack || e).slice(0, 300));
  process.on("unhandledRejection", onRej);
  try {
    const { bootGame } = await import("./headless.mjs");
    const m = await bootGame();
    const W = await makeWorld({ t: 1_800_000_000_000 + 9 * 3600e3 });
    const { call, raw, clock, db, world } = W;
    world.missions.allowTest = true;
    const fetchFake = async (url, o) => {
      const path = String(url).replace(/^https?:\/\/[^/]+/, "");
      const res = await raw(path, o && o.body ? JSON.parse(o.body) : undefined);
      return { ok: res.status < 400, status: res.status, text: async () => res.text, json: async () => res.json };
    };
    globalThis.fetch = fetchFake;
    const store = memStore();
    globalThis.localStorage = store;
    const ACC = await import("../src/game/account.js");
    const ECO = await import("../src/game/economy.js");
    const OB = await import("../src/game/objectives.js");
    const AP = await import("../src/game/activity-places.js");
    const ACT = await import("../src/game/activity.js");
    const P = await import("../src/game/05-player.js");
    const EN = await import("../src/game/missions/engine.js");
    const eng = EN.missions;
    const S = m["35"];
    ACC.configure({ fetch: fetchFake, storage: store });
    ECO.configureEconomy({ fetch: fetchFake });
    eng.configure({ wall: () => clock.t, storage: null });
    const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
    let t = 0;
    const frames = (sec) => { for (let i = 0; i < Math.round(sec * 30); i++) { t += 1 / 30; clock.t += 1000 / 30; S.step(1 / 30, t); tut.tick(1 / 30); watch(); } };   // every frame: the tutorial never over an objective card
    // the game's own tutorial controller on the real objective cards and the real /api/stats
    const tut = TU.createTutorial({ storage: store, cardsUp: () => { const s = OB.objState(); return !!(s.card || s.end); },
      stats: async () => (await fetchFake("/api/stats", { body: JSON.stringify({ token: ACC.sessionToken() }) })).json() });
    let overlap = 0;
    const watch = () => { const s = OB.objState(); if (tut.state().cur && (s.card || s.end)) overlap++; };
    frames(1);
    const su = await ACC.signUp("Four_A", "long enough 7");
    if (!su.ok) throw new Error("sign up: " + JSON.stringify(su));
    ECO.startEconomy(); await settle();
    const A = { name: "Four_A", id: db.prepare("SELECT id FROM users WHERE name = 'Four_A'").get().id, tok: ACC.sessionToken() };
    await tut.begin(ACC.account.name);
    // the other three: API players on the same World
    const others = [];
    for (const n of ["Four_B", "Four_C", "Four_D"]) {
      const r = await call("/api/signup", { name: n, password: "long enough 7" });
      others.push({ name: n, tok: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id, i: 0 });
    }
    P.session.mode = "foot";
    ACT.stepActivity(1 / 30, 0);
    const bank = AP.place("bank"), plaza = AP.place("manhunt");
    const goTo = (p) => { P.player.pos.x = p.x; P.player.pos.z = p.z; };
    let crewJobs = 0, apiJobs = 0, prizes = 0;
    // a job through the engine in the booted game: courier-test with a crew (one of the others accepts the invite);
    // its title card is up while the tutorial would show; then its end card
    async function crewJob(mate) {
      goTo({ x: bank.x + 150, z: bank.z + 150 }); frames(0.2);
      const r = await eng.start("courier-test", { crew: [mate.name] });
      if (!r.ok) { errors.push("crew job start: " + r.error); return; }
      const acc = await call("/api/mission/accept", { token: mate.tok, ref: r.ref, accept: true });
      if (!acc.ok) errors.push("accept: " + acc.error);
      OB.objBegin({ id: "crewjob" + crewJobs, title: "Test courier", steps: [{ text: "Pick up the package" }, { text: "Drop it at the plaza" }] });
      for (let i = 0; i < 20; i++) { frames(0.25); watch(); }
      goTo(bank); frames(0.3); goTo(plaza); frames(0.3);
      for (let i = 0; i < 40 && eng.current() && eng.current().phase !== "done"; i++) { frames(0.5); watch(); await eng.waitSend(); await settle(5); }
      const cur = eng.current();
      if (!cur || cur.phase !== "done" || !(cur.result.total > 0)) errors.push("crew job didn't pay: " + JSON.stringify(cur && { phase: cur.phase, result: cur.result }));
      else crewJobs++;
      OB.objEnd({ pass: true, payout: cur && cur.result && cur.result.total });
      for (let i = 0; i < 24; i++) { frames(0.25); watch(); }
      eng.clear();
    }
    const solo = ["hold-pike", "hold-arcade", "hold-eastgate", "rob-linden", "rob-birch", "courier-uptown", "courier-docks", "turf-eastridge"];
    for (let minute = 0; minute < 60; minute++) {
      clock.t += 50 * 1000;   // the rest of the minute passes (the frames below are the other second or so)
      for (const o of others) {
        o.i++;
        if (o.i % 6 === 0) {   // a solo job
          const id = solo[(o.i / 6 + others.indexOf(o)) % solo.length];
          const s = await call("/api/mission/start", { token: o.tok, id });
          if (s.ok) { o.job = { s, id, at: clock.t }; }
        }
        if (o.job && clock.t - o.job.at > (missionById(o.job.id).limits.minTime + 5) * 1000) {
          const d = missionById(o.job.id);
          const f = await call("/api/mission/finish", { token: o.tok, mtoken: o.job.s.mtoken, result: { loot: Math.floor(d.limits.maxLoot / 2 / (d.lootStep || 1)) * (d.lootStep || 1), flags: [] } });
          if (!f.ok) errors.push(`${o.name} ${o.job.id}: ${f.error}`); else apiJobs++;
          o.job = null;
        }
        if (o.i % 4 === 1) { const r = await call("/api/prize", { token: o.tok, kind: "sj-taxi-" + (1 + (o.i % 3)), id: `${o.name}p${o.i}` }); if (r.ok) prizes++; }
        if (o.i === 25) await call("/api/loss", { token: o.tok, kind: others.indexOf(o) % 2 ? "arrest" : "death", id: `${o.name}loss1` });
        if (o.i % 15 === 0) await call("/api/stats", { token: o.tok });
      }
      if (minute % 8 === 0) await crewJob(others[(minute >> 3) % 3]);   // the first one right after sign-in, with the tutorial waiting
      if (minute % 5 === 0) { await ECO.requestPrize("sj-fire-" + (1 + (minute % 3)), ECO.prizeId("fourA" + minute)); await settle(); }
      if (minute % 10 === 0) await call("/api/boards", { token: A.tok });
      frames(1); watch();
      for (let i = 0; i < 100; i++) { tut.tick(0.5); watch(); }   // the tutorial runs on real time through the rest of the minute
    }
    await settle(60);
    // the whole hour: everyone's ledger adds up to their balance, the stats match, the tutorial got through without overlap
    let books = true;
    for (const u of [A, ...others]) {
      const w = db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
      const l = db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM ledger WHERE user_id = ?").get(u.id).s;
      if (w !== l || w < 0) books = false;
    }
    expect(crewJobs >= 6 && apiJobs >= 12 && prizes >= 30, `the hour played: ${crewJobs} crew jobs through the engine, ${apiJobs} solo jobs and ${prizes} prizes from the API players`);
    expect(books, "every player's ledger adds up to their Cash + Bank");
    for (const u of others) await statsMatch({ W, uid: u.id, tok: u.tok, jobs: null, deaths: null }, `4 players: ${u.name}`);
    const ts = tut.state();
    expect(TU.TIPS.every((x) => ts.shown.includes(x.id)) && tut.seen("Four_A") && ts.deferred >= 1 && overlap === 0,
      `in the game: the tutorial showed every card, was held back by the objective cards ${ts.deferred} time(s), never over one`, { shown: ts.shown, deferred: ts.deferred, overlap });
    ECO.stopEconomy();
  } finally {
    console.error = origErr;
    process.off("unhandledRejection", onRej);
  }
  expect(errors.length === 0, `no console errors in the 4-player hour${errors.length ? ": " + errors.length : ""}`, errors.slice(0, 8));
});

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:pace passed");
process.exit(fails ? 1 : 0);
