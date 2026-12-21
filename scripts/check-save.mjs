// check:save (online plan 31.4): the signed-in player's save on the server, headless.
//  server: a new account loads no save; a save stores cleaned values (clamped numbers, unknown keys dropped, bad
//    weapon ids dropped); saves closer than 5 s are answered "wait" (a closing save still goes through); a stale or
//    signed-out token is refused; another account can't read it; an oversized look/cfg is dropped;
//  client (real game booted headless): gatherSave reads position, health, armour, weapons, look and settings;
//    load on sign-in applies health, armour, weapons and settings; saveNow sends only when something changed;
//    sign-out saves first; a guest makes no save call at all. Exit code 1 on any failure.   npm run check:save
import { makeWorld } from "./worker-harness.mjs";
import { bootGame } from "./headless.mjs";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

const W = await makeWorld();
const a = await W.call("/api/signup", { name: "Saver_1", password: "long enough 1" });
const b = await W.call("/api/signup", { name: "Saver_2", password: "long enough 2" });
let r = await W.call("/api/load", { token: a.token });
expect(r.ok && r.save === null, "a new account has no save", r);
// 36.1: a save gives back only the guns the server has as yours (worker/prices.js armory): Saver_1 owns these three
const aId = W.db.prepare("SELECT id FROM users WHERE name = 'Saver_1'").get().id;
for (const g of ["pistol", "smg", "shotgun"]) W.world.arms.grant(aId, g, "bought");
r = await W.call("/api/save", { token: a.token, data: { pos: { x: 12.5, y: 1, z: -40, h: 1.2 }, mode: "drive", hp: 250, armor: -5, stars: 9, weapons: { pistol: [12, 60], "../x": [1, 1], smg: ["a", 5], rifle: [30, 90], bat: [0, 0] }, look: { hair: 2 }, cfg: { mouseCam: true }, money: 999999, admin: 1 } });
expect(r.ok, "a save is stored", r);
r = await W.call("/api/load", { token: a.token });
const s = r.save || {};
expect(s.hp === 100 && s.armor === 0 && s.stars === 5, "numbers are clamped (health 100, armour 0, stars 5)", s);
expect(s.pos && s.pos.x === 12.5 && s.mode === "drive" && s.at > 0, "position, mode and the server's time are kept", s);
expect(!("money" in s) && !("admin" in s), "unknown keys are dropped (no money or admin from a browser)", s);
expect(s.weapons && s.weapons.pistol[0] === 12 && !s.weapons["../x"] && s.weapons.smg[0] === 0, "weapon ids checked, bad numbers zeroed", s.weapons);
expect(s.weapons && !s.weapons.rifle && s.weapons.bat && r.guns && r.guns.join() === "pistol,shotgun,smg", "36.1: a gun not owned on the server isn't given back (melee is); the load lists the owned guns", r);
expect(s.look && s.look.hair === 2 && s.cfg && s.cfg.mouseCam === true, "look and settings kept", s);
W.clock.t += 2000;
r = await W.call("/api/save", { token: a.token, data: { hp: 50 } });
expect(!r.ok && r.wait, "a second save within 5 s is answered wait", r);
r = await W.call("/api/save", { token: a.token, data: { hp: 50, pos: { x: 1, y: 0, z: 1, h: 0 } }, final: true });
expect(r.ok, "a closing save still goes through", r);
W.clock.t += 6000;
r = await W.call("/api/save", { token: a.token, data: { hp: 40, look: { big: "x".repeat(5000) } } });
r = await W.call("/api/load", { token: a.token });
expect(r.save.hp === 40 && !r.save.look, "an oversized look is dropped, the rest saved", r.save);
r = await W.call("/api/load", { token: b.token });
expect(r.ok && r.save === null, "another account can't see it", r);
r = await W.raw("/api/save", { token: "0".repeat(64), data: { hp: 1 } });
expect(r.status === 401 && !r.json.ok, "an unknown token can't save", r.json);
await W.call("/api/signout", { token: b.token });
r = await W.raw("/api/load", { token: b.token });
expect(r.status === 401, "a signed-out token can't load", r.json);

// ---- client side, in the real game
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const AC = await import("../src/game/account.js");
const SV = await import("../src/game/save.js");
const CB = m["18"], P = m["05"], LW = m["11"];
const calls = [];
const fetchW = async (url, init) => { calls.push(url); const res = await W.raw(url, JSON.parse(init.body)); return { json: async () => res.json, text: async () => res.text }; };
AC.configure({ fetch: fetchW, storage: globalThis.localStorage });
let beacons = 0;
SV.configureSaves({ fetch: fetchW, beacon: () => { beacons++; return false; } });
let cfgSet = null, lookSet = null;
ui.setCfg = (f) => { cfgSet = typeof f === "function" ? f({ old: 1 }) : f; };
ui.setLook = (f) => { lookSet = typeof f === "function" ? f({}) : f; };

// a guest: nothing at all
await AC.loadSession(); AC.playAsGuest();
calls.length = 0;
SV.startSaves();
await SV.saveNow(false); await SV.saveNow(true);
expect(calls.length === 0, "a guest makes no save or load call", calls);
// sign in: the save loads and applies
W.clock.t += 6000;
await W.call("/api/save", { token: a.token, data: { hp: 63, armor: 30, weapons: { shotgun: [4, 20] }, cfg: { mouseCam: false }, look: { hair: 5 } }, final: true });
calls.length = 0;
await AC.signIn("saver_1", "long enough 1");
for (let i = 0; i < 20 && !SV.saveState.loaded; i++) await new Promise((res) => setTimeout(res, 20));
expect(SV.saveState.loaded && calls.includes("/api/load"), "signing in loads the save", calls);
const PL = CB.pl;
expect(PL.hp === 63 && PL.armor === 30, "health and armour applied", [PL.hp, PL.armor]);
expect(PL.inv.shotgun && PL.inv.shotgun.owned && PL.inv.shotgun.res === 20, "weapons applied", PL.inv.shotgun);
expect(cfgSet && cfgSet.mouseCam === false && cfgSet.old === 1 && lookSet && lookSet.hair === 5, "settings merged and look applied through the shell", [cfgSet, lookSet]);
// gather and send
P.player.pos.set(33, 0, -21); PL.hp = 77; LW.law.stars = 2;
const g = SV.gatherSave();
expect(g.pos.x === 33 && g.hp === 77 && g.stars === 2 && g.weapons.shotgun, "gatherSave reads the running game", g);
W.clock.t += 6000;
calls.length = 0;
let res = await SV.saveNow(false);
expect(res.ok && calls.includes("/api/save"), "a save is sent", res);
calls.length = 0;
res = await SV.saveNow(false);
expect(res.same && calls.length === 0, "nothing sent when nothing changed", res);
const loaded = (await W.call("/api/load", { token: a.token })).save;
expect(loaded.hp === 77 && loaded.pos.x === 33 && loaded.stars === 2, "the server has the game's values", loaded);
// sign out saves first
PL.hp = 41; W.clock.t += 6000;
calls.length = 0;
await AC.signOut();
expect(calls[0] === "/api/save" && calls.includes("/api/signout"), "signing out saves before the session ends", calls);
const last = (await W.call("/api/signin", { name: "Saver_1", password: "long enough 1" }));
const fin = (await W.call("/api/load", { token: last.token })).save;
expect(fin.hp === 41, "the last save before sign-out is on the server", fin.hp);
expect(beacons === 0, "no beacon needed for an in-game sign-out", beacons);

console.log(fails ? `${fails} failure(s)` : "save checks passed");
process.exit(fails ? 1 : 0);
