import { editGrid } from "../src/game/race-lobby.js";
import { WORLD_COPY_HEADER, WORLD_ID, WORLD_OVERFLOW_HEADER, isWorldRoute, joinWorldCopy, parseWorldCopy } from "./live-copy.js";
export { World } from "./world.js";   // online plan stage 31: accounts and the world database
/*
  Drift District game server (Cloudflare Worker + Durable Objects).

  - Every request that isn't /ws/... is a static file from the built game (dist/).
  - /ws/<ROOM>?name=<name>[&pub=1|0] opens a WebSocket into that room's Durable Object.
    pub is read only when the room is empty (the player creating it): 1 lists the room
    publicly, 0 (or none) keeps it code-only.
  - GET /lobby lists the public rooms ({ rooms: [{ code, host, n, max, full }] }).
  - /api/... goes to the World object "world:main" (worker/world.js: accounts, and later saves and money).

  Lobby: one Durable Object ("lobby") keeps the public list. A room tells it when its player
  count, host or privacy changes, and every 5 minutes while anyone is in it; entries not heard
  from for 11 minutes are dropped. The game only asks for the list while the Online menu is
  open, so it costs nothing during play.

  A room is a small relay. The first player in is the HOST: their game runs the
  shared world (time, weather, traffic) and streams it to everyone else. If the
  host leaves, the longest-connected player takes over. Messages are JSON:
    client -> server  { t: "s", ... }  my player state   -> relayed to everyone else
                      { t: "w", ... }  world snapshot     -> relayed (accepted from the host only)
                      { t: "e", ... }  event for the host -> sent to the host only
                      { t: "d", to }   direct message     -> sent to that one player
                      { t: "pub", on }    host only: list the room publicly or not
    server -> client  { t: "hello", id, host, peers, pub }   on join
                      { t: "pub", on }    the room's privacy changed
                      { t: "join", id, name } / { t: "leave", id, host }
  Relayed messages get the sender's id added as `f`.
*/

const MAX_PLAYERS = 8;
const BEAT_MS = 5 * 60 * 1000;      // a room re-reports to the lobby this often while anyone is in it
const STALE_MS = 11 * 60 * 1000;    // the lobby drops a room it hasn't heard from in this long

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  players() {
    return this.ctx.getWebSockets().map((ws) => ({ ws, ...(ws.deserializeAttachment() || {}) })).filter((p) => p.id);
  }

  hostId(list = this.players()) {
    let best = null;
    for (const p of list) if (!best || p.joined < best.joined || (p.joined === best.joined && p.id < best.id)) best = p;
    return best ? best.id : null;
  }

  // privacy and code survive the object sleeping between messages (hibernation)
  async load() {
    if (this.code !== undefined) return;
    const v = await this.ctx.storage.get(["pub", "code"]);
    this.pub = !!v.get("pub"); this.code = v.get("code") || "";
  }

  // tell the lobby how this room stands now (a public room with players is listed; anything else is taken off)
  async report(list = this.players()) {
    await this.load();
    if (!this.code || !this.env.LOBBY || parseWorldCopy(this.code) > 0) return;
    const host = list.find((p) => p.id === this.hostId(list));
    const body = { code: this.code, pub: !!this.pub, n: list.length, max: MAX_PLAYERS, host: host ? host.name : "" };
    try {
      await this.env.LOBBY.get(this.env.LOBBY.idFromName("lobby")).fetch("https://lobby/update", { method: "POST", body: JSON.stringify(body) });
    } catch { /* the list is a convenience: a room works without it */ }
  }

  async alarm() {
    const list = this.players();
    if (!list.length) return;   // empty: the last leave already took it off the list
    await this.report(list);
    await this.ctx.storage.setAlarm(Date.now() + BEAT_MS);
  }

  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const url = new URL(req.url);
    const name = (url.searchParams.get("name") || "Player").replace(/[^\w .\-]/g, "").trim().slice(0, 16) || "Player";
    const list = this.players();
    const code = url.pathname.slice(4).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    const worldCopy = Number(req.headers.get(WORLD_COPY_HEADER)) || parseWorldCopy(code);
    // world:main overflow probe: signal the router to try the next live copy before accepting a socket
    if (req.headers.get(WORLD_OVERFLOW_HEADER) === "1" && list.length >= MAX_PLAYERS) {
      return new Response("World copy is full", { status: 409 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    if (list.length >= MAX_PLAYERS) {
      server.send(JSON.stringify({ t: "full" }));
      server.close(4000, "Room is full");
      return new Response(null, { status: 101, webSocket: client });
    }
    const id = crypto.randomUUID().slice(0, 8);
    const me = { id, name, joined: Date.now() };
    server.serializeAttachment(me);   // counts as a player from here, before anything waits on storage
    if (!list.length) {   // creating the room (or the first one back into an empty one): set it up fresh
      this.pub = worldCopy > 0 ? false : url.searchParams.get("pub") === "1";
      this.code = code;
      await this.ctx.storage.put({ pub: this.pub, code });
    } else {
      await this.load();
      if (!this.code) { this.code = code; await this.ctx.storage.put("code", code); }   // a room from before the list existed
      if (worldCopy > 0) this.pub = false;
    }
    const all = [...list, { ...me, ws: server }];
    const host = this.hostId(all);
    const hello = { t: "hello", id, host, pub: !!this.pub, peers: list.map((p) => ({ id: p.id, name: p.name })) };
    if (worldCopy > 0) { hello.world = WORLD_ID; hello.copy = worldCopy; hello.room = code; }
    server.send(JSON.stringify(hello));
    this.broadcast(JSON.stringify({ t: "join", id, name, host }), server);
    await this.report(all);
    if (!list.length && worldCopy === 0) await this.ctx.storage.setAlarm(Date.now() + BEAT_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(text, except) {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      try { ws.send(text); } catch { /* socket already closing */ }
    }
  }

  raceGrid(ws, me, msg) {
    const players = this.players();
    const prior = players.find(p => p.grid)?.grid;
    const grid = editGrid(prior, me.id, msg, Date.now(), () => crypto.randomUUID());
    if (grid === undefined) {
      if (msg.op === "join") ws.send(JSON.stringify({ t: "grid", denied: true }));
      return;
    }
    for (const p of players) {
      if (!p.grid && !grid?.members.includes(p.id)) continue;
      const attachment = p.ws.deserializeAttachment();
      if (grid?.members.includes(p.id)) attachment.grid = grid;
      else delete attachment.grid;
      p.ws.serializeAttachment(attachment);
    }
    this.broadcast(JSON.stringify({ t: "grid", grid }));
  }

  webSocketMessage(ws, data) {
    if (typeof data !== "string" || data.length > 64000) return;
    const me = ws.deserializeAttachment();
    if (!me || !me.id) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "grid") { this.raceGrid(ws, me, m); return; }
    m.f = me.id;
    if (m.t === "s") this.broadcast(JSON.stringify(m), ws);
    else if (m.t === "w") { if (this.hostId() === me.id) this.broadcast(JSON.stringify(m), ws); }
    else if (m.t === "e") {
      const host = this.hostId();
      const target = this.players().find((p) => p.id === host);
      if (target && target.ws !== ws) try { target.ws.send(JSON.stringify(m)); } catch { /* gone */ }
    } else if (m.t === "d") {   // direct message to one player (e.g. "you hit one of your officers")
      const target = this.players().find((p) => p.id === m.to);
      if (target && target.ws !== ws) try { target.ws.send(JSON.stringify(m)); } catch { /* gone */ }
    } else if (m.t === "ping") ws.send(JSON.stringify({ t: "pong", c: m.c }));
    else if (m.t === "pub") {   // the host lists the room publicly or makes it code-only
      if (this.hostId() !== me.id || parseWorldCopy(this.code) > 0) return;
      this.pub = !!m.on;
      this.ctx.waitUntil((async () => { await this.ctx.storage.put("pub", this.pub); await this.report(); })());
      this.broadcast(JSON.stringify({ t: "pub", on: this.pub }));
    }
  }

  leave(ws) {
    const me = ws.deserializeAttachment();
    if (!me || !me.id) return;
    if (me.grid) this.raceGrid(ws, me, { op: "leave", id: me.grid.id });
    ws.serializeAttachment({});   // no longer counts as a player
    const rest = this.players().filter((p) => p.ws !== ws);
    const host = this.hostId(rest);
    this.broadcast(JSON.stringify({ t: "leave", id: me.id, host }), ws);
    this.ctx.waitUntil(this.report(rest));
  }

  webSocketClose(ws, code) {
    this.leave(ws);
    try { ws.close(code === 1005 ? 1000 : code, "bye"); } catch { /* already closed */ }
  }

  webSocketError(ws) {
    this.leave(ws);
  }
}

// the public room list: one object for the whole game
export class Lobby {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/update") {
      let r;
      try { r = await req.json(); } catch { return new Response("bad", { status: 400 }); }
      const code = String(r.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (!code) return new Response("bad", { status: 400 });
      if (!r.pub || !(r.n > 0)) await this.ctx.storage.delete("r:" + code);
      else {
        const host = String(r.host || "").replace(/[^\w .\-]/g, "").slice(0, 16);
        await this.ctx.storage.put("r:" + code, { code, host, n: Math.min(r.n | 0, 99), max: r.max | 0 || 8, at: Date.now() });
      }
      return new Response("ok");
    }
    // the list: newest first, stale ones swept out
    const now = Date.now(), rooms = [], stale = [];
    for (const [k, v] of await this.ctx.storage.list({ prefix: "r:" })) {
      if (now - v.at > STALE_MS) { stale.push(k); continue; }
      rooms.push({ code: v.code, host: v.host, n: v.n, max: v.max, full: v.n >= v.max, at: v.at });
    }
    if (stale.length) await this.ctx.storage.delete(stale);
    rooms.sort((a, b) => (a.full - b.full) || (b.n - a.n) || (b.at - a.at));
    return new Response(JSON.stringify({ rooms: rooms.slice(0, 50).map(({ at, ...r }) => r) }), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/ws/")) {
      const room = url.pathname.slice(4).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (!room) return new Response("Missing room code", { status: 400 });
      if (isWorldRoute(room)) return joinWorldCopy(req, env);
      return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
    }
    if (url.pathname.startsWith("/api/") && env.WORLD) return env.WORLD.get(env.WORLD.idFromName("world:main")).fetch(req);
    if (url.pathname === "/lobby" && req.method === "GET") return env.LOBBY.get(env.LOBBY.idFromName("lobby")).fetch("https://lobby/list");
    return env.ASSETS.fetch(req);
  },
};
