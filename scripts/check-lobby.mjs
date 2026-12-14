// Open rooms list (Dec 14, 2026: "when a player creates a room, any other player who goes to Online can see it and
// just click to join ... by default anyone can join, but the host can make it private so only the code works").
// Headless, two parts:
//  1. SERVER: the real worker/index.js (Room + Lobby Durable Objects) on a small fake of the Workers runtime, with
//     several clients: a public room shows in /lobby with its host and player count; a second client sees it and
//     joins with the code from the list; a private room never shows but joins by code; the host switching to
//     private takes it off the list (a guest can't); full rooms show as full; the last player leaving, or a room
//     going quiet for 11 minutes, takes it off; an empty room re-entered later is a fresh, private room.
//  2. GAME: netJoin only asks for a public room when creating one, the server's hello / pub messages set the
//     game's flag, netSetPub only sends for the host, and the Online menu renders the list (JOIN / FULL), the
//     PUBLIC toggle when creating, and the host's switch.
// Exit code 1 on any failure.   npm run check:lobby
import { readFileSync } from "node:fs";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);

/* ---------- a small fake of the Cloudflare Workers runtime ---------- */
let NOW = Date.UTC(2026, 11, 14, 4, 0, 0);
const realNow = Date.now;
Date.now = () => NOW;
const RealResponse = globalThis.Response;
class FakeResponse {
  constructor(body = null, init = {}) { this.body = body; this.status = init.status ?? 200; this.webSocket = init.webSocket || null; this.headers = new Headers(init.headers || {}); this.ok = this.status >= 200 && this.status < 300; }
  async json() { return JSON.parse(this.body); }
  async text() { return String(this.body ?? ""); }
}
globalThis.Response = FakeResponse;
const pending = [];   // ctx.waitUntil work
class FakeSocket {
  constructor() { this.peer = null; this.inbox = []; this.closed = false; this.att = null; this.room = null; }
  send(s) { if (this.closed) throw new Error("closed"); this.peer.inbox.push(JSON.parse(s)); }
  close() { this.closed = true; if (this.room) this.room.sockets.delete(this); }
  serializeAttachment(v) { this.att = JSON.parse(JSON.stringify(v)); }
  deserializeAttachment() { return this.att; }
}
globalThis.WebSocketPair = class { constructor() { const a = new FakeSocket(), b = new FakeSocket(); a.peer = b; b.peer = a; this[0] = a; this[1] = b; } };
function storage() {
  const m = new Map();
  return {
    m, alarm: null,
    async get(k) { if (Array.isArray(k)) return new Map(k.filter((x) => m.has(x)).map((x) => [x, structuredClone(m.get(x))])); return structuredClone(m.get(k)); },
    async put(k, v) { if (typeof k === "object") for (const [a, b] of Object.entries(k)) m.set(a, structuredClone(b)); else m.set(k, structuredClone(v)); },
    async delete(k) { for (const x of Array.isArray(k) ? k : [k]) m.delete(x); },
    async list({ prefix = "" } = {}) { return new Map([...m.keys()].filter((x) => x.startsWith(prefix)).sort().map((x) => [x, structuredClone(m.get(x))])); },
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
// every object here is in one process, so an object "sleeping" (hibernation) is simulated by making a new one
function namespace(kind, Cls) {
  return {
    idFromName: (n) => n,
    get(n) {
      if (!objects[kind].has(n)) { const sockets = new Set(); const st = storage(); objects[kind].set(n, { sockets, st, obj: null, Cls }); }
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

// a player's game connecting to /ws/<code>
async function connect(code, name, pub) {
  NOW += 1000;   // players arrive a second apart (the host is the longest-connected one)
  const q = pub === undefined ? "" : `&pub=${pub ? 1 : 0}`;
  const res = await W.default.fetch({ url: `https://dd.example/ws/${code}?name=${encodeURIComponent(name)}${q}`, method: "GET", headers: new Headers({ Upgrade: "websocket" }) }, env);
  await settle();
  const ws = res.webSocket;
  const c = {
    ws, name, code, get msgs() { return ws.inbox; },
    hello: ws.inbox.find((m) => m.t === "hello"),
    full: ws.inbox.some((m) => m.t === "full"),
    room: objects.ROOMS.get(code),
    send(m) { const o = objects.ROOMS.get(code); if (!o.obj) env.ROOMS.get(code); o.obj.webSocketMessage(ws.peer, JSON.stringify(m)); },
    async leave() { const o = objects.ROOMS.get(code); if (!o.obj) env.ROOMS.get(code); o.sockets.delete(ws.peer); o.obj.webSocketClose(ws.peer, 1000); await settle(); },
  };
  return c;
}
async function lobby() {
  const r = await W.default.fetch({ url: "https://dd.example/lobby", method: "GET", headers: new Headers() }, env);
  if (r.headers.get("cache-control") !== "no-store") fail("the room list can be cached (it must say no-store)");
  return (await r.json()).rooms;
}
const listed = async (code) => (await lobby()).find((r) => r.code === code);

/* ---------- 1. server ---------- */
try {
  if ((await lobby()).length !== 0) fail("a new lobby isn't empty");

  // public room: created by Ana, shows in the list
  const ana = await connect("PUB01", "Ana", true);
  if (!ana.hello || ana.hello.pub !== true) fail("creating a public room: hello doesn't say it's public");
  let row = await listed("PUB01");
  if (!row) fail("a new public room isn't in the list");
  else if (row.host !== "Ana" || row.n !== 1 || row.max !== 8 || row.full) fail(`public room listed wrong: ${JSON.stringify(row)}`);
  else ok("a public room shows in Online with its host's name and 1/8");

  // Ben opens Online, sees it, joins with the code from the list (no pub param, as the game does)
  const seen = await lobby();
  const pick = seen.find((r) => r.host === "Ana");
  const ben = await connect(pick.code, "Ben");
  if (!ben.hello || ben.hello.host !== ana.hello.id || ben.hello.peers.length !== 1) fail("joining from the list didn't land in Ana's room");
  if (!ana.msgs.some((m) => m.t === "join" && m.name === "Ben")) fail("Ana wasn't told Ben joined");
  if (ben.hello.pub !== true) fail("a guest joining a public room isn't told it's public");
  row = await listed("PUB01");
  if (!row || row.n !== 2) fail(`after Ben joined the list says ${row && row.n} players, not 2`);
  else ok("a second player sees it, joins from the list, and the count goes to 2/8");

  // private room: hidden, but the code works
  const cy = await connect("PRV01", "Cy", false);
  if (await listed("PRV01")) fail("a private room shows in the list");
  const dee = await connect("PRV01", "Dee");
  if (!dee.hello || dee.hello.peers.length !== 1 || dee.hello.pub !== false) fail("joining a private room by code didn't work");
  if (await listed("PRV01")) fail("a private room showed up once a second player joined");
  ok("a private room stays out of the list and joins by code");

  // a guest can't change it; the host can, both ways, and everyone hears about it
  ben.send({ t: "pub", on: false });
  await settle();
  if (!(await listed("PUB01"))) fail("a guest (not the host) made the room private");
  ana.send({ t: "pub", on: false });
  await settle();
  if (await listed("PUB01")) fail("the host made the room private but it's still listed");
  if (!ben.msgs.some((m) => m.t === "pub" && m.on === false)) fail("players weren't told the room went private");
  cy.send({ t: "pub", on: true });
  await settle();
  row = await listed("PRV01");
  if (!row || row.n !== 2 || row.host !== "Cy") fail("the host made a private room public but it isn't listed right");
  ana.send({ t: "pub", on: true });
  await settle();
  ok("only the host switches public / private, the list follows, and the room is told");

  // privacy survives the room object sleeping between messages
  sleepAll();
  const eve = await connect("PUB01", "Eve");
  if (!eve.hello || eve.hello.pub !== true || (await listed("PUB01")).n !== 3) fail("after the room slept it forgot it was public");
  ana.send({ t: "pub", on: false });   // a fresh object, so the host check has to read the sockets again
  await settle();
  if (await listed("PUB01")) fail("after sleeping the host couldn't make the room private");
  ana.send({ t: "pub", on: true });
  await settle();
  ok("a room remembers it's public after its server object sleeps");

  // full: 8 players listed as full, a 9th turned away
  const crowd = [];
  for (let i = 0; i < 5; i++) crowd.push(await connect("PUB01", "P" + i));
  row = await listed("PUB01");
  if (!row || row.n !== 8 || !row.full) fail(`a full room is listed as ${JSON.stringify(row)}`);
  const late = await connect("PUB01", "Late");
  if (!late.full) fail("a 9th player wasn't turned away");
  if ((await listed("PUB01")).n !== 8) fail("a turned-away player changed the count");
  const order = await lobby();
  if (order[order.length - 1].code !== "PUB01") fail("a full room isn't listed after the open ones");
  ok("a full room shows FULL (and goes to the bottom); a 9th player is turned away");

  // host leaves: the next player takes over and the list shows the new host
  await ana.leave();
  row = await listed("PUB01");
  if (!row || row.host !== "Ben" || row.n !== 7 || row.full) fail(`after the host left the list says ${JSON.stringify(row)}`);
  ben.send({ t: "pub", on: false });
  await settle();
  if (await listed("PUB01")) fail("the new host couldn't make the room private");
  ben.send({ t: "pub", on: true });
  await settle();
  ok("when the host leaves, the next player is host in the list and can switch it");

  // everyone leaves: gone from the list; coming back later with the code makes a fresh private room
  for (const c of [ben, eve, ...crowd]) await c.leave();
  if (await listed("PUB01")) fail("an empty room is still listed");
  const back = await connect("PUB01", "Fay");
  if (back.hello.pub !== false || (await listed("PUB01"))) fail("an empty room re-entered by code (or an old invite link) came back public");
  await back.leave();
  ok("the last player leaving takes the room off; an empty room re-entered by code is a new private room");

  // heartbeat: a room keeps its listing alive; a room that stops reporting is dropped after 11 minutes
  const gus = await connect("PUB02", "Gus", true);
  const ro = objects.ROOMS.get("PUB02");
  if (!(ro.st.alarm > NOW)) fail("a new room didn't set its lobby heartbeat");
  for (let i = 0; i < 4; i++) { NOW = ro.st.alarm; await ro.obj.alarm(); await settle(); }   // 20 minutes
  if (!(await listed("PUB02"))) fail("a live room fell off the list (heartbeat not kept)");
  NOW += 12 * 60 * 1000;   // its server went away without saying (no heartbeat, no leave)
  if (await listed("PUB02")) fail("a room not heard from in 12 minutes is still listed");
  if ([...objects.LOBBY.get("lobby").st.m.keys()].includes("r:PUB02")) fail("a stale room wasn't swept out of storage");
  await gus.leave();
  ok("live rooms stay listed; a room not heard from in 11 minutes is dropped");

  // request budget: listing and joining are a handful of requests, and game messages never reach the lobby
  const r0 = lobbyRequests;
  const h = await connect("PUB03", "Hal", true);
  const i2 = await connect("PUB03", "Ivy");
  for (let k = 0; k < 500; k++) { h.send({ t: "s", x: k }); i2.send({ t: "s", x: k }); h.send({ t: "w", k }); i2.send({ t: "ping", c: k }); }
  await settle();
  if (lobbyRequests - r0 !== 2) fail(`two joins and 2000 game messages made ${lobbyRequests - r0} lobby requests (want 2)`);
  else ok("game messages never touch the lobby: two joins = two lobby updates, 2,000 messages = none");
  await h.leave(); await i2.leave();

  // junk is ignored
  const lob = env.LOBBY.get("lobby");
  const bad = await lob.fetch("https://lobby/update", { method: "POST", body: "{nope" });
  if (bad.status !== 400) fail("the lobby took a broken update");
  await lob.fetch("https://lobby/update", { method: "POST", body: JSON.stringify({ code: "ZZ<b>", pub: true, n: 1, max: 8, host: "<img src=x>" }) });
  row = await listed("ZZB");
  if (!row || /[<>]/.test(row.host + row.code)) fail("names and codes in the list aren't cleaned");
  else ok("the list cleans names and codes and ignores broken updates");
} catch (e) { fail(`server: ${e.stack || e.message}`); }
globalThis.Response = RealResponse;
Date.now = realNow;

/* ---------- 2. game ---------- */
try {
  const { bootGame } = await import("./headless.mjs");
  const urls = [], sent = [];
  globalThis.location = { protocol: "https:", host: "dd.example", href: "https://dd.example/" };
  globalThis.history = { replaceState() {} };
  globalThis.WebSocket = class { constructor(u) { urls.push(u); this.readyState = 1; } send(s) { sent.push(JSON.parse(s)); } close() {} };
  const m = await bootGame();
  const S = await import("../src/game/00-scene.js");
  const { ui } = await import("../src/game/ctx.js");
  const ON = m["23"], net = S.net, api = ui.gameApi.current;
  if (!api.netSetPub) fail("the game API has no netSetPub");
  api.netJoin("NEW01", "Ana", true);
  api.netJoin("NEW02", "Ana", false);
  api.netJoin("OLD01", "Ana");
  if (!/\/ws\/NEW01\?name=Ana&pub=1$/.test(urls[0]) || !/&pub=0$/.test(urls[1]) || /pub=/.test(urls[2])) fail(`join addresses: ${urls.join(" | ")}`);
  else ok("creating asks for public or private; joining an existing room by code or from the list doesn't touch it");
  ON.netMsg({ t: "hello", id: "A", host: "A", pub: true, peers: [] });
  if (net.state !== "on" || net.pub !== true) fail("hello didn't set the room as public");
  sent.length = 0;
  api.netSetPub(false);
  if (!sent.some((x) => x.t === "pub" && x.on === false)) fail("the host's switch didn't send to the server");
  ON.netMsg({ t: "pub", on: false });
  if (net.pub !== false) fail("the server's 'private now' didn't reach the game");
  net.host = "B"; sent.length = 0;
  api.netSetPub(true);
  if (sent.some((x) => x.t === "pub")) fail("a guest's game sent a public/private switch");
  api.netLeave();
  if (net.pub !== false || net.state !== "off") fail("leaving left the room flagged public");
  ok("hello / pub messages set the game's flag; only the host's game sends the switch");
  for (const f of ["src/game/31-online-sync.js", "src/game/35-step.js"]) {
    try { if (/lobby/i.test(readFileSync(new URL("../" + f, import.meta.url), "utf8"))) fail(`${f} talks to the lobby (only the Online menu should)`); } catch { /* file not there */ }
  }

  // the Online menu
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const { OnlinePanel, LOBBY_POLL_MS } = await vite.ssrLoadModule("/src/ui/OnlinePanel.jsx");
    const props = (n, extra) => ({ net: n, api: { current: api }, name: "Ana", setName() {}, head: {}, btn: () => ({}), ...extra });
    const rooms = [{ code: "AAAAA", host: "Ben", n: 3, max: 8, full: false }, { code: "BBBBB", host: "Cy", n: 8, max: 8, full: true }];
    const off = renderToString(React.createElement(OnlinePanel, props({ state: "off", peers: new Map() }, { initialRooms: rooms })));
    if (!off.includes("OPEN ROOMS") || !off.includes('data-join="AAAAA"') || off.includes('data-join="BBBBB"') || !/FULL/.test(off)) fail("the open rooms list doesn't show JOIN for open rooms and FULL for full ones");
    if (!off.includes("Ben&#x27;s room") || !off.includes("3<!-- -->/<!-- -->8")) fail("a listed room doesn't show its host and player count");
    if (!off.includes('data-pub-new="1"')) fail("new rooms aren't public by default");
    const empty = renderToString(React.createElement(OnlinePanel, props({ state: "off", peers: new Map() }, { initialRooms: [] })));
    if (!empty.includes("No open rooms right now")) fail("an empty list has no message");
    const hostView = renderToString(React.createElement(OnlinePanel, props({ state: "on", room: "AAAAA", id: "A", host: "A", pub: true, peers: new Map() })));
    if (!/<button[^>]*data-pub-room="1"/.test(hostView)) fail("the host doesn't get a public/private switch in the room");
    const guestView = renderToString(React.createElement(OnlinePanel, props({ state: "on", room: "AAAAA", id: "B", host: "A", pub: false, peers: new Map() })));
    if (/<button[^>]*data-pub-room/.test(guestView) || !guestView.includes("PRIVATE ROOM")) fail("a guest gets the switch, or isn't shown the room is private");
    if (!(LOBBY_POLL_MS >= 3000)) fail(`the menu asks for the list every ${LOBBY_POLL_MS} ms (too often for the free plan)`);
    if (!fails) ok(`the Online menu shows open rooms (JOIN / FULL), PUBLIC by default, and the host's switch; it refreshes every ${LOBBY_POLL_MS / 1000} s while open`);
  } finally { await vite.close(); }
} catch (e) { fail(`game: ${e.stack || e.message}`); }

const wr = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
if (!/class_name = "Lobby"/.test(wr) || !/new_sqlite_classes = \["Lobby"\]/.test(wr)) fail("wrangler.toml doesn't set up the Lobby object");

console.log(fails ? `\n${fails} lobby check(s) failed` : "\nall lobby checks passed");
process.exit(fails ? 1 : 0);
