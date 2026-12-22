/*
  Online plan stage 31.1: the World Durable Object (one per world; the live game uses "world:main").
  It owns the world database (worker/db.js) and answers the JSON API under /api/. Each system gets its own module
  (accounts.js now; saves, money, property, vehicles, missions later) and one route block here.

  API (POST, JSON body, JSON answer { ok, ... } or { ok: false, error }):
    /api/signup   { name, password }            -> { ok, token, name, recovery }   recovery code shown once
    /api/signin   { name, password }            -> { ok, token, name }             or { ok: false, error, locked? }
    /api/signout  { token }                     -> { ok }
    /api/recover  { name, code, password }      -> { ok, token, name, recovery }   new password, new code
    /api/me       { token }                     -> { ok, name, admin } or { ok: false }
    /api/save     { token, data, final? }       -> { ok, at } or { ok: false, wait } (31.4, worker/saves.js)
    /api/load     { token }                     -> { ok, save, guns, stored }  (save is null for a new account; 36.1: the
                                                   save's weapons checked against the guns you own, guns = that list;
                                                   36.3: a gun in one of your lockers isn't carried, stored = those)
    /api/guns     { token }                     -> { ok, guns: [...], prices } (36.1, worker/prices.js: the guns you own)
    /api/homes    { token? }                    -> { ok, open, homes: [{ id, name, kind, price, ..., owner, mine }] } (34.1)
    /api/home/buy, /api/home/sell { token, id } -> { ok, ... } or { ok: false, error } (closed until money is live)
    /api/vault    { token, id }                 -> { ok, id, stored, cap, income, earned, full, guarded } (39.2: a guarded home's
                                                   1% a day is added first, from the server clock; /api/homes adds stored)
    /api/vault/move { token, id, move: { kind: "cash", dir: "in"|"out", amount: n|"all" } } -> { ok, moved, stored, cap, cash, bank }
    /api/wallet   { token }                     -> { ok, cash, bank } (33.3; the bank fee is settled first)
    /api/bank     { token, type, amount }       -> { ok, cash, bank } (33.3; "deposit" Cash->Bank, "withdraw" Bank->Cash)
    /api/prize    { token, kind, id }           -> { ok, amount, cash, bank } (33.2, worker/prizes.js; the amount is the server's)
    /api/buy      { token, kind, item, qty?, id } -> { ok, price, cash, bank } (33.4, worker/prices.js; the price is the server's;
                                                   36.1: kind "weapon" buys a gun once and records it, answer has guns)
    /api/mission/start|accept|finish|fail|status|daily -> missions (37.1, worker/missions.js; the server decides the pay; 38.6 daily)
    /api/mission/launch|wait|split|invite|progress|ping -> missions (37.7 / 37.8 the crew flow: gather, split, late join, presence)
    /api/mission/lead -> missions (37.8 crew-mg: the leader left or went quiet: a member still in takes over the lead)
    /api/cars     { token }                     -> { ok, cars: [...], slots: { total, used } } (35.2, worker/vehicles.js)
    /api/car/register, /api/car/park, /api/car/chop { token, car: { key, model, col, mods, damage, wanted, flags, regId? } }
                                                -> { ok, ... } or { ok: false, code, error } (35.2: the server decides)
    /api/car/out { token, id, at }  /api/car/ping { token, id, trip, near }  /api/car/event { token, id, trip, kind }
    /api/car/home { token }  /api/car/claim { token, id }  /api/car/release { token, id }  /api/car/sell { token, id, trip }
    /api/car/regparked { token, id }  /api/car/friends { token, op, name? }  /api/car/call { token, id? } (35.4)
    /api/car/mods { token, id, trip, look: { col, mods } } (35.5: free changes only; paid ones ride on /api/buy's car tag)
    /api/craft/register { token, craft: { key, model, col, damage, wanted, flags } }  /api/craft/out { token, id }
    /api/craft/call { token, kind: boat | heli, id? }  (35.6 boats and helicopters; /api/cars lists them as `craft`;
                                                   ping, event and claim are the /api/car/* routes, by id)
                                                -> 35.3 garage, one car out, insurance, impound, sell back, friends
    /api/lockers, /api/locker/store, /api/locker/take -> weapon lockers in your homes (36.3, worker/lockers.js)
    /api/passive { token, on? } -> passive mode (40.2, worker/passive.js); missions refused while it's on
    /api/loss, /api/give, /api/bag, /api/cheats -> death/arrest losses, giving cash, cash bags, the cheat flag (33.5, worker/losses.js)
                  36.4: /api/loss also takes hand (death) / guns (arrest): those guns stop being yours, once per event
    /api/race/buyin|leave|start|finish|pot { token, pot, ... } -> street race buy-in pots (38.5, worker/race-pots.js; the buy-in is
                                                   in the pot's key, the winner is paid only when every racer's own report agrees)
    /api/stats    { token }                     -> { ok, jobs, earned: { week, total }, biggest, homes, cars, craft, guns, rep, deaths,
                                                   arrests, since } (40.5, worker/stats.js; signed in only)
    /api/boards   { token? }                    -> { ok, at, week, resetsAt, boards, crown, titles } (40.1, worker/leaderboards.js:
                                                   worked out from the database at most every 5 minutes; anyone may read)
    /api/raid/state|kit|start|alerts|defend|activity|capture|end|spawn-cash { token, id?, ... } -> raids on guarded houses
                                                   (39.3-39.5, worker/raids.js; contract in docs/handoff/raids.md)
    /api/security { token, id }  /api/security/buy { token, id, level } -> a guarded home's security level and upkeep
                                                   (39.1, worker/property.js); /api/homes adds security and raid
    /api/admin/*  { token, ... }                -> admins only (40.3, worker/admin.js; usage 32.5; JSON backup 40.4)
  The token can also come as "Authorization: Bearer <token>". Answers are never cached.
*/
import { migrate } from "./db.js";
import { Accounts } from "./accounts.js";
import { Saves } from "./saves.js";
import { Property } from "./property.js";
import { wallets } from "./money.js";
import { prizes } from "./prizes.js";
import { shop, armory, keepOwned, GUNS } from "./prices.js";
import { UsageMeter } from "./usage.js";
import { AdminService } from "./admin.js";
import { exportDatabase } from "./backup.js";
import { Missions } from "./missions.js";
import { Vehicles } from "./vehicles.js";
import { Losses } from "./losses.js";
import { Passive } from "./passive.js";
import { Lockers } from "./lockers.js";
import { RacePots } from "./race-pots.js";
import { Leaderboards } from "./leaderboards.js";
import { Stats } from "./stats.js";   // 40.5
import { Raids } from "./raids.js";   // 39.3-39.5
import { ONLINE_MS } from "./leaderboards.js";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// 34.1: the home code's pay/refund on top of the wallets (Bank first for a home; each payment gets its own source id)
let seq = 0;
export function moneyFor(w, now) {
  const src = (why) => `${why}:${now()}:${++seq}`;
  const say = (e) => (/insufficient/i.test(e.message) ? "Not enough money." : "The payment didn't go through.");
  return {
    pay(uid, amount, why) { try { w.change(uid, amount, "home", src(why)); return { ok: true }; } catch (e) { return { ok: false, error: say(e) }; } },
    refund(uid, amount, why) { try { if (amount > 0) w.change(uid, amount, why.startsWith("sell") ? "sale" : "refund", src(why)); return { ok: true }; } catch (e) { return { ok: false, error: say(e) }; } },
    // 39.2: Cash in and out of a home vault (worker/property.js move); the vault's own row holds what's inside
    cashOf(uid) { return w.balance(uid).cash; },
    stash(uid, amount, id) { try { return { ok: true, wallet: w.change(uid, amount, "vault_deposit", "vault:" + id) }; } catch (e) { return { ok: false, error: /insufficient/i.test(e.message) ? "Not enough cash on you." : say(e) }; } },
    unstash(uid, amount, id) { try { return { ok: true, wallet: w.change(uid, amount, "vault_withdraw", "vault:" + id) }; } catch (e) { return { ok: false, error: say(e) }; } },
    // 39.1: a security level and its upkeep (worker/property.js); the reason and the once-only source are the caller's
    funds(uid) { const b = w.balance(uid); return b.cash + b.bank; },
    charge(uid, amount, reason, source) { try { return { ok: true, wallet: w.change(uid, amount, reason, source) }; } catch (e) { return { ok: false, error: say(e) }; } },
  };
}

// 32.5: count the rows each request writes (Cloudflare's cursor.rowsWritten; 1 per write statement where a stand-in
// has no count). Wraps ctx.storage so every module (and the wallets' transactions) goes through it.
const WRITE = /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i;
function countingStorage(storage) {
  const pending = [];
  const sql = {
    exec(query, ...b) {
      const c = storage.sql.exec(query, ...b);
      if (WRITE.test(query)) pending.push(c);
      return c;
    },
  };
  const written = () => pending.splice(0).reduce((n, c) => n + (typeof c.rowsWritten === "number" ? c.rowsWritten : 1), 0);
  return { sql, transactionSync: (fn) => storage.transactionSync(fn), written };
}

let bankSeq = 0;
const moneyError = (e) => (/insufficient/i.test(e.message) ? "Not enough money." : "That didn't go through.");

export class World {
  constructor(ctx, env, now) {
    this.ctx = ctx;
    this.env = env;
    this.store = countingStorage(ctx.storage);   // 32.5: same storage, counted
    this.sql = this.store.sql;
    migrate(this.sql);   // runs once per wake; a no-op when already current
    this.acc = new Accounts(this.sql, now);
    this.saves = new Saves(this.sql, now);
    // 33.1 (worker/money.js): the only place money changes. 33.5: no earnings while the account's cheat flag is on
    this.wallet = wallets(this.store, now || Date.now, { noEarn: (id) => !!(this.losses && this.losses.cheating(id)) });
    this.prizes = prizes(this.wallet, this.sql, now || Date.now);   // 33.2: minigame and DD Arena prizes
    this.prop = new Property(this.sql, now, moneyFor(this.wallet, now || Date.now));   // 34.1 homes pay through it
    this.usage = new UsageMeter(this.sql, now || Date.now);   // 32.5
    // 37.1: missions pay through the wallets; test missions only on a dev world (env DEV_MISSIONS = "1"; the checks)
    this.missions = new Missions(this.sql, now || Date.now, this.wallet, { allowTest: !!(env && env.DEV_MISSIONS === "1") });
    this.cars = new Vehicles(this.sql, now || Date.now, this.wallet, (uid) => this.prop.mine(uid).map((m) => m.id));   // 35.2
    this.losses = new Losses(this.sql, this.wallet, now || Date.now);   // 33.5: losses, giving, cash bags, cheat flag
    this.arms = armory(this.sql, now || Date.now);   // 36.1: the guns each player owns (bought at the gun shop)
    // 36.3: a weapon locker in each home you own; only your own guns go in, none while iamgod is on
    this.lockers = new Lockers(this.sql, now || Date.now, { homesOf: (uid) => this.prop.mine(uid).map((m) => m.id), arms: this.arms, cheatsOn: (uid) => this.losses.flag(uid).on });
    // 36.4: a death drops the gun in your hand, an arrest takes the guns you carry (not melee, not locker guns), once per event
    this.losses.setArms(this.arms, (uid, w) => this.lockers.holds(uid, w), GUNS);
    this.racePots = new RacePots(this.sql, now || Date.now, this.wallet);   // 38.5: street race buy-ins and pots
    // 40.2: passive mode (no missions, no bags) and the repeat-kill rule; raids (39.3) call this.passive.raid(uid, phase)
    this.passive = new Passive(this.sql, now || Date.now);
    this.losses.setFair(this.passive);
    // 40.1: the leaderboards (cached 5 minutes; the weekly #1 prizes are paid on the first read after Monday 00:00 Arizona)
    this.boards = new Leaderboards(this.sql, now || Date.now, this.wallet);
    this.stats = new Stats(this.sql, now || Date.now, this.missions);   // 40.5: your own stats, read from the tables above
    // 39.3-39.5: raids on guarded houses (worker/raids.js). The owner must be online (a session seen in the last 5 minutes,
    // like the leaderboards' crown); a house under raid can't be sold or its vault emptied; a new owner gets 24 hours.
    const clock = now || Date.now;
    this.raids = new Raids(this.sql, clock, {
      prop: this.prop, wallet: this.wallet, passive: this.passive, cheating: (uid) => this.losses.cheating(uid),
      isOnline: (uid) => !!this.sql.exec("SELECT 1 FROM sessions WHERE user_id = ? AND seen >= ? LIMIT 1", uid, clock() - ONLINE_MS).toArray().length,
    });
    this.prop.raidLock = (id) => this.raids.isRaided(id);
    this.prop.onGuardedBuy = (id) => this.raids.protectNewOwner(id);
    this.prop.cheating = (uid) => this.losses.cheating(uid);
    this.store.written();   // waking up (migrations) isn't a request
    // 40.3: admin routes. No money route: an admin can read the ledger but not make money (the server decides money).
    this.admin = new AdminService(this.sql, {
      who: (token) => this.acc.who(token),
      now: now || Date.now,
      money: { ledger: ({ userId, limit }) => this.wallet.ledger(userId, limit) },
      usage: { todayFor: (actor) => this.usage.statusFor(actor), historyFor: (actor, days) => this.usage.historyFor(actor, days) },
    });
  }

  async fetch(req) {
    try { return await this.route(req); }
    finally {   // 32.5: one row per UTC day; never lets the meter break a request
      try { this.usage.record({ requests: 1, dbWrites: this.store.written() + 1 }); this.store.written(); } catch { /* ignore */ }
    }
  }

  async route(req) {
    const url = new URL(req.url);
    if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
    let b = {};
    try { const t = await req.text(); if (t.length > 16384) return json({ ok: false, error: "too big" }, 413); b = t ? JSON.parse(t) : {}; } catch { return json({ ok: false, error: "bad request" }, 400); }
    if (!b || typeof b !== "object") b = {};
    const auth = req.headers.get("authorization") || "";
    const token = typeof b.token === "string" ? b.token : auth.startsWith("Bearer ") ? auth.slice(7) : "";
    switch (url.pathname) {
      case "/api/signup": return json(await this.acc.signUp(b.name, b.password));
      case "/api/signin": return json(await this.acc.signIn(b.name, b.password));
      case "/api/signout": return json(await this.acc.signOut(token));
      case "/api/recover": return json(await this.acc.recover(b.name, b.code, b.password));
      case "/api/save": case "/api/load": {   // 31.4: the signed-in player's save (worker/saves.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        if (url.pathname === "/api/load") {   // 36.1: a gun you don't own on the server isn't given back, whatever the save says
          const guns = this.arms.list(u.id), stored = this.lockers.stored(u.id);   // 36.3: guns in a locker aren't on you
          return json({ ok: true, save: keepOwned(this.saves.load(u.id), guns.filter((g) => !stored.includes(g))), guns, stored, now: this.acc.now() });
        }
        return json(this.saves.save(u.id, b.data, !!b.final));
      }
      case "/api/homes": { const u = await this.acc.who(token); return json({ ok: true, ...this.prop.list(u ? u.id : 0) }); }   // 34.1
      case "/api/home/buy": case "/api/home/sell": {
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        return json(url.pathname.endsWith("/buy") ? this.prop.buy(u.id, String(b.id || "")) : this.prop.sell(u.id, String(b.id || "")));
      }
      case "/api/vault": case "/api/vault/move": {   // 39.2: a home's vault, its daily income worked out first (worker/property.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to use your vault." }, 401);
        const r = url.pathname === "/api/vault" ? this.prop.vault(u.id, b.id) : this.prop.move(u.id, b.id, b.move);
        return json(r, r.ok ? 200 : 400);
      }
      case "/api/wallet": case "/api/bank": {   // 33.3: balances; moving your own money between Cash and Bank
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        try {
          if (url.pathname === "/api/wallet") return json({ ok: true, ...this.wallet.balance(u.id) });
          const amount = b.amount;
          if ((b.type !== "deposit" && b.type !== "withdraw") || !Number.isSafeInteger(amount) || amount <= 0 || amount > 1e12)
            return json({ ok: false, error: "Enter a whole dollar amount." }, 400);
          return json({ ok: true, ...this.wallet.change(u.id, amount, b.type, `atm:${this.acc.now()}:${++bankSeq}`) });
        } catch (e) { return json({ ok: false, error: moneyError(e) }); }
      }
      case "/api/prize": {   // 33.2: the browser names the prize it won; the amount, once-only and pace are the server's
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        const { status, ...r } = this.prizes.pay(u.id, b.kind, b.id);
        return json(r, r.ok ? 200 : status || 400);
      }
      case "/api/buy": {   // 33.4: the browser names what it buys; the price comes from worker/prices.js, charged once per id
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        // 35.5: Ayan Autos work on your registered car out names it (b.car { id, trip, val }): checked before the
        // charge, written to the car's row once paid (worker/vehicles.js modTag / saveMod), all in this one step
        let tag = null;
        if (b.kind === "mod" && b.car != null) {
          tag = this.cars.modTag(u.id, b.car, b.item);
          if (tag.err) return json(tag.err, 400);
        }
        const { status, ...r } = shop(this.wallet, this.arms).buy(u.id, b);
        if (r.ok && tag) {
          try { r.look = this.cars.saveMod(tag.r, tag.change); r.saved = true; }
          catch (e) {   // paid but not written: the money goes back
            try { this.wallet.change(u.id, r.price, "refund", `mod-refund:${b.item}:${b.id}`); } catch (e2) { /* the ledger shows both */ }
            return json({ ok: false, error: "That didn't go through." }, 400);
          }
        }
        return json(r, r.ok ? 200 : status || 400);
      }
      case "/api/car/mods": {   // 35.5: the whole look after a free change at Ayan Autos (worker/vehicles.js saveFree)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to use your garage." }, 401);
        return json(this.cars.saveFree(u.id, b.id, b.trip, b.look));
      }
      case "/api/guns": {   // 36.1: the guns you own (the shop and the respawn kit go by it)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        return json({ ok: true, guns: this.arms.list(u.id), stored: this.lockers.stored(u.id), prices: GUNS });
      }
      case "/api/lockers": case "/api/locker/store": case "/api/locker/take": {   // 36.3 (worker/lockers.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to use your locker." }, 401);
        const { status, ...r } = this.lockers.handle(url.pathname, b, u);
        return json(r, r.ok ? 200 : status || 400);
      }
      case "/api/mission/start": case "/api/mission/accept": case "/api/mission/finish": case "/api/mission/fail":
      case "/api/mission/status": case "/api/mission/daily": case "/api/mission/launch": case "/api/mission/wait":
      case "/api/mission/split": case "/api/mission/invite": case "/api/mission/progress": case "/api/mission/ping":
      case "/api/mission/lead": {   // 37.8 crew-mg: a member takes over the lead; 37.7 / 37.8 the crew flow; 37.1: reserve, join, finish (pays once), fail or leave, status; 38.6: daily challenges paid (worker/missions.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        // 40.2: no missions while passive (declining an invite still works)
        if ((url.pathname === "/api/mission/start" || (url.pathname === "/api/mission/accept" && b.accept)) && this.passive.isOn(u.id))
          return json({ ok: false, error: "Turn passive mode off to do jobs.", passive: true }, 403);
        // 33.5: with the account's cheat flag on, a finished mission pays nothing (whatever the browser says)
        if (url.pathname === "/api/mission/finish" && this.losses.cheating(u.id)) b.result = { ...(b.result && typeof b.result === "object" ? b.result : {}), cheats: true };
        return json(await this.missions.handle(url.pathname, b, u));
      }
      case "/api/cars": case "/api/car/register": case "/api/car/park": case "/api/car/chop": {   // 35.2 (worker/vehicles.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to register cars." }, 401);
        if (url.pathname === "/api/cars") return json({ ok: true, ...this.cars.list(u.id) });
        const c = b.car && typeof b.car === "object" ? b.car : null;
        if (url.pathname === "/api/car/register") return json(this.cars.register(u.id, u.name, c));
        return json(url.pathname === "/api/car/park" ? this.cars.park(u.id, c) : this.cars.chop(u.id, c));
      }
      case "/api/car/out": case "/api/car/ping": case "/api/car/event": case "/api/car/home": case "/api/car/claim":
      case "/api/car/release": case "/api/car/sell": case "/api/car/regparked": case "/api/car/friends": case "/api/car/call": {   // 35.3, 35.4 (worker/vehicles.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to use your garage." }, 401);
        const C = this.cars, p = url.pathname.slice(9);
        if (p === "out") return json(C.takeOut(u.id, b.id, b.at));
        if (p === "ping") return json(C.ping(u.id, b.id, b.trip, b.near === true));
        if (p === "event") return json(C.event(u.id, b.id, b.trip, String(b.kind || "")));
        if (p === "home") return json(C.allHome(u.id));
        if (p === "claim") return json(C.claim(u.id, b.id));
        if (p === "release") return json(C.release(u.id, b.id));
        if (p === "sell") return json(C.sellBack(u.id, b.id, b.trip));
        if (p === "regparked") return json(C.registerParked(u.id, u.name, b.id));
        if (p === "call") return json(C.call(u.id, b.id));   // 35.4 call your car (cooldown kept here)
        return json(C.friends(u.id, String(b.op || "list"), b.name));
      }
      case "/api/craft/register": case "/api/craft/out": case "/api/craft/call": {   // 35.6 boats and helicopters (worker/vehicles.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to keep boats and helicopters." }, 401);
        if (url.pathname === "/api/craft/register") return json(this.cars.registerCraft(u.id, b.craft && typeof b.craft === "object" ? b.craft : null));
        if (url.pathname === "/api/craft/out") return json(this.cars.craftOut(u.id, b.id));
        return json(this.cars.callCraft(u.id, String(b.kind || ""), b.id));
      }
      case "/api/race/buyin": case "/api/race/leave": case "/api/race/start": case "/api/race/finish": case "/api/race/pot": {   // 38.5 (worker/race-pots.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to race for cash." }, 401);
        return json(this.racePots.handle(url.pathname, b, u));
      }
      case "/api/loss": case "/api/give": case "/api/bag": case "/api/cheats": {   // 33.5 (worker/losses.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        const { status, ...r } = this.losses.handle(url.pathname, b, u);
        // 39.5: a raider who reports their own death during a raid was killed there (2 h ban on that house)
        if (url.pathname === "/api/loss" && b.kind === "death" && r.ok) { const f = this.raids.raiderDied(u.id); if (f.length) r.raidEnded = f.map((x) => x.propertyId); }
        return json(r, r.ok ? 200 : status || 400);
      }
      case "/api/raid/state": case "/api/raid/kit": case "/api/raid/start": case "/api/raid/alerts": case "/api/raid/defend":
      case "/api/raid/activity": case "/api/raid/capture": case "/api/raid/end": case "/api/raid/spawn-cash": {   // 39.3-39.5 (worker/raids.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to raid." }, 401);
        const { status, ...r } = this.raids.handle(url.pathname, b, u);
        return json(r, r.ok ? 200 : status || 400);
      }
      case "/api/security": case "/api/security/buy": {   // 39.1: a guarded home's security level and upkeep (worker/property.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to manage security." }, 401);
        const r = url.pathname === "/api/security" ? this.prop.security(u.id, b.id) : this.prop.buySecurity(u.id, b.id, b.level);
        return json(r, r.ok ? 200 : 400);
      }
      case "/api/passive": {   // 40.2: passive mode, 2-minute cooldown, not during or within 5 minutes of a raid (worker/passive.js)
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to use passive mode." }, 401);
        const { status, ...r } = this.passive.handle(b, u);
        return json(r, r.ok ? 200 : status || 400);
      }
      case "/api/admin/backup": {   // 40.4: the whole database as checksummed JSON, admins only (sessions left out)
        const u = await this.acc.who(token);
        if (!u || !u.admin) return json({ ok: false, error: "Forbidden" }, 403);
        const dump = await exportDatabase(this.sql, { now: () => this.acc.now(), excludeTables: ["sessions", "login_fails"] });
        this.admin.audit(u, "backup", null, { tables: Object.keys(dump.tables).length });
        return new Response(JSON.stringify(dump), { headers: { "content-type": "application/json", "cache-control": "no-store", "content-disposition": `attachment; filename="drift-district-${dump.createdAt.slice(0, 10)}.json"` } });
      }
      case "/api/boards": {   // 40.1: anyone may read; signed in adds your own rank (admins aren't on the boards)
        const u = token ? await this.acc.who(token) : null;
        return json(this.boards.read(u));
      }
      case "/api/stats": {   // 40.5 (worker/stats.js): your own numbers, every one a query on what the server recorded
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "Sign in to see your stats." }, 401);
        return json(this.stats.read(u));
      }
      case "/api/me": { const u = await this.acc.who(token); return json(u ? { ok: true, name: u.name, admin: u.admin } : { ok: false }); }
      case "/api/admin/overview": case "/api/admin/money": case "/api/admin/ban": case "/api/admin/kick":
      case "/api/admin/reset-password": case "/api/admin/ledger": case "/api/admin/usage": case "/api/admin/reset-player": {
        // 40.3 (worker/admin.js ADMIN_ROUTES): each route checks the admin flag; /money answers 501 (no money service)
        const res = await this.admin.handle(url.pathname, b, token);
        return json(res, res.status || (res.ok ? 200 : 400));
      }
      default: return json({ ok: false, error: "unknown" }, 404);
    }
  }
}
