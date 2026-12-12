/*
  Drift District game server (Cloudflare Worker + Durable Objects).

  - Every request that isn't /ws/... is a static file from the built game (dist/).
  - /ws/<ROOM>?name=<name> opens a WebSocket into that room's Durable Object.

  A room is a small relay. The first player in is the HOST: their game runs the
  shared world (time, weather, traffic) and streams it to everyone else. If the
  host leaves, the longest-connected player takes over. Messages are JSON:
    client -> server  { t: "s", ... }  my player state   -> relayed to everyone else
                      { t: "w", ... }  world snapshot     -> relayed (accepted from the host only)
                      { t: "e", ... }  event for the host -> sent to the host only
                      { t: "d", to }   direct message     -> sent to that one player
    server -> client  { t: "hello", id, host, peers }   on join
                      { t: "join", id, name } / { t: "leave", id, host }
  Relayed messages get the sender's id added as `f`.
*/

const MAX_PLAYERS = 8;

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

  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const url = new URL(req.url);
    const name = (url.searchParams.get("name") || "Player").replace(/[^\w .\-]/g, "").trim().slice(0, 16) || "Player";
    const list = this.players();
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
    server.serializeAttachment(me);
    const all = [...list, { ...me, ws: server }];
    const host = this.hostId(all);
    server.send(JSON.stringify({ t: "hello", id, host, peers: list.map((p) => ({ id: p.id, name: p.name })) }));
    this.broadcast(JSON.stringify({ t: "join", id, name, host }), server);
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(text, except) {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      try { ws.send(text); } catch { /* socket already closing */ }
    }
  }

  webSocketMessage(ws, data) {
    if (typeof data !== "string" || data.length > 64000) return;
    const me = ws.deserializeAttachment();
    if (!me || !me.id) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== "object") return;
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
  }

  leave(ws) {
    const me = ws.deserializeAttachment();
    if (!me || !me.id) return;
    ws.serializeAttachment({});   // no longer counts as a player
    const host = this.hostId(this.players().filter((p) => p.ws !== ws));
    this.broadcast(JSON.stringify({ t: "leave", id: me.id, host }), ws);
  }

  webSocketClose(ws, code) {
    this.leave(ws);
    try { ws.close(code === 1005 ? 1000 : code, "bye"); } catch { /* already closed */ }
  }

  webSocketError(ws) {
    this.leave(ws);
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/ws/")) {
      const room = url.pathname.slice(4).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (!room) return new Response("Missing room code", { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};
