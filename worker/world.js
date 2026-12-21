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
    /api/load     { token }                     -> { ok, save }  (save is null for a new account)
    /api/homes    { token? }                    -> { ok, open, homes: [{ id, name, kind, price, ..., owner, mine }] } (34.1)
    /api/home/buy, /api/home/sell { token, id } -> { ok, ... } or { ok: false, error } (closed until money is live)
  The token can also come as "Authorization: Bearer <token>". Answers are never cached.
*/
import { migrate } from "./db.js";
import { Accounts } from "./accounts.js";
import { Saves } from "./saves.js";
import { Property } from "./property.js";
import { wallets } from "./money.js";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// 34.1: the home code's pay/refund on top of the wallets (Bank first for a home; each payment gets its own source id)
let seq = 0;
export function moneyFor(w, now) {
  const src = (why) => `${why}:${now()}:${++seq}`;
  const say = (e) => (/insufficient/i.test(e.message) ? "Not enough money." : "The payment didn't go through.");
  return {
    pay(uid, amount, why) { try { w.change(uid, amount, "home", src(why)); return { ok: true }; } catch (e) { return { ok: false, error: say(e) }; } },
    refund(uid, amount, why) { try { if (amount > 0) w.change(uid, amount, why.startsWith("sell") ? "sale" : "refund", src(why)); return { ok: true }; } catch (e) { return { ok: false, error: say(e) }; } },
  };
}

export class World {
  constructor(ctx, env, now) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    migrate(this.sql);   // runs once per wake; a no-op when already current
    this.acc = new Accounts(this.sql, now);
    this.saves = new Saves(this.sql, now);
    this.wallet = wallets(ctx.storage, now || Date.now);   // 33.1 (worker/money.js): the only place money changes
    this.prop = new Property(this.sql, now, moneyFor(this.wallet, now || Date.now));   // 34.1 homes pay through it
  }

  async fetch(req) {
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
        if (url.pathname === "/api/load") return json({ ok: true, save: this.saves.load(u.id), now: this.acc.now() });
        return json(this.saves.save(u.id, b.data, !!b.final));
      }
      case "/api/homes": { const u = await this.acc.who(token); return json({ ok: true, ...this.prop.list(u ? u.id : 0) }); }   // 34.1
      case "/api/home/buy": case "/api/home/sell": {
        const u = await this.acc.who(token);
        if (!u) return json({ ok: false, error: "signed out" }, 401);
        return json(url.pathname.endsWith("/buy") ? this.prop.buy(u.id, String(b.id || "")) : this.prop.sell(u.id, String(b.id || "")));
      }
      case "/api/me": { const u = await this.acc.who(token); return json(u ? { ok: true, name: u.name, admin: u.admin } : { ok: false }); }
      default: return json({ ok: false, error: "unknown" }, 404);
    }
  }
}
