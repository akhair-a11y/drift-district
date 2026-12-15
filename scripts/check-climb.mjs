// Climbing (stage 14.5) in the real game code:
//  1. SPACE in front of something climbable climbs it, by height: a step-up (0.7 m), a mantle (1.3 m), a jump-and-grab
//     pull-up (2.0 and 2.3 m); too low (0.3 m) or too high (2.8 m) is an ordinary jump;
//  2. every climb ends standing on top, inside the edge, in about the time it should take, and you can walk on;
//  3. no clipping: until the body is above the top it stays outside the box, and no part of it goes into the box;
//  4. the hands are on the edge while hanging and pushing up;
//  5. running at a thin waist-high wall vaults it and keeps you running on the far side;
//  6. a jump into a wall catches the edge in the air and climbs on;
//  7. a pole or a ledge with something tall just behind it isn't climbed; an angled approach squares up to the wall;
//  8. a friend's climb replays smoothly from the network state (hands on the edge too); no NaN.
// Exit code 1 on any failure.   npm run check:climb
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], PD = m["08"], N = m["31"];
const CL = await import("../src/game/climb.js");
const { addCollider } = await import("../src/game/01-city-layout.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const pl = P.player, cp = C.pl;
m["07"].traffic.length = 0;
PD.peds.length = 0;
let t = 0, bad = 0, nan = false;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const SP = { x: 30, z: 0 };
const G0 = landHeightAt(SP.x, SP.z, 0);
const step = (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100;
    const r = pl.rig;
    if (!nan && [pl.pos.x, pl.pos.y, pl.pos.z, r.hips.position.y, r.armL.rotation.x, r.legR.rotation.x, r.shinL.rotation.x, r.foreR.rotation.x].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the body"); }
    if (each && each(i) === false) break;
  }
};
const boxes = [];
const LAY = await import("../src/game/01-city-layout.js");
function box(z0, depth, h, w = 3, x = SP.x) { addCollider(x - w / 2, x + w / 2, z0, z0 + depth, G0 + h); const c = LAY.lastCollider; boxes.push(c); return c; }
const clearBoxes = () => { for (const c of boxes) if (c) c.off = true; boxes.length = 0; };
function reset(z = 0, h = 0) {
  for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.getup = null; pl.climb = null;
  pl.pos.set(SP.x, G0, z); pl.vel.set(0, 0, 0); pl.heading = h; cp.aimT = 0; cp.wi = 0;
  step(20);
}
const press = () => { K.hb = true; step(1); K.hb = false; };
const _v = new THREE.Vector3();
function bodyPts() {
  const r = pl.rig; r.g.updateWorldMatrix(true, true);
  const at = (o, ly = 0) => o.localToWorld(new THREE.Vector3(0, ly, 0));
  return { hips: at(r.hips), head: at(r.headG), kneeL: at(r.shinL), kneeR: at(r.shinR), soleL: at(r.shinL, -0.456), soleR: at(r.shinR, -0.456), handL: at(r.foreL, -0.25), handR: at(r.foreR, -0.25) };
}
const inBox = (p, c, pad = 0) => p.x > c.x0 + pad && p.x < c.x1 - pad && p.z > c.z0 + pad && p.z < c.z1 - pad;
// climb whatever is ahead; watch for clipping and where the hands are
function watchClimb(c, label, o = {}) {
  let jumpAt = "", prevPos = null, kind = null, frames = 0, clip = 0, clipWhat = "", hand = 0, handN = 0, maxT = 0, prev = null, jump = 0;
  const top = c.h;
  step(o.frames || 150, () => {
    if (pl.climb) { kind = kind || pl.climb.L.kind; frames++; }
    // the body's centre stays a body-width outside until it's above the top
    if (pl.pos.y < top - 0.05) {
      const dz = c.z0 - pl.pos.z, inside = pl.pos.x > c.x0 - 0.2 && pl.pos.x < c.x1 + 0.2;
      if (inside && dz < 0.22 && pl.pos.z < c.z1 + 0.22) { clip = Math.max(clip, 0.22 - dz); clipWhat = "body centre"; }
    }
    const B = bodyPts();
    for (const [k, p] of Object.entries(B)) {
      if (inBox(p, c, 0.04) && p.y < top - (k.startsWith("hand") ? 0.06 : 0.05)) { const d = top - p.y; if (d > clip) { clip = d; clipWhat = k; } }
    }
    if (pl.climb && (pl.climb.L.kind === "grab" || pl.climb.L.kind === "mantle")) {
      const u = pl.climb.u || 0, on = pl.climb.L.kind === "grab" ? u > 0.33 && u < 0.7 : u > 0.3 && u < 0.62;
      if (on) {
        for (const h of [B.handL, B.handR]) { const d = Math.hypot(h.y - (top + 0.03), Math.max(0, c.z0 - 0.08 - h.z, h.z - (c.z0 + 0.12))); hand = Math.max(hand, d); }
        handN++;
      }
    }
    const dP = prevPos ? pl.pos.clone().sub(prevPos) : new THREE.Vector3(); prevPos = pl.pos.clone();
    // a hand planted on the top stays put in the world while the body goes over it: judge that hand by its world move
    const onTop = (h) => Math.abs(h.y - (top + 0.03)) < 0.06 && h.z > c.z0 - 0.1 && h.z < c.z1 + 0.1;
    if (prev && pl.climb) for (const k of Object.keys(B)) {
      const planted = k.startsWith("hand") && onTop(B[k]) && onTop(prev[k]);
      const d = planted ? B[k].distanceTo(prev[k]) : B[k].clone().sub(prev[k]).sub(dP).length();
      if (d > jump) { jump = d; jumpAt = k + " u " + (pl.climb.u || 0).toFixed(2); }
    }
    prev = B;
    return !(kind && !pl.climb);
  });
  return { kind, secs: frames / 60, clip, clipWhat, hand, handN, jump, jumpAt };
}
function judgeClimb(label, c, want, R, onTop = true) {
  console.log(`${label}: ${R.kind || "no climb"} in ${R.secs.toFixed(2)} s, clipping ${(R.clip * 100).toFixed(1)} cm${R.clip > 0 ? " (" + R.clipWhat + ")" : ""}, hands off the edge ${(R.hand * 100).toFixed(1)} cm, biggest frame move vs the body ${(R.jump * 100).toFixed(0)} cm (${R.jumpAt})`);
  if (R.kind !== want) return fail(`${label}: expected ${want}, got ${R.kind}`);
  if (R.clip > 0.04) fail(`${label}: ${R.clipWhat} ${(R.clip * 100).toFixed(0)} cm into the wall`);
  if (R.handN && R.hand > 0.1) fail(`${label}: hands ${(R.hand * 100).toFixed(0)} cm off the edge`);
  if (R.jump > 0.2) fail(`${label}: a part jumped ${(R.jump * 100).toFixed(0)} cm in a frame`);
  if (R.secs > 1.6) fail(`${label}: took ${R.secs.toFixed(2)} s`);
  if (onTop) {
    if (Math.abs(pl.pos.y - c.h) > 0.03) fail(`${label}: ended at ${(pl.pos.y - G0).toFixed(2)} m, top is ${(c.h - G0).toFixed(2)} m`);
    if (!inBox(pl.pos, c, 0.15)) fail(`${label}: not standing inside the edge at the end`);
    const z0 = pl.pos.z; K.f = true; step(20); K.f = false;
    if (Math.abs(pl.pos.z - z0) < 0.5) fail(`${label}: can't walk on after climbing`);
    if (Math.abs(pl.pos.y - c.h) > 0.05 && pl.pos.z < c.z1) fail(`${label}: fell off the top walking on`);
  }
}
// 1-2-3-4: by height
for (const [h, want] of [[0.7, "step"], [1.3, "mantle"], [2.0, "grab"], [2.3, "grab"]]) {
  reset(0); const c = box(0.6, 2.5, h);
  press();
  judgeClimb(`${h} m wall`, c, want, watchClimb(c));
  clearBoxes();
}
for (const h of [0.3, 2.8]) {
  reset(0); const c = box(0.6, 2.5, h);
  press();
  if (pl.climb) fail(`${h} m: shouldn't climb`);
  if (!pl.air) fail(`${h} m: SPACE should still jump`);
  step(90);
  if (h > 2 && pl.pos.y > G0 + 0.1) fail("2.8 m: ended up on top");
  console.log(`${h} m: ordinary jump`);
  clearBoxes();
}
// 5: vault a thin wall at a run
reset(-6);
{
  const c = box(0.6, 0.3, 1.0);
  K.f = true; K.nitro = true;
  step(80, () => !(pl.pos.z > -0.2));
  const v0 = pl.vel.length();
  press();
  const R = watchClimb(c);
  judgeClimb(`running at a 1.0 m wall (${v0.toFixed(1)} m/s)`, c, "vault", R, false);
  if (!(pl.pos.z > c.z1 + 0.4)) fail(`vault: didn't land beyond the wall (z ${pl.pos.z.toFixed(2)})`);
  if (Math.abs(pl.pos.y - G0) > 0.05) fail("vault: didn't land on the ground beyond");
  step(4);
  if (pl.vel.length() < 3) fail(`vault: stopped dead after (${pl.vel.length().toFixed(1)} m/s)`);
  console.log(`  landed ${(pl.pos.z - c.z1).toFixed(2)} m beyond, running at ${pl.vel.length().toFixed(1)} m/s`);
  K.f = false; K.nitro = false;
  clearBoxes();
}
// 6: a jump into a wall catches the edge
reset(-1.7);
{
  const c = box(0.6, 2.5, 1.8);
  K.f = true; pl.vel.set(0, 0, 4.5);
  press();
  const wasAir = !!pl.air;
  const R = watchClimb(c, "air", { frames: 200 });
  K.f = false;
  if (!wasAir) fail("air test: SPACE should have jumped (too far to climb from the ground)");
  judgeClimb("jump into a 1.8 m wall", c, R.kind === "step" ? "step" : "grab", R);
}
clearBoxes();
// 7: things that aren't climbable
reset(0);
{ box(0.6, 0.4, 1.5, 0.4); press(); if (pl.climb) fail("climbed a pole"); else console.log("pole: not climbed"); clearBoxes(); }
reset(0);
{ box(0.6, 0.6, 1.3); box(1.2, 2, 4); press(); if (pl.climb) fail("climbed under a taller wall"); else console.log("ledge with a wall behind it: not climbed"); clearBoxes(); }
reset(0, 0.5);
{
  const c = box(0.6, 2.5, 1.3, 6);
  press();
  const R = watchClimb(c);
  judgeClimb("at an angle", c, "mantle", R);
  if (Math.abs(pl.heading) > 0.05) fail(`didn't square up to the wall (heading ${pl.heading.toFixed(2)})`);
  clearBoxes();
}
// 8: a friend replays a grab from the network state
{
  const r = P.makeHuman({ skin: 0xc68642, hair: 0x222222, top: 0x3366aa, bottom: 0x222233, shoe: 0x111111 }), gun = new THREE.Group(); gun.position.y = -0.25; r.foreL.add(gun);
  const L = { kind: "grab", D: 0.4, H: 2.0, depth: 2.5, far: 0, dir: 0 };
  L.dur = CL.climbDur(L);
  const p = { rig: r, walkT: 0, x: 60, y: 0, z: 0, h: 0, gun, gunIdx: -1 };
  let worst = 0, prev = null, jump = 0;
  for (let i = 0; i <= Math.round(L.dur * 60); i++) {
    const u = i / 60 / L.dur, sent = Math.floor(i / 6) * 6 / 60 / L.dur;   // updates 10 times a second
    const [a, y] = CL.samplePath({ ...L }, Math.min(1, u));
    p.x = 60; p.y = y; p.z = a;
    N.posePeer(p, { sp: 0, w: 0, cl: [3, Math.min(1, sent), L.D, L.H, L.depth, L.far, L.dur] }, 1 / 60, (i % 6) / 60);
    r.g.updateWorldMatrix(true, true);
    const hands = [r.foreL, r.foreR].map((f) => f.localToWorld(new THREE.Vector3(0, -0.25, 0)));
    if (u > 0.36 && u < 0.68) for (const h of hands) worst = Math.max(worst, Math.hypot(h.y - 2.03, Math.max(0, 0.32 - h.z, h.z - 0.52)));
    if (prev) jump = Math.max(jump, hands[0].distanceTo(prev));
    prev = hands[0];
    if (![r.hips.position.y, r.armL.rotation.x, r.legL.rotation.x].every(Number.isFinite)) { fail("friend climb: NaN"); break; }
  }
  console.log(`friend's grab: hands within ${(worst * 100).toFixed(1)} cm of the edge, biggest hand move ${(jump * 100).toFixed(0)} cm a frame`);
  if (worst > 0.12) fail(`friend's hands ${(worst * 100).toFixed(0)} cm off the edge`);
  if (jump > 0.3) fail(`friend's hand jumped ${(jump * 100).toFixed(0)} cm in a frame`);
}
if (nan) fail("NaN");
if (bad) { console.log(`\n${bad} climb check(s) failed`); process.exit(1); }
console.log("climb OK");
process.exit(0);
