// check:resume (online plan 32.3): where a signed-in player appears when they come back, headless.
//  rules (decideSpawn): back within 30 min, outdoors, no stars, no mission -> where you were; 30 min or more,
//  indoors, mid-mission or no save -> home; wanted and not in a safe place -> arrest; wanted at home -> no arrest;
//  game (applySpawn): resume moves you there on foot; home puts you at the home point; arrest runs the busted flow
//  (stars cleared after); a hook for homes (34) moves the home point; the server's /api/load gives its clock.
// Exit code 1 on any failure.   npm run check:resume
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

const m = await bootGame();
const R = await import("../src/game/resume.js");
const P = m["05"], LW = m["11"], LL = m["14"], S = m["35"];
const T = 1_800_000_000_000, MIN = 60000;
const base = { pos: { x: 40, y: 0, z: -60, h: 1 }, mode: "foot", out: true, hp: 90, stars: 0, at: T };

let d = R.decideSpawn(base, T + 10 * MIN);
expect(d.kind === "resume" && d.pos.x === 40 && d.pos.z === -60, "back after 10 min: where you were", d);
d = R.decideSpawn(base, T + 31 * MIN);
expect(d.kind === "home", "back after 31 min: home", d);
d = R.decideSpawn({ ...base, out: false }, T + MIN);
expect(d.kind === "home", "left from indoors: home", d);
d = R.decideSpawn({ ...base, mission: { id: "x" } }, T + MIN);
expect(d.kind === "home", "left mid-mission: home", d);
d = R.decideSpawn({ ...base, stars: 3 }, T + MIN);
expect(d.kind === "arrest" && d.stars === 3, "left while wanted: arrest", d);
d = R.decideSpawn({ ...base, stars: 3, home: true }, T + MIN);
expect(d.kind !== "arrest", "wanted but in your home: no arrest", d);
R.resumeHooks.inSafePlace = (s) => s.pos.x === 40;
d = R.decideSpawn({ ...base, stars: 2 }, T + MIN);
expect(d.kind !== "arrest", "a safe-place hook (homes, stage 34) prevents the arrest", d);
R.resumeHooks.inSafePlace = null;
d = R.decideSpawn(null, T);
expect(d.kind === "home", "no save: home", d);
d = R.decideSpawn({ ...base, pos: { x: NaN, z: 1 } }, T);
expect(d.kind === "home", "a broken position: home", d);
d = R.decideSpawn(base, T - 5 * MIN);
expect(d.kind === "home", "a save from the future (clock skew): home, not resume", d);

// in the game
const tick = (n = 1) => { for (let i = 0; i < n; i++) S.step(1 / 60, 0); };
LW.law.stars = 0;
d = R.applySpawn(base, T + 5 * MIN);
expect(d.kind === "resume" && Math.abs(P.player.pos.x - 40) < 0.01 && Math.abs(P.player.pos.z + 60) < 0.01 && P.session.mode === "foot", "resume puts you there, on foot", [P.player.pos.x, P.player.pos.z]);
d = R.applySpawn(base, T + 40 * MIN);
const hp = R.homePoint();
expect(d.kind === "home" && Math.abs(P.player.pos.x - hp.x) < 0.01 && Math.abs(P.player.pos.z - hp.z) < 0.01, "home puts you at the home point", [P.player.pos.x, P.player.pos.z, hp]);
R.resumeHooks.homeSpawn = () => ({ x: 12, z: 34, h: 0 });
d = R.applySpawn(base, T + 40 * MIN);
expect(Math.abs(P.player.pos.x - 12) < 0.01 && Math.abs(P.player.pos.z - 34) < 0.01, "a home hook (stage 34) moves the home point", [P.player.pos.x, P.player.pos.z]);
R.resumeHooks.homeSpawn = null;
d = R.applySpawn({ ...base, stars: 4 }, T + MIN);
expect(d.kind === "arrest" && LL.lastFate === "busted", "an arrest runs the busted flow", [d.kind, LL.lastFate]);
tick(60 * 5);
expect(LW.law.stars === 0, "stars are cleared after the arrest", LW.law.stars);

const W = await makeWorld();
const a = await W.call("/api/signup", { name: "Comeback", password: "long enough 1" });
const r = await W.call("/api/load", { token: a.token });
expect(r.ok && r.now === W.clock.t, "/api/load gives the server's clock for the 30-minute rule", r);

console.log(fails ? `${fails} failure(s)` : "resume checks passed");
process.exit(fails ? 1 : 0);
