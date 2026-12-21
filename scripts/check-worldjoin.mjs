// Online plan stage 32.1: join world:main with no room code (8 per live copy, overflow to copy 2+).
// Headless, two parts:
//  1. SERVER: real worker/index.js + worker/live-copy.js on a small Workers runtime fake. Two clients join /ws/WORLD
//     and meet in WORLD1; clients 3..8 fill WORLD1; client 9 overflows to WORLD2; leaving WORLD1 re-opens a slot;
//     world copies stay unlisted in /lobby and trigger no lobby requests or alarms; private and public rooms keep
//     working; concurrent 8th/9th joins never overfill a copy.
//  2. GAME: netJoinWorld connects to /ws/WORLD with no ?room= URL mutation; hello sets world/copy/room; netSetPub is
//     ignored in world:main; netLeave clears world/copy; OnlinePanel renders JOIN WORLD and WORLD · COPY N.
// Exit code 1 on any failure.   npm run check:worldjoin
import { isWorldRoute, parseWorldCopy, worldCopyCode } from "../worker/live-copy.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);

/* ---------- 0. live-copy helpers ---------- */
if (isWorldRoute("WORLD") && !isWorldRoute("WORLD1") && !isWorldRoute("PRV01")
  && worldCopyCode(2) === "WORLD2"
  && parseWorldCopy("WORLD1") === 1 && parseWorldCopy("WORLD999") === 999
  && parseWorldCopy("WORLD0") === 0 && parseWorldCopy("WORLD1000") === 0 && parseWorldCopy("PRV01") === 0) {
  ok("live-copy helpers parse WORLD1..WORLD999 cleanly and reject others");
} else {
  fail("live-copy helper validation failed");
}

/* ---------- 1. server ---------- */
let NOW = Date.UTC(2026, 11, 21, 6, 0, 0);
const realNow = Date.now;
Date.now = () => NOW;
const RealResponse = globalThis.Response;
class FakeResponse {
  constructor(body = null, init = {}) {
    this.body = body;
    this.status = init.status ?? 200;
    this.webSocket = init.webSocket || null;
    this.headers = new Headers(init.headers || {});
    this.ok = this.status >= 200 && this.status < 300;
  }
  async json() { return JSON.parse(this.body); }
  async text() { return String(this.body ?? ""); }
}
globalThis.Response = FakeResponse;
const pending = [];
class FakeSocket {
  constructor() { this.peer = null; this.inbox = []; this.closed = false; this.att = null; this.room = null; }
  send(s) { if (this.closed) throw new Error("closed"); this.peer.inbox.push(JSON.parse(s)); }
  close() { this.closed = true; if (this.room) this.room.sockets.delete(this); }
  serializeAttachment(v) { this.att = JSON.parse(JSON.stringify(v)); }
  deserializeAttachment() { return this.att; }
}
globalThis.WebSocketPair = class {
  constructor() { const a = new FakeSocket(), b = new FakeSocket(); a.peer = b; b.peer = a; this[0] = a; this[1] = b; }
};
function storage() {
  const m = new Map();
  return {
    m, alarm: null,
    async get(k) {
      if (Array.isArray(k)) return new Map(k.filter((x) => m.has(x)).map((x) => [x, structuredClone(m.get(x))]));
      return structuredClone(m.get(k));
    },
    async put(k, v) {
      if (typeof k === "object") for (const [a, b] of Object.entries(k)) m.set(a, structuredClone(b));
      else m.set(k, structuredClone(v));
    },
    async delete(k) { for (const x of Array.isArray(k) ? k : [k]) m.delete(x); },
    async list({ prefix = "" } = {}) {
      return new Map([...m.keys()].filter((x) => x.startsWith(prefix)).sort().map((x) => [x, structuredClone(m.get(x))]));
    },
    async setAlarm(t) { this.alarm = t; },
  };
}

const W = await import("../worker/index.js");
const objects = { ROOMS: new Map(), LOBBY: new Map() };
let lobbyRequests = 0;
const env = {};
const asReq = (u, init = {}) => (typeof u === "string"
  ? { url: u, method: init.method || "GET", headers: new Headers(init.headers || {}), json: async () => JSON.parse(init.body) }
  : u);
function namespace(kind, Cls) {
  return {
    idFromName: (n) => n,
    get(n) {
      if (!objects[kind].has(n)) { objects[kind].set(n, { sockets: new Set(), st: storage(), obj: null, Cls }); }
      const o = objects[kind].get(n);
      if (!o.obj) {
        const ctx = {
          storage: o.st,
          acceptWebSocket: (ws) => { ws.room = o; o.sockets.add(ws); },
          getWebSockets: () => [...o.sockets],
          waitUntil: (p) => pending.push(p),
        };
        o.obj = new Cls(ctx, env);
      }
      return { fetch: async (u, init) => { if (kind === "LOBBY") lobbyRequests++; return o.obj.fetch(asReq(u, init)); } };
    },
  };
}
env.ROOMS = namespace("ROOMS", W.Room);
env.LOBBY = namespace("LOBBY", W.Lobby);
env.ASSETS = { fetch: async () => new FakeResponse("asset") };
const settle = async () => { while (pending.length) await Promise.all(pending.splice(0)); };
const sleepAll = () => { for (const o of objects.ROOMS.values()) o.obj = null; for (const o of objects.LOBBY.values()) o.obj = null; };

async function connect(path, name, extra = "") {
  NOW += 1000;
  const res = await W.default.fetch({
    url: `https://dd.example/ws/${path}?name=${encodeURIComponent(name)}${extra}`,
    method: "GET",
    headers: new Headers({ Upgrade: "websocket" }),
  }, env);
  await settle();
  const ws = res.webSocket;
  const hello = ws?.inbox.find((m) => m.t === "hello") || null;
  const roomKey = hello?.room || path;
  return {
    res, ws, name, hello, roomKey,
    get msgs() { return ws?.inbox || []; },
    send(m) {
      const o = objects.ROOMS.get(roomKey);
      if (!o.obj) env.ROOMS.get(roomKey);
      o.obj.webSocketMessage(ws.peer, JSON.stringify(m));
    },
    async leave() {
      const o = objects.ROOMS.get(roomKey);
      if (!o.obj) env.ROOMS.get(roomKey);
      o.sockets.delete(ws.peer);
      o.obj.webSocketClose(ws.peer, 1000);
      await settle();
    },
  };
}
async function lobbyList() {
  const r = await W.default.fetch({ url: "https://dd.example/lobby", method: "GET", headers: new Headers() }, env);
  return (await r.json()).rooms;
}

try {
  // 1a. Two players join with no room code and meet in WORLD1
  const ana = await connect("WORLD", "Ana");
  const ben = await connect("WORLD", "Ben");
  if (!ana.hello || ana.hello.world !== "world:main" || ana.hello.copy !== 1 || ana.hello.room !== "WORLD1") {
    fail(`Ana hello wrong: ${JSON.stringify(ana.hello)}`);
  } else if (!ben.hello || ben.hello.world !== "world:main" || ben.hello.copy !== 1 || ben.hello.room !== "WORLD1"
    || ben.hello.host !== ana.hello.id || ben.hello.peers.length !== 1 || ben.hello.peers[0].name !== "Ana") {
    fail(`Ben hello wrong: ${JSON.stringify(ben.hello)}`);
  } else if (!ana.msgs.some((m) => m.t === "join" && m.name === "Ben")) {
    fail("Ana wasn't told Ben joined WORLD1");
  } else {
    ok("two players join /ws/WORLD with no code and meet in world:main copy 1 (WORLD1)");
  }

  // 1b. World copies make 0 lobby requests, set no lobby alarm, and reject pub toggles
  if (lobbyRequests !== 0) fail(`world joins made ${lobbyRequests} lobby requests (want 0)`);
  if (objects.ROOMS.get("WORLD1").st.alarm !== null) fail("WORLD1 set an unnecessary lobby alarm");
  ana.send({ t: "pub", on: true });
  await settle();
  if ((await lobbyList()).length !== 0) fail("host toggled WORLD1 into the public room list");
  if (ana.msgs.some((m) => m.t === "pub")) fail("WORLD1 broadcast a pub toggle");
  ok("world copies stay unlisted in /lobby with zero lobby requests or alarms");

  // 1c. Fill WORLD1 to 8, then verify 9th and 10th land in WORLD2
  const copy1 = [ana, ben];
  for (let i = 3; i <= 8; i++) copy1.push(await connect("WORLD", "P" + i));
  if (copy1[7].hello.copy !== 1 || copy1[7].hello.peers.length !== 7) {
    fail(`8th player didn't fill WORLD1: ${JSON.stringify(copy1[7].hello)}`);
  }
  const p9 = await connect("WORLD", "P9");
  const p10 = await connect("WORLD", "P10");
  if (!p9.hello || p9.hello.world !== "world:main" || p9.hello.copy !== 2 || p9.hello.room !== "WORLD2"
    || p9.hello.peers.length !== 0 || p9.hello.host !== p9.hello.id) {
    fail(`9th player didn't overflow cleanly to WORLD2: ${JSON.stringify(p9.hello)}`);
  } else if (!p10.hello || p10.hello.copy !== 2 || p10.hello.room !== "WORLD2" || p10.hello.peers.length !== 1) {
    fail(`10th player didn't join P9 in WORLD2: ${JSON.stringify(p10.hello)}`);
  } else {
    ok("9th player opens world:main copy 2 (WORLD2) and 10th joins them there");
  }

  // 1d. Surviving sleep/wake: someone leaves WORLD1 -> next /ws/WORLD fills the open slot in WORLD1
  sleepAll();
  await copy1[2].leave();
  const p11 = await connect("WORLD", "P11");
  if (!p11.hello || p11.hello.copy !== 1 || p11.hello.room !== "WORLD1" || p11.hello.peers.length !== 7) {
    fail(`after a leave in WORLD1, next join got: ${JSON.stringify(p11.hello)}`);
  } else {
    ok("leaving WORLD1 frees its slot for the next /ws/WORLD player (even after hibernation)");
  }

  // 1e. Concurrent joins around the cap never put > 8 in any copy
  await p11.leave();
  const burst = await Promise.all([connect("WORLD", "RaceA"), connect("WORLD", "RaceB"), connect("WORLD", "RaceC")]);
  const w1Count = objects.ROOMS.get("WORLD1").sockets.size;
  const w2Count = objects.ROOMS.get("WORLD2").sockets.size;
  if (w1Count !== 8 || w2Count !== 4 || burst.filter((c) => c.hello.copy === 1).length !== 1) {
    fail(`concurrent burst misrouted: WORLD1=${w1Count}, WORLD2=${w2Count}`);
  } else {
    ok("concurrent joins at the 8-player boundary never overfill WORLD1");
  }

  // 1f. Direct /ws/WORLD1?pub=1 still stays unlisted
  const direct = await connect("WORLD1", "Dir", "&pub=1");
  if (!direct.ws.inbox.some((m) => m.t === "full")) fail("direct /ws/WORLD1 ignored the 8-player cap");
  if ((await lobbyList()).length !== 0) fail("direct /ws/WORLD1?pub=1 leaked into /lobby");

  // 1g. Private and public rooms still work completely separately
  const prv1 = await connect("PRV42", "Cy", "&pub=0");
  const prv2 = await connect("PRV42", "Dee");
  if (!prv1.hello || prv1.hello.world || prv2.hello.peers.length !== 1) {
    fail("private room broke alongside world:main");
  }
  const pub1 = await connect("PUB42", "Eve", "&pub=1");
  const listed = await lobbyList();
  if (listed.length !== 1 || listed[0].code !== "PUB42") {
    fail(`lobby should list only PUB42, got ${JSON.stringify(listed)}`);
  } else {
    ok("private and public rooms stay separate from world:main");
  }

  // clean up
  for (const c of [ana, ben, ...copy1.slice(3), p9, p10, ...burst, prv1, prv2, pub1]) await c.leave();
} catch (e) {
  fail(`server: ${e.stack || e.message}`);
}
globalThis.Response = RealResponse;
Date.now = realNow;

/* ---------- 2. game client & UI ---------- */
try {
  const { bootGame } = await import("./headless.mjs");
  const urls = [], sent = [], replaced = [];
  globalThis.location = { protocol: "https:", host: "dd.example", href: "https://dd.example/" };
  globalThis.history = { replaceState(_s, _t, u) { replaced.push(String(u)); } };
  globalThis.WebSocket = class {
    constructor(u) { urls.push(u); this.readyState = 1; }
    send(s) { sent.push(JSON.parse(s)); }
    close() {}
  };
  const m = await bootGame();
  const S = await import("../src/game/00-scene.js");
  const { ui } = await import("../src/game/ctx.js");
  const ON = m["23"], net = S.net, api = ui.gameApi.current;

  if (!api.netJoinWorld) fail("ui.gameApi has no netJoinWorld");
  api.netJoinWorld("Ana");
  if (!/^wss:\/\/dd\.example\/ws\/WORLD\?name=Ana$/.test(urls[0] || "")) {
    fail(`netJoinWorld socket URL wrong: ${urls[0]}`);
  }
  if (replaced.some((u) => u.includes("room="))) {
    fail(`netJoinWorld wrote a room code into the URL: ${replaced.join(", ")}`);
  }
  ON.netMsg({ t: "hello", id: "A", host: "A", pub: false, world: "world:main", copy: 2, room: "WORLD2", peers: [] });
  if (net.state !== "on" || net.world !== "world:main" || net.copy !== 2 || net.room !== "WORLD2") {
    fail(`hello didn't set world state: state=${net.state} world=${net.world} copy=${net.copy} room=${net.room}`);
  }
  sent.length = 0;
  api.netSetPub(true);
  if (sent.some((x) => x.t === "pub")) fail("client sent a pub toggle inside world:main");
  api.netLeave();
  if (net.state !== "off" || net.world || net.copy) fail("netLeave didn't clear world/copy");
  ok("client netJoinWorld connects to /ws/WORLD with no room code, tracks copy, blocks pub toggle, clears on leave");

  // OnlinePanel SSR
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: false, logLevel: "silent", appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const { OnlinePanel } = await vite.ssrLoadModule("/src/ui/OnlinePanel.jsx");
    const props = (n, extra) => ({ net: n, api: { current: api }, name: "Ana", setName() {}, head: {}, btn: () => ({}), ...extra });

    const off = renderToString(React.createElement(OnlinePanel, props({ state: "off", peers: new Map() }, { initialRooms: [] })));
    if (!off.includes('data-join-world="1"') || !off.includes("JOIN WORLD") || !off.includes("OPEN ROOMS")) {
      fail("OnlinePanel disconnected view missing JOIN WORLD or OPEN ROOMS");
    }
    const worldOn = renderToString(React.createElement(OnlinePanel, props({
      state: "on", room: "WORLD2", world: "world:main", copy: 2, id: "A", host: "A", pub: false, peers: new Map(),
    })));
    if (!worldOn.includes('data-world-copy="2"') || !worldOn.includes("WORLD · COPY <!-- -->2")
      || !worldOn.includes("LEAVE WORLD") || worldOn.includes("COPY INVITE LINK") || worldOn.includes("data-pub-room")) {
      fail("OnlinePanel world view wrong");
    }
    const roomOn = renderToString(React.createElement(OnlinePanel, props({
      state: "on", room: "PRV42", world: "", copy: 0, id: "A", host: "A", pub: false, peers: new Map(),
    })));
    if (!roomOn.includes("LEAVE ROOM") || !roomOn.includes("COPY INVITE LINK")) {
      fail("OnlinePanel regular room view regressed");
    }
    ok("OnlinePanel renders JOIN WORLD, WORLD · COPY N (no invite link/pub toggle), and keeps room UI intact");
  } finally {
    await vite.close();
  }
} catch (e) {
  fail(`game: ${e.stack || e.message}`);
}

console.log(fails ? `\n${fails} worldjoin check(s) failed` : "\nall worldjoin checks passed");
process.exit(fails ? 1 : 0);
