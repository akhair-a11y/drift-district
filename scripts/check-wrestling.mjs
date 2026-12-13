// DD Arena + wrestling (headless, real game code):
//  the arena fills its city block and the rest of the city is untouched; you can walk in through the gate and up the
//  steps onto the apron; C climbs through the ropes and back, and down to the floor; the ropes keep you in the ring;
//  the lights only run when you're near.
//  Matches: each ringside wrestler can be challenged (not while wanted); you pick a style; light combos, heavy, running
//  and ground attacks, grapples, blocking, reversals, every finisher, pins with the count and the kick-out bar all work
//  from the real controls; AI-vs-AI matches for every pairing finish with a winner, no body part goes through the canvas,
//  nobody leaves the ring; afterwards your look, gun, health and controls are back and the prize is paid.
// Exit code 1 on any failure.   npm run check:wrestle
import * as THREE from "three";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const S = m["35"], L = m["01"], P = m["05"], K = m["06"], W = m["11"], LL = m["14"], C = m["18"], WR = m["38"];
const { player } = P, keys = K.keys, A = WR.arena;
const { RING } = await import("../src/game/arena-model.js");
const { ui } = await import("../src/game/ctx.js");
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
let keepHp = true;   // the checks keep you healthy and unwanted, except where they test street health
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; S.step(1 / 60, t); if (keepHp) C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; LL.clearPolice(); } };
const put = (x, y, z, h = 0) => { player.pos.set(x, y, z); player.vel.set(0, 0, 0); player.heading = h; player.air = null; player.down = 0; };
const local = () => ({ x: player.pos.x - A.cx, y: player.pos.y, z: player.pos.z - A.cz });
const walk = (dir, secs) => {   // dir: camera yaw to walk along (0 = +z)
  C.set_camDist(3); C.set_camYaw(dir);
  keys.f = true; step(Math.round(secs * 60)); keys.f = false; step(10);
};
const prompt = () => (ui.promptRef.current.style.opacity === "1" ? ui.promptRef.current.textContent : "");
const press = (code) => WR.arenaKey(code, keys);
step(30);

/* ---- 1. the arena replaces its block's buildings, nothing else changes ---- */
{
  const x0 = L.bx0(WR.ARENA_BLOCK[0]), z0 = L.bx0(WR.ARENA_BLOCK[1]);
  const inBlock = (b) => b.x >= x0 && b.x <= x0 + L.BLOCK && b.z >= z0 && b.z <= z0 + L.BLOCK;
  const ghosts = L.buildings.filter((b) => b.ghost);
  // (since stage 11 the city builds nothing on the arena block, so there may be nothing to hide; the checks below still hold)
  if (ghosts.some((b) => !inBlock(b))) fail("a building outside the arena block was hidden");
  if (L.buildings.some((b) => inBlock(b) && !b.ghost)) fail("a generated building still stands inside the arena block");
  if (ghosts.some((b) => b.col && !b.col.off)) fail("a hidden building still blocks movement");
  if (L.zoneOf(...WR.ARENA_BLOCK) !== "arena") fail("arena block isn't zoned as the arena");
  if (!bad) ok(`arena block: ${ghosts.length} buildings cleared, ${L.buildings.length - ghosts.length} others untouched`);
}

/* ---- 2. walk in from the street, through the gate and up the steps ---- */
{
  put(A.cx, 0, A.cz - 21, 0);
  walk(0, 4.5);
  const l = local();
  if (Math.abs(l.y - RING.floor) > 0.05) fail(`didn't reach the apron by the steps (y ${l.y.toFixed(2)}, z ${l.z.toFixed(2)})`);
  else if (l.z > -RING.rope + 0.05 || l.z < -RING.apron) fail(`stopped in the wrong place on the apron (z ${l.z.toFixed(2)})`);
  else ok(`walked in through the gate and up the steps onto the apron (z ${l.z.toFixed(2)})`);
  if (!/CLIMB IN/.test(prompt())) fail(`no climb-in prompt on the apron ("${prompt()}")`);
}

/* ---- 3. C climbs in; the ropes keep you inside ---- */
{
  if (!press("KeyC")) fail("C on the apron did nothing");
  step(60);
  if (!WR.inRing(player.pos.x, player.pos.z, player.pos.y)) fail(`C didn't put you in the ring (${JSON.stringify(local())})`);
  else ok("C climbed through the ropes into the ring");
  let out = 0, low = 0;
  for (const dir of [0, 1.2, 2.5, -2.2, Math.PI, -0.7, 0.4, 3.9]) {
    walk(dir, 1.6);
    const l = local();
    if (Math.abs(l.x) > RING.rope || Math.abs(l.z) > RING.rope) out++;
    if (Math.abs(l.y - RING.floor) > 0.05) low++;
  }
  if (out) fail(`walked out through the ropes ${out} times`);
  if (low) fail(`fell off the canvas ${low} times`);
  if (!out && !low) ok("running into every side, the ropes keep you on the canvas");
}

/* ---- 4. C climbs out to the apron, S + C climbs down to the floor ---- */
{
  put(A.cx + 0.5, RING.floor, A.cz + RING.inner - 0.2, 0);
  step(5);
  if (!/CLIMB OUT/.test(prompt())) fail(`no climb-out prompt by the ropes ("${prompt()}")`);
  press("KeyC"); step(60);
  let l = local();
  if (!(l.z > RING.rope && l.z < RING.apron && Math.abs(l.y - RING.floor) < 0.05)) fail(`C didn't put you on the apron (${JSON.stringify(l)})`);
  keys.b = true; press("KeyC"); keys.b = false; step(60);
  l = local();
  if (!(l.z > RING.apron && l.y < 0.05)) fail(`S + C didn't put you on the floor (${JSON.stringify(l)})`);
  else ok("climbed out onto the apron, then down to the floor");
  press("KeyC"); step(70);
  l = local();
  if (Math.abs(l.y - RING.floor) > 0.05) fail(`C from the floor didn't climb onto the apron (${JSON.stringify(l)})`);
  else ok("C from the floor climbs back onto the apron");
}

/* ---- 5. C still looks back away from the ring; lights only run nearby ---- */
{
  put(0, 0, -120, 0); step(60);
  if (press("KeyC")) fail("C was taken by the arena far from the ring");
  step(240);
  if (A.light.intensity > 0.05 || A.cones.visible) fail("arena lights still on across the city");
  put(A.cx, 0, A.cz - 10, 0); step(240);
  if (A.light.intensity < 1) fail("arena lights didn't come on nearby");
  if (!bad) ok("C keeps its normal job elsewhere; the lights switch on only near the arena");
}


/* ================= matches ================= */
const { MOVES, STYLES, STYLE_KEYS } = await import("../src/game/wrestle-moves.js");
const mouse = C.mouse;
const M = () => WR.match;
const press2 = (code) => { WR.arenaKey(code, keys, false); WR.arenaKeyUp(code); };
const click = (btn) => { mouse[btn] = true; step(); mouse[btn] = false; step(); };
const until = (fn, secs = 6) => { for (let i = 0; i < secs * 60; i++) { if (fn()) return true; step(); } return fn(); };
function challenge(i, style) {
  if (M()) WR.endMatch();
  const w = WR.wrestlers[i];
  put(w.x + 1.1, 0, w.z, -Math.PI / 2); step(3);
  if (!WR.arenaKey("KeyE", keys)) { fail(`E next to ${w.S.name} didn't start a match`); return null; }
  press2("Digit" + (STYLE_KEYS.indexOf(style) + 1));
  until(() => M() && M().phase === "fight", 3);
  return M();
}
// put the two wrestlers face to face at distance d in the middle of the ring
function face(d = 1.0) {
  const m = M(), a = m.a, b = m.b;
  for (const f of [a, b]) { f.st = "idle"; f.t = 0; f.mv = null; f.hp = 100; f.stm = 100; f.mom = 0; f.revWin = 0; f.revCD = 0; f.down = 0; f.combo = 0; }
  a.x = A.cx; a.z = A.cz - d / 2; a.h = 0; b.x = A.cx; b.z = A.cz + d / 2; b.h = Math.PI;
}
// hold the NPC still (it still reacts to being hit)
const freeze = () => { const b = M().b; b.ai.think = 99; b.ai.plan = "wait"; b.ai.revAt = -1; b.ai.noRev = true; };

/* ---- 6. the four wrestlers at ringside; challenging one; picking a style ---- */
{
  if (WR.wrestlers.length !== 4) fail(`${WR.wrestlers.length} wrestlers at ringside, not 4`);
  const names = WR.wrestlers.map((w) => w.S.name).join(", ");
  for (const w of WR.wrestlers) {
    put(w.x + 1.1, 0, w.z, 0); step(3);
    if (!prompt().includes("CHALLENGE " + w.S.name)) fail(`no challenge prompt by ${w.S.name} ("${prompt()}")`);
  }
  put(WR.wrestlers[0].x + 1.1, 0, WR.wrestlers[0].z, 0); step(2);
  W.law.stars = 2;
  if (WR.arenaKey("KeyE", keys)) { fail("a match started while wanted"); WR.endMatch(); }
  W.law.stars = 0;
  const look = { ...ui.lookRef.current };
  const m = challenge(1, "titan");
  if (m) {
    if (m.a.S.key !== "titan") fail(`picked the Titan but got ${m.a.S.key}`);
    if (m.b.S.key !== WR.wrestlers[1].key) fail("fighting the wrong wrestler");
    if (Math.abs(player.rig.g.scale.y - STYLES.titan.scale[1]) > 0.01) fail("your build didn't take the Titan's size");
    if (player.rig.mats.top.color.getHex() !== look.skin) fail("no ring attire (bare chest) on you");
    if (player.rig.mats.skin.color.getHex() !== look.skin || player.rig.mats.hair.color.getHex() !== look.hair) fail("your own face and skin changed");
    if (C.gunGroup.visible) fail("your gun is still showing in the ring");
    if (!WR.inRing(player.pos.x, player.pos.z, player.pos.y)) fail("you're not in the ring for the match");
    if (!bad) ok(`4 wrestlers at ringside (${names}); not while wanted; E challenges, 1-4 picks your style and ring gear`);
  }
}

/* ---- 7. strikes: the light combo, heavy, running and ground attacks, blocking ---- */
{
  challenge(2, "titan"); freeze();
  face(1.0);
  const seen = [];
  for (let i = 0; i < 3; i++) { click("l"); seen.push(M().a.mv); until(() => M().a.st === "idle" || M().a.st === "move", 2); M().b.st = "idle"; M().b.hp = 100; face(1.0); M().a.combo = i + 1; M().a.comboT = 0.7; }
  if (seen.join() !== STYLES.titan.light.join()) fail(`light combo went ${seen.join()} (want ${STYLES.titan.light.join()})`);
  face(1.0); click("l"); until(() => M().a.hit, 1); step(2);
  const hp1 = M().b.hp, stag = M().b.st;
  if (!(hp1 < 100)) fail("a punch did no damage"); if (stag !== "stagger") fail(`a punch didn't stagger (${stag})`);
  face(1.0); click("r");
  if (M().a.mv !== STYLES.titan.heavy) fail(`heavy attack was ${M().a.mv}`);
  until(() => M().a.hit, 2); step(2);
  if (M().b.st !== "down") fail(`the big boot didn't knock them down (${M().b.st})`);
  // ground attack on a downed opponent
  until(() => M().a.st === "idle", 2); M().b.down = 5;
  M().a.x = M().b.x; M().a.z = M().b.z - 1.0;
  const hpD = M().b.hp; click("l");
  if (M().a.mv !== "stomp") fail(`light on a downed opponent was ${M().a.mv}`);
  until(() => M().a.hit, 2); step(2);
  if (!(M().b.hp < hpD)) fail("the stomp did no damage");
  // running attack
  face(5.0); keys.nitro = true; C.set_camYaw(0);
  M().camYaw = 0; keys.f = true; step(Math.round(0.5 * 60));
  if (!(M().a.run > 0 || M().a.lastRun > 0)) fail("SHIFT + W didn't run");
  { const a = M().a, b = M().b; b.x = a.x + Math.sin(a.h) * 1.4; b.z = a.z + Math.cos(a.h) * 1.4; b.h = a.h + Math.PI; }
  click("l"); keys.f = false; keys.nitro = false;
  if (M().a.mv !== "clothesline") fail(`running + light was ${M().a.mv}`);
  until(() => M().a.hit, 2); step(2);
  if (M().b.st !== "down") fail(`the clothesline didn't knock them down (${M().b.st})`);
  // blocking (NPC blocks a punch: a quarter of the damage, no stagger)
  until(() => M().a.st === "idle", 2);
  face(1.0); click("l"); const mv0 = M().a.mv; until(() => M().a.hit, 1); step(1);
  const open = 100 - M().b.hp; until(() => M().a.st === "idle", 2);
  face(1.0); M().b.st = "block"; M().b.ai.plan = "block"; M().b.ai.planT = -99;
  click("l"); const mv1 = M().a.mv; until(() => M().a.hit, 1); step(1);
  const blocked = 100 - M().b.hp;
  if (mv0 !== mv1) fail(`block test compared a ${mv0} with a ${mv1}`);
  if (!(blocked > 0 && blocked < open * 0.5)) fail(`blocking didn't cut the damage (${blocked.toFixed(1)} vs ${open.toFixed(1)})`);
  if (M().b.st === "stagger") fail("a blocked punch still staggered");
  // you block with F
  face(1.0); WR.arenaKey("KeyF", keys); step(2);
  if (M().a.st !== "block") fail(`holding F didn't block (${M().a.st})`);
  WR.arenaKeyUp("KeyF"); step(2);
  if (M().a.st === "block") fail("letting go of F didn't stop blocking");
  if (!bad) ok(`light combo ${seen.join(" > ")}, heavy, stomp on the ground, running clothesline, blocking (${blocked.toFixed(1)} of ${open.toFixed(1)} damage)`);
}

/* ---- 8. grapples: E locks up, light / heavy pick the move, the opponent ends on the canvas ---- */
{
  for (const style of STYLE_KEYS) {
    for (const btn of ["l", "r"]) {
      challenge(0, style); freeze(); face(1.0);
      press2("KeyE"); step(12);
      if (M().a.st !== "lock") { fail(`${style}: E didn't lock up (${M().a.st})`); continue; }
      click(btn);
      const want = STYLES[style].grap[btn === "l" ? 0 : 1];
      if (M().a.mv !== want) fail(`${style}: grapple ${btn === "l" ? "light" : "heavy"} was ${M().a.mv}, want ${want}`);
      until(() => M().a.st === "idle", 4); step(2);
      if (M().b.st !== "down") fail(`${style} ${want}: opponent not on the canvas after (${M().b.st})`);
      if (!(M().b.hp < 100)) fail(`${style} ${want}: no damage`);
    }
  }
  if (!bad) ok("grapples: " + STYLE_KEYS.map((k) => STYLES[k].grap.join(" / ")).join(", ") + " all lift, slam and do damage");
}

/* ---- 9. reversals and finishers ---- */
{
  // the NPC goes for a big move; R in the window reverses it
  challenge(0, "viper"); face(1.0); freeze();
  const b = M().b; b.ai.think = 99;
  b.st = "idle"; b.h = Math.PI;
  b.ai.plan = "heavy"; b.ai.think = 0.001; b.ai.planT = 0;
  // drive the NPC by hand: its heavy (big) attack opens your window
  WR.match.b.ai.think = 99;
  const sm = MOVES[b.S.heavy];
  b.st = "strike"; b.mv = b.S.heavy; b.t = 0; b.T = sm.T; b.hit = false;
  M().a.revWin = 0.42; M().a.revOk = true; M().a.revFrom = b;
  step(3); press2("KeyR"); step(2);
  if (b.st !== "stagger") fail(`R in the window didn't reverse (${b.st})`);
  // R with nothing to counter: a short lockout
  face(1.0); freeze(); press2("KeyR"); step(1);
  if (!(M().a.revCD > 0.5)) fail("a reversal with nothing to counter had no cooldown");
  if (!bad) ok("R reverses a big move inside the window; pressing it at nothing locks it out for a moment");
  for (const style of STYLE_KEYS) {
    challenge(3, style); freeze(); face(1.0);
    const fin = STYLES[style].fin, FM = MOVES[fin];
    if (FM.kind === "dive") { M().b.st = "down"; M().b.down = 9; face(3.0); M().b.st = "down"; M().b.down = 9; }
    press2("Space"); step(2);
    if (M().a.mv === fin) fail(`${style}: finisher went off without full momentum`);
    M().a.mom = 100; if (FM.kind === "dive") { M().b.st = "down"; M().b.down = 9; }
    press2("Space"); step(2);
    if (M().a.mv !== fin) { fail(`${style}: SPACE with full momentum didn't do the ${fin} (${M().a.st}/${M().a.mv})`); continue; }
    if (M().a.mom !== 0) fail(`${style}: momentum not used up`);
    until(() => M().a.st === "idle", 4); step(2);
    const hp = M().b.hp;
    if (M().b.st !== "down") fail(`${style} ${fin}: opponent not down after the finisher (${M().b.st})`);
    if (!(100 - hp > 20)) fail(`${style} ${fin}: only ${(100 - hp).toFixed(1)} damage`);
  }
  if (!bad) ok("finishers: " + STYLE_KEYS.map((k) => STYLES[k].fin).join(", ") + " need a full meter, use it up and hit hard");
}

/* ---- 10. pins: X on a downed opponent, the count, kick-outs, the result ---- */
{
  // NPC healthy: it kicks out often; NPC beaten: three count
  let kicks = 0;
  for (let i = 0; i < 12; i++) {
    challenge(1, "surgeon"); freeze(); face(1.0);
    M().b.st = "down"; M().b.down = 9; M().b.hp = 85;
    press2("KeyX"); step(1);
    if (M().phase !== "pin") { fail(`X on a downed opponent didn't pin (${M().phase})`); break; }
    until(() => M().phase !== "pin", 4);
    if (M().phase === "fight") kicks++;
  }
  if (kicks < 5) fail(`a healthy NPC only kicked out ${kicks} of 12 pins`);
  const money0 = WR.wallet;
  challenge(1, "surgeon"); freeze(); face(1.0);
  M().b.st = "down"; M().b.down = 9; M().b.hp = 3;
  press2("KeyX"); step(1); until(() => M().phase !== "pin", 4);
  if (M().phase !== "end" || M().winner !== "a") fail(`pinning a beaten NPC didn't win (${M().phase} ${M().winner})`);
  if (M().count !== 3) fail(`the count reached ${M().count}`);
  if (WR.wallet - money0 !== WR.PRIZE.win) fail(`winning paid ${WR.wallet - money0}`);
  // you on your back: SPACE in the green kicks out; a miss loses
  for (const hit of [true, false]) {
    challenge(1, "surgeon"); freeze(); face(1.0);
    M().a.st = "down"; M().a.down = 9; M().a.hp = 60;
    const b = M().b; b.ai.plan = "pin"; b.ai.think = 99; b.x = M().a.x; b.z = M().a.z + 1;
    // the NPC pins you
    const pin = () => { const I = { mx: 0, mz: 0, pin: true }; return I; };
    WR.match.b.ai.plan = "pin"; WR.match.b.ai.think = 99;
    until(() => M().phase === "pin", 3);
    if (M().phase !== "pin") { fail("the NPC didn't pin you"); break; }
    const k = M().kick;
    if (!k) { fail("no kick-out bar when you're pinned"); break; }
    until(() => hit ? Math.abs(k.pos - 0.5) < k.zone * 0.3 : Math.abs(k.pos - 0.5) > k.zone, 3);
    press2("Space"); step(2);
    if (hit && M().phase !== "fight") fail(`SPACE in the green didn't kick out (${M().phase})`);
    if (!hit) { until(() => M().phase !== "pin", 4); if (M().phase !== "end" || M().winner !== "b") fail(`missing the green didn't lose (${M().phase})`); }
  }
  if (!bad) ok(`pins: a healthy NPC kicked out ${kicks}/12, a beaten one stays down for THREE; you kick out with SPACE in the green`);
}

/* ---- 11. AI against AI, every pairing: a winner, nothing through the canvas, nobody out of the ring ---- */
{
  const pts = ["headG", "foreL", "foreR", "shinL", "shinR"], tip = { headG: 0.12, foreL: 0.27, foreR: 0.27, shinL: 0.46, shinR: 0.46 };
  const v = new THREE.Vector3();
  let low = 0, lowWorst = 0, out = 0, stuck = 0, games = 0, secs = 0, frameMs = 0, frames = 0;
  const wins = {};
  for (const sa of STYLE_KEYS) for (let bi = 0; bi < 4; bi++) {
    challenge(bi, sa); if (!M()) continue;
    M().a.ai = { think: 0 };
    let n = 0, lastKey = "", same = 0;
    while (M() && M().phase !== "end" && n < 60 * 240) {
      const t0 = performance.now(); step(); frameMs += performance.now() - t0; frames++; n++;
      const m = M(); if (!m) break;
      for (const f of [m.a, m.b]) {
        f.rig.g.updateMatrixWorld(true);
        for (const p of pts) {
          v.set(0, -tip[p], 0); f.rig[p].localToWorld(v);
          if (p === "headG") { v.set(0, 0.1, 0); f.rig[p].localToWorld(v); }
          const under = RING.floor - v.y;
          if (under > 0.1) { low++; lowWorst = Math.max(lowWorst, under); }
        }
        if (Math.abs(f.x - A.cx) > RING.rope - 0.2 || Math.abs(f.z - A.cz) > RING.rope - 0.2) out++;
      }
      const key = m.a.st + m.b.st + m.phase;
      same = key === lastKey ? same + 1 : 0; lastKey = key;
      if (same > 60 * 12 && m.phase === "fight") { stuck++; break; }
    }
    games++; secs += n / 60;
    if (!M() || M().phase !== "end") fail(`${sa} vs ${WR.wrestlers[bi].key}: no result after ${(n / 60).toFixed(0)} s`);
    else wins[M().winner === "a" ? sa : WR.wrestlers[bi].key] = (wins[M().winner === "a" ? sa : WR.wrestlers[bi].key] || 0) + 1;
    WR.endMatch();
  }
  if (low) fail(`${low} body-part samples went through the canvas (worst ${(lowWorst * 100).toFixed(0)} cm)`);
  if (out) fail(`${out} samples with a wrestler outside the ropes`);
  if (stuck) fail(`${stuck} matches got stuck`);
  if (!bad) ok(`${games} AI matches, ${(secs / games).toFixed(0)} s on average, wins ${JSON.stringify(wins)}; nothing through the canvas or ropes; ${(frameMs / frames).toFixed(2)} ms a frame (whole game)`);
}

/* ---- 12. afterwards everything is back ---- */
{
  const look = ui.lookRef.current;
  keepHp = false; C.pl.hp = 77; challenge(0, "phantom");
  const hp0 = M() ? M().saved.hp : 77;   // street health as the match started (it may have ticked up on the walk in)
  if (Math.abs(hp0 - 77) > 3) fail(`street health ${hp0} kept at the start, not 77`);
  C.pl.hp = 5;
  WR.endMatch(); step(5);
  if (WR.match) fail("the match didn't end");
  if (player.rig.g.scale.y !== 1) fail("you kept the wrestler's size");
  if (player.rig.mats.top.color.getHex() !== look.top) fail("your clothes didn't come back");
  if (player.rig.wrMask && player.rig.wrMask.visible) fail("the mask stayed on");
  if (!C.gunGroup.visible) fail("your gun didn't come back");
  if (Math.abs(C.pl.hp - hp0) > 2) fail("your street health changed");
  if (player.pos.y > 0.2 || WR.inRing(player.pos.x, player.pos.z, player.pos.y)) fail("you weren't put back at ringside");
  walk(Math.PI, 0.6);
  if (Math.hypot(player.pos.x - (A.cx + 0.9), player.pos.z - (A.cz - RING.apron - 1.3)) < 0.5) fail("you can't walk after the match");
  if (!bad) ok("after the match: your look, size, gun and health are back, you stand at ringside and walk normally");
}

console.log(bad ? `\n${bad} problem(s)` : "\nall wrestling checks passed");
process.exit(bad ? 1 : 0);
