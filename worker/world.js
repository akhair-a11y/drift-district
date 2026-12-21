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
  The token can also come as "Authorization: Bearer <token>". Answers are never cached.
*/
import { migrate } from "./db.js";
import { Accounts } from "./accounts.js";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export class World {
  constructor(ctx, env, now) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    migrate(this.sql);   // runs once per wake; a no-op when already current
    this.acc = new Accounts(this.sql, now);
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
    let b = {};
    try { const t = await req.text(); if (t.length > 4096) return json({ ok: false, error: "too big" }, 413); b = t ? JSON.parse(t) : {}; } catch { return json({ ok: false, error: "bad request" }, 400); }
    if (!b || typeof b !== "object") b = {};
    const auth = req.headers.get("authorization") || "";
    const token = typeof b.token === "string" ? b.token : auth.startsWith("Bearer ") ? auth.slice(7) : "";
    switch (url.pathname) {
      case "/api/signup": return json(await this.acc.signUp(b.name, b.password));
      case "/api/signin": return json(await this.acc.signIn(b.name, b.password));
      case "/api/signout": return json(await this.acc.signOut(token));
      case "/api/recover": return json(await this.acc.recover(b.name, b.code, b.password));
      case "/api/me": { const u = await this.acc.who(token); return json(u ? { ok: true, name: u.name, admin: u.admin } : { ok: false }); }
      default: return json({ ok: false, error: "unknown" }, 404);
    }
  }
}
