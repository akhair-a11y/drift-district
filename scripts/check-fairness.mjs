// Online plan 40.2 (stage 40 gate, npm run check:fairness): passive mode and the griefing rules.
// Server (worker/passive.js through the real World and its routes, a fake clock):
//   the toggle and its 2-minute cooldown (either way), guests (signed out) refused; no mission start or invite
//   accept while passive (declining still answers); the raid hook (39.3): no switching on during a raid or within
//   5 minutes of one, and a raid switches passive off; a repeat kill of the same player by the same killer within 5
//   minutes drops no cash bag, after 5 minutes it drops again (every kill counts); a passive victim or killer drops
//   no bag; an owned car whose owner logged off goes home (35.3: sign-out and 3 minutes with no word).
// Game (the real game booted headless, its API calls answered by the same World):
//   guests: no toggle, no request, nothing gated; signed in: the toggle, the client's cooldown (no request sent),
//   my state carries ps while passive; no damage either way (shots, melee, a blast, my hits on their car, their hits
//   on me) when I'm passive and when they are, and it all works when neither is; bullets pass through a passive
//   friend and lock-on skips them; inside a minigame passive doesn't apply; no job starts while passive; the raid
//   hook blocks switching on; a friend's name tag turns ghost blue while they're passive; a friend who leaves takes
//   their car out of the world.
// Exit code 1 on any failure.
import { makeWorld } from "./worker-harness.mjs";
import { PASSIVE } from "../worker/passive.js";
import { OFF_MS } from "../worker/vehicles.js";

let fails = 0;
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => { if (c) ok(m); else { fails++; console.log("FAIL " + m + (info !== undefined ? ": " + JSON.stringify(info) : "")); } };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fails++; console.log(`FAIL ${name}: ${e.stack || e.message}`); } };

const W = await makeWorld();
const { world: WW, db, clock } = W;
const tick = (ms) => { clock.t += ms; };
const sign = async (n) => { const r = await W.call("/api/signup", { name: n, password: "long enough 40" }); return { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id }; };
const api = (u, path, body = {}) => W.raw(path, { token: u.token, ...body });
const A = await sign("Fair_A"), B = await sign("Fair_B"), C = await sign("Fair_C");

/* ---------------- server: the toggle ---------------- */
await guard("server toggle", async () => {
  let r = await api(A, "/api/passive");
  expect(r.status === 200 && r.json.ok && r.json.on === false && r.json.wait === 0, "status: off, can switch now", r.json);
  r = await W.raw("/api/passive", { on: true });
  expect(r.status === 401 && !r.json.ok, "signed out (a guest): refused", r.json);
  r = await api(A, "/api/passive", { on: true });
  expect(r.status === 200 && r.json.on === true && r.json.wait === PASSIVE.cooldownMs, "switched on; the next switch waits 2 minutes", r.json);
  r = await api(A, "/api/passive", { on: true });
  expect(r.status === 200 && r.json.on === true && r.json.again, "asking for what you have: no change, no cost", r.json);
  r = await api(A, "/api/passive", { on: false });
  expect(r.status === 429 && r.json.on === true && /2:00/.test(r.json.error), "switching off at once: refused (cooldown 2:00)", r.json);
  tick(PASSIVE.cooldownMs - 1000);
  r = await api(A, "/api/passive", { on: false });
  expect(r.status === 429 && r.json.on === true && r.json.wait === 1000, "1:59 later: still refused", r.json);
  tick(1000);
  r = await api(A, "/api/passive", { on: false });
  expect(r.status === 200 && r.json.on === false, "2:00 later: off", r.json);
  r = await api(A, "/api/passive", { on: true });
  expect(r.status === 429, "and on again at once: refused (the cooldown runs both ways)", r.json);
  r = await api(A, "/api/passive", { on: "yes" });
  expect(r.status === 200 && r.json.on === false && !r.json.again, "a non-boolean on: just the status", r.json);
});

/* ---------------- server: no missions while passive ---------------- */
await guard("server missions", async () => {
  tick(PASSIVE.cooldownMs);
  let r = await api(B, "/api/passive", { on: true });
  expect(r.json.on === true, "B passive", r.json);
  r = await api(B, "/api/mission/start", { id: "test-mission" });
  expect(r.status === 403 && r.json.passive && /passive/i.test(r.json.error), "start a job while passive: refused", r.json);
  r = await api(B, "/api/mission/accept", { ref: "abcdef", accept: true });
  expect(r.status === 403 && r.json.passive, "accept an invite while passive: refused", r.json);
  r = await api(B, "/api/mission/accept", { ref: "abcdef", accept: false });
  expect(!r.json.passive, "declining an invite still goes through to the job board", r.json);
  r = await api(C, "/api/mission/start", { id: "test-mission" });
  expect(!r.json.passive, "a player who isn't passive isn't refused for it", r.json);
  tick(PASSIVE.cooldownMs);
  await api(B, "/api/passive", { on: false });
  r = await api(B, "/api/mission/start", { id: "test-mission" });
  expect(!r.json.passive, "passive off: no longer refused for it", r.json);
});

/* ---------------- server: the raid hook (39.3 calls it) ---------------- */
await guard("server raid hook", async () => {
  tick(PASSIVE.cooldownMs);
  await api(C, "/api/passive", { on: true });
  let s = WW.passive.raid(C.id, "start");
  expect(s.on === false && s.raid, "a raid starts: passive goes off at once", s);
  tick(PASSIVE.cooldownMs);
  let r = await api(C, "/api/passive", { on: true });
  expect(r.status === 409 && /raid/i.test(r.json.error) && r.json.on === false, "switching on during a raid: refused", r.json);
  tick(10 * 60000);
  WW.passive.raid(C.id, "end");
  r = await api(C, "/api/passive", { on: true });
  expect(r.status === 409 && /5 minutes/.test(r.json.error), "right after the raid: refused", r.json);
  tick(PASSIVE.raidMs - 1000);
  r = await api(C, "/api/passive", { on: true });
  expect(r.status === 409, "4:59 after the raid: still refused", r.json);
  tick(1000);
  r = await api(C, "/api/passive", { on: true });
  expect(r.status === 200 && r.json.on === true, "5 minutes after the raid: on", r.json);
  tick(PASSIVE.cooldownMs);
  r = await api(C, "/api/passive", { on: false });
  expect(r.status === 200 && r.json.on === false, "switching off never waits for a raid", r.json);
});

/* ---------------- server: repeat kills and passive bags ---------------- */
const fund = (u, n, src) => WW.wallet.change(u.id, n, "gift", "fair:" + src);
let ev = 0;
const die = async (u, killer) => (await api(u, "/api/loss", { kind: "death", id: "fairdeath" + ++ev, killer })).json;
await guard("server repeat kills", async () => {
  tick(PASSIVE.cooldownMs);
  fund(B, 20000, "b1");
  let r = await die(B, "Fair_A");
  expect(r.ok && r.lost > 0 && r.bag && r.bag.amount === Math.floor(r.lost / 2), "A kills B: half of B's loss drops as a bag", r);
  tick(60000);
  r = await die(B, "fair_a");
  expect(r.ok && r.lost > 0 && !r.bag && r.noBag, "A kills B again a minute later (any case): B still loses, no bag", r);
  r = await die(B, "Fair_C");
  expect(r.ok && r.bag, "C kills B (another killer): a bag", r);
  tick(4 * 60000);
  r = await die(B, "Fair_A");
  expect(r.ok && !r.bag, "A again 4 minutes after their last kill: no bag (every kill counts)", r);
  tick(PASSIVE.repeatMs + 1000);
  r = await die(B, "Fair_A");
  expect(r.ok && r.bag, "A again over 5 minutes after their last kill: a bag again", r);
  // a kill with no cash on the victim still counts
  const C0 = WW.wallet.balance(C.id).cash;
  if (C0 > 0) WW.wallet.change(C.id, C0, "deposit", "fair:bank");
  r = await die(C, "Fair_A");
  expect(r.ok && r.lost === 0 && !r.bag, "A kills C with no Cash on them: nothing lost", r);
  fund(C, 20000, "c1");
  tick(60000);
  r = await die(C, "Fair_A");
  expect(r.ok && r.lost > 0 && !r.bag, "A kills C a minute later (now carrying Cash): a repeat kill, no bag", r);
  const again = (await api(C, "/api/loss", { kind: "death", id: "fairdeath" + ev, killer: "Fair_B" })).json;
  expect(again.ok && again.again && !again.bag, "the same death reported again: taken once, no bag", again);
});
await guard("server passive bags", async () => {
  tick(PASSIVE.repeatMs + PASSIVE.cooldownMs);
  await api(B, "/api/passive", { on: true });
  let r = await die(B, "Fair_C");
  expect(r.ok && !r.bag, "a passive player's death with a killer named: no bag (nobody can hurt them)", r);
  tick(PASSIVE.cooldownMs);
  await api(B, "/api/passive", { on: false });
  await api(A, "/api/passive", { on: true });
  r = await die(B, "Fair_A");
  expect(r.ok && !r.bag, "a death whose named killer is passive: no bag", r);
  tick(PASSIVE.repeatMs + PASSIVE.cooldownMs);
  await api(A, "/api/passive", { on: false });
  r = await die(B, "Fair_A");
  expect(r.ok && r.bag, "both off again, 5 minutes on: a bag", r);
  r = await die(B, "Guest Racer");
  expect(r.ok && r.bag, "a guest's name as the killer: a bag (as before)", r);
});

/* ---------------- server: offline owners' cars go home ---------------- */
await guard("server offline cars", async () => {
  fund(A, 500000, "cars");
  const car = { key: "fair0001", model: "sedan", col: 0x2266aa, mods: {}, damage: 0, wanted: 0, flags: { street: true } };
  let r = (await api(A, "/api/car/register", { car })).json;
  const id = r.id;
  const state = async () => ((await api(A, "/api/cars")).json.cars || []).find((c) => c.id === id)?.state;
  expect(r.ok && (await state()) === "out", "A's registered car is out", r);
  tick(OFF_MS - 1000);
  expect((await state()) === "out", "2:59 with no word from A's game: still out");
  tick(2000);
  expect((await state()) === "home", "3 minutes with no word (A logged off): home");
  r = (await api(A, "/api/car/out", { id, at: "motel" })).json;
  await api(A, "/api/car/event", { id, trip: r.car && r.car.trip, kind: "home" });   // what signing out sends (owned-cars.js beforeSignOut)
  expect((await state()) === "home", "signing out: home at once");
});

/* ======================================================================= the game */
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const ACC = await import("../src/game/account.js");
const E = await import("../src/game/economy.js");
const PV = await import("../src/game/passive.js");
const PP = await import("../src/game/passive-pvp.js");
const ENG = await import("../src/game/missions/engine.js");
const CAT = await import("../src/game/missions/catalogue.js");
const CHB = await import("../src/game/chain-boom.js");
const MEL = await import("../src/game/19-melee-npc.js");
const DMG = await import("../src/game/10-damage-explosions.js");
const ui = (await import("../src/game/ctx.js")).ui;
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const S = m["35"], P = m["05"], CB = m["18"], ON = m["23"], SC = m["00"], V = m["04"], WL = m["11"];
const net = SC.net;
const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  const body = o && o.body ? JSON.parse(o.body) : undefined;
  calls.push({ path, body });
  const res = await W.raw(path, body);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
const store = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
E.configureEconomy({ fetch: fetchFake });
let wall = 1_900_000_000_000;
PV.configurePassive({ fetch: fetchFake, now: () => wall });
const later = (ms) => { wall += ms; tick(ms); };   // the game's wall clock and the server's together
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; CB.pl.hp = Math.max(CB.pl.hp, 1); WL.law.stars = 0; WL.law.heat = 0; S.step(1 / 60, t); } };
const sent = [];
const goOnline = () => { net.state = "on"; net.id = "me"; net.host = "me"; net.name = "Fair_G"; net.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} }; };
const goOffline = () => { for (const id of [...net.peers.keys()]) ON.removePeer(id); net.state = "off"; net.ws = null; };
const pvpSent = () => sent.filter((o) => o.t === "d" && (o.k === "pvp" || o.k === "carhit"));
const passiveCalls = () => calls.filter((c) => c.path === "/api/passive").length;
const proxyOf = (id) => SC.remoteTargets.find((p) => p.pvp && p.peer && p.peer.id === id);
V.ownCar.pos.x += 300; V.ownCar.group.position.copy(V.ownCar.pos);   // my own parked car out of the line of fire
const P0 = P.player.pos.clone();
const friendState = (extra = {}) => ({ t: "s", f: "fr", m: "f", p: [P0.x + 3, P0.y, P0.z], h: 0, sp: 0, w: 0, a: 0, ai: 0, tl: 0, ...extra });

await guard("game: guest", async () => {
  ACC.playAsGuest(); await settle();
  const n0 = passiveCalls();
  const r = await PV.setPassive(true);
  expect(!r.ok && /sign in/i.test(r.error) && passiveCalls() === n0 && !PV.passiveOn() && !PV.passiveUi().signed, "a guest: no passive mode, no request", r);
  goOnline(); ON.addPeer("fr", "Sam"); ON.peerState(friendState()); run(0.2);
  sent.length = 0;
  const st = ON.sendState();
  expect(!("ps" in st) && !PP.passiveBlocks("fr"), "a guest's state carries no passive flag and nothing is gated");
  const px = proxyOf("fr");
  CB.hitPed(px, 20, 1, 0, true);
  expect(pvpSent().length === 1, "a guest's shot at a friend goes out as before");
  goOffline();
});

await guard("game: toggle", async () => {
  const su = await ACC.signUp("Fair_G", "long enough 41");
  if (!su.ok) throw new Error("sign up failed " + JSON.stringify(su));
  await settle();
  expect(PV.passive.loaded && !PV.passive.on && PV.passiveUi().signed, "signed in: the state is read from the server (off)", PV.passiveUi());
  let r = await PV.setPassive(true); await settle();
  expect(r.ok && PV.passiveOn() && PV.passiveUi().wait === 120, "the toggle: on, next switch in 2:00", { r, ui: PV.passiveUi() });
  const n0 = passiveCalls();
  r = await PV.setPassive(false);
  expect(!r.ok && r.client && /2:00/.test(r.error) && passiveCalls() === n0 && PV.passiveOn(), "switching off at once: refused by the game, no request sent", r);
  goOnline(); ON.addPeer("fr", "Sam"); ON.peerState(friendState()); run(0.2);
  const st = ON.sendState();
  expect(st.ps === 1, "my state carries ps: 1 while passive", st.ps);
});

await guard("game: no damage either way (me passive)", async () => {
  sent.length = 0;
  const px = proxyOf("fr");
  expect(!!px, "the friend is in the target list");
  CB.hitPed(px, 30, 1, 0, true);
  MEL.meleeHit(px, { dmg: 12, kb: 3, knock: 0.2, react: "head" }, 1, 0);
  expect(pvpSent().length === 0, "my shot and my punch at them send nothing", pvpSent());
  CB.pl.hp = 100;
  ON.directMsg({ t: "d", f: "fr", k: "pvp", d: 40, dx: 0, dz: 1 });
  expect(CB.pl.hp === 100 && !(net.peers.get("fr").hitMeT > 0), "their shot at me: no damage, and it doesn't make them my killer", CB.pl.hp);
  CHB.peerBooms([P.player.pos.x + 1, P.player.pos.y, P.player.pos.z, 1, 0], PP.passiveBlocks("fr"));
  expect(CB.pl.hp === 100, "their explosion next to me: shown, no damage", CB.pl.hp);
  expect(CB.targetables().every((g) => g.ped !== px) && !CB.findAuto(30, false, false)?.ped?.pvp, "lock-on skips them");
  const o = px.pos.clone().add({ x: -1.5, y: 1.2, z: 0 }), dir = o.clone().set(1, 0, 0);   // from 1.5 m away, at their chest
  const h = CB.rayHit(o, dir, 30, "player");
  expect(!(h.kind === "ped" && h.obj === px), "a bullet passes through them", h.kind);
});

await guard("game: no damage either way (they're passive)", async () => {
  later(119000);
  const r = await PV.setPassive(false);
  later(1000);
  const r2 = await PV.setPassive(false); await settle();
  expect(!r.ok && r.client && r2.ok && !PV.passiveOn(), "1:59 later still refused; 2:00 later: off", { r, r2 });
  ON.peerState(friendState({ ps: 1 })); run(0.3);
  sent.length = 0;
  const px = proxyOf("fr");
  CB.hitPed(px, 30, 1, 0, true);
  MEL.meleeHit(px, { dmg: 12, kb: 3, knock: 0.2, react: "head" }, 1, 0);
  CB.pl.hp = 100;
  ON.directMsg({ t: "d", f: "fr", k: "pvp", d: 40, dx: 0, dz: 1 });
  expect(pvpSent().length === 0 && CB.pl.hp === 100, "a passive friend: my hits send nothing, theirs do nothing", { sent: pvpSent(), hp: CB.pl.hp });
  expect(ON.sendState().ps === undefined, "my state says I'm not passive");
  const tag = net.peers.get("fr").tag.material;
  expect(tag.color.getHex() === PP.PASSIVE_TAG.color && Math.abs(tag.opacity - PP.PASSIVE_TAG.opacity) < 1e-6, "their name tag: ghost blue, faded", { c: tag.color.getHex(), o: tag.opacity });
  ON.peerState(friendState()); run(0.3);
  expect(tag.color.getHex() === 0xffffff && tag.opacity === 1, "passive off: their name tag is white again");
});

await guard("game: neither passive (unchanged)", async () => {
  sent.length = 0;
  const px = proxyOf("fr");
  CB.hitPed(px, 30, 1, 0, true);
  expect(pvpSent().length === 1, "my shot at them goes out");
  CB.pl.hp = 100;
  ON.directMsg({ t: "d", f: "fr", k: "pvp", d: 40, dx: 0, dz: 1 });
  expect(CB.pl.hp < 100, "their shot hurts me", CB.pl.hp);
  CB.pl.hp = 100;
  const o = px.pos.clone().add({ x: -1.5, y: 1.2, z: 0 }), dir = o.clone().set(1, 0, 0);   // from 1.5 m away, at their chest
  const h = CB.rayHit(o, dir, 30, "player");
  expect(h.kind === "ped" && h.obj === px, "the same bullet as before hits them", h.kind);
  expect(CB.targetables().some((g) => g.ped === px), "lock-on can pick them");
});

await guard("game: cars", async () => {
  // their car: built from a driving state (my own, sent as theirs)
  const was = P.session.mode;
  P.session.mode = "drive"; V.car.pos.set(P0.x + 8, P0.y, P0.z);
  const mine = ON.sendState();
  P.session.mode = was;
  ON.peerState({ ...mine, f: "fr" }); run(0.3);
  const fr = net.peers.get("fr"), veh = fr.veh;
  expect(!!veh && SC.remoteVehs.includes(veh), "a friend driving: their car is in the world", !!veh);
  sent.length = 0;
  DMG.damageVehicle(veh, 20, veh.pos.x, veh.pos.z, true);
  expect(pvpSent().length === 1, "neither passive: my hit on their car goes out");
  ON.peerState({ ...mine, f: "fr", ps: 1 }); run(0.3);
  sent.length = 0;
  DMG.damageVehicle(veh, 20, veh.pos.x, veh.pos.z, true);
  expect(pvpSent().length === 0, "they're passive: my hit on their car sends nothing");
  ON.peerState({ ...mine, f: "fr" }); run(0.3);
  // a friend who leaves (logs off) takes their car with them
  ON.removePeer("fr"); run(0.2);
  expect(!SC.remoteVehs.includes(veh) && !SC.remoteVehs.some((v) => v.peerId === "fr") && !SC.remoteTargets.some((p) => p.peer && p.peer.id === "fr"),
    "the friend logs off: their car is gone from the world");
  ON.addPeer("fr", "Sam"); ON.peerState(friendState()); run(0.2);
});

await guard("game: minigames", async () => {
  later(120000);
  await PV.setPassive(true); await settle();
  PV.bindPassive({ busy: () => true });   // a minigame running for me (the activity manager's actBusy)
  sent.length = 0;
  CB.hitPed(proxyOf("fr"), 30, 1, 0, true);
  expect(PV.passiveOn() && !PV.passiveEff() && pvpSent().length === 1 && ON.sendState().ps === undefined,
    "in a minigame passive doesn't apply (my shot goes out, my state isn't passive)");
  const { actBusy } = await import("../src/game/activity.js");
  PV.bindPassive({ busy: () => actBusy() });
  expect(PV.passiveEff(), "the minigame over: passive again");
});

await guard("game: no jobs while passive", async () => {
  const def = CAT.allMissions()[0];
  const n0 = calls.filter((c) => c.path === "/api/mission/start").length;
  const r = await ENG.missions.start(def.id);
  expect(!r.ok && /passive/i.test(r.error) && calls.filter((c) => c.path === "/api/mission/start").length === n0, "starting a job while passive: refused by the game, no request", r);
});

await guard("game: raid hook", async () => {
  later(120000);
  PV.passiveRaid("start");
  expect(!PV.passiveOn(), "a raid starts: passive off");
  const n0 = passiveCalls();
  let r = await PV.setPassive(true);
  expect(!r.ok && /raid/i.test(r.error) && passiveCalls() === n0, "switching on during a raid: refused, no request", r);
  PV.passiveRaid("end");
  r = await PV.setPassive(true);
  expect(!r.ok && /5 minutes/.test(r.error), "right after it: refused", r);
  later(PASSIVE.raidMs);
  r = await PV.setPassive(true); await settle();
  expect(r.ok && PV.passiveOn(), "5 minutes on: allowed (the server had no raid for this account)", r);
});

await guard("game: sign out", async () => {
  await ACC.signOut(); await settle();
  expect(!PV.passiveOn() && !PV.passive.loaded && !PP.passiveBlocks("fr"), "signed out: passive forgotten, nothing gated");
});
goOffline();

console.log(fails ? `\n${fails} fairness check(s) failed` : "\nfairness OK");
process.exit(fails ? 1 : 0);
