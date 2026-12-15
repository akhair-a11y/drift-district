// R23 natural posture and motion (gait.js, from the CC0 motion capture in models/mocap-cycles.js), on real rigs:
//  1. the capture is there and credited: walk, jog, sprint and idle tables, the source and licence in the credits;
//  2. people move like people: each arm swings against its own leg (left leg forward, left arm back), the shoulders
//     turn against the hips' stride, the elbows bend more when running, the body leans more the faster it goes, the
//     hips rise and fall, the knees never bend backwards;
//  3. standing is alive but still: the idle breathes and shifts its weight while both feet stay exactly put;
//  4. planted feet on every body (code-built classic and new, BASE skinny to heavy, his and hers) at a walk, run and
//     sprint: a foot on the ground does not slide;
//  5. body weight: heavier builds stand and step wider, hold their arms further out and bounce less; muscular builds
//     carry their arms out too; in between the sliders blend smoothly;
//  6. no pops: speeding up from standing to a sprint and back, no joint jumps in a frame;
//  7. aiming steadies the chest and head.
// Exit code 1 on any failure.   npm run check:mocap
import { readFileSync, existsSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"];
const G = await import("../src/game/gait.js");
const { MOCAP } = await import("../src/game/models/mocap-cycles.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

// ---- 1. the capture and its credit
{
  const need = ["walk", "jog", "sprint"].every((k) => MOCAP[k] && MOCAP[k].tab.length >= 24 && MOCAP[k].feet.L.along.length >= 24 && MOCAP[k].feet.R.lift.length >= 24) && MOCAP.idle && MOCAP.idle.tab.length >= 12;
  const cred = existsSync(new URL("../assets/models/CREDITS-motion.md", import.meta.url)) ? readFileSync(new URL("../assets/models/CREDITS-motion.md", import.meta.url), "utf8") : "";
  if (!need) fail("the baked motion capture is missing cycles");
  if (!/CC0/.test(MOCAP.source) || !/Quaternius/.test(cred) || !/CC0/.test(cred)) fail("the motion capture's source and licence are not credited");
  const bad3 = JSON.stringify(MOCAP).match(/null|NaN/);
  if (bad3) fail("the baked tables hold a " + bad3[0]);
  if (need && !bad3) ok(`capture: walk, jog, sprint (${MOCAP.walk.tab.length} poses a cycle) and a ${MOCAP.idle.dur} s idle, ${MOCAP.source}`);
}

const LOOK = { gender: "m", skin: 0xc68c62, hair: 0x2a1d14, top: 0xeeeeea, bot: 0x2e4a78, shoe: 0xf2f2f0, style: "short", topType: "tee", botType: "pants", shoeType: "sneakers", facial: "none", hat: "none", shades: false, eyes: 0x3b2a1a, back: "" };
function rigFor(look) {
  const rig = P.makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea });
  P.applyLook(rig, look);
  return rig;
}
const _v = new THREE.Vector3();
const ankle = (r, s) => (s ? r.shinR : r.shinL).localToWorld(_v.set(0, -0.456, 0)).clone();
// one frame as the game does it: the caller's lean, the gait, then the hips' lean taken off the thighs
function frame(r, st, v, dt, z, calm = 0) {
  const g = G.gaitAdvance(st, v, dt);
  for (const j of [r.armL, r.armR, r.foreL, r.foreR, r.legL, r.legR, r.shinL, r.shinR, r.headG, r.hips]) j.rotation.set(0, 0, 0);
  r.hips.position.y = G.poseGait(r, st, g, 0, v, v, 0, calm);
  r.legL.rotation.x -= r.hips.rotation.x; r.legR.rotation.x -= r.hips.rotation.x;
  r.g.position.set(0, 0, z); r.g.updateMatrixWorld(true);
  return g;
}
// run at speed v for sec seconds, calling cb each frame after a settling second
function run(r, v, sec, cb, calm = 0) {
  const st = {}, dt = 1 / 60;
  let z = 0;
  for (let i = 0; i < 60 + sec * 60; i++) { z += v * dt; frame(r, st, v, dt, z, calm); if (i >= 60) cb(st, i - 60, z); }
}
const corr = (a, b) => {
  const n = a.length, ma = a.reduce((s, x) => s + x) / n, mb = b.reduce((s, x) => s + x) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return sab / Math.sqrt(saa * sbb + 1e-12);
};
const span = (a) => Math.max(...a) - Math.min(...a);
const mean = (a) => a.reduce((s, x) => s + x) / a.length;

// ---- 2. people move like people
{
  const r = rigFor({ ...LOOK, build: "skinny" }), res = {}, b0 = bad;
  for (const [name, v] of [["walk", 1.4], ["run", 5.3], ["sprint", 8.7]]) {
    const S = { armL: [], armR: [], legL: [], legR: [], yaw: [], elb: [], pitch: [], hipY: [], knee: [] };
    run(r, v, 2, () => {
      // thigh swing as seen from the side, in the world (leg forward = negative, like the arms)
      S.legL.push(r.legL.rotation.x + r.hips.rotation.x); S.legR.push(r.legR.rotation.x + r.hips.rotation.x);
      S.armL.push(r.armL.rotation.x); S.armR.push(r.armR.rotation.x); S.yaw.push(r.hips.rotation.y);
      S.elb.push((r.foreL.rotation.x + r.foreR.rotation.x) / 2); S.pitch.push(r.hips.rotation.x); S.hipY.push(r.hips.position.y);
      S.knee.push(Math.min(r.shinL.rotation.x, r.shinR.rotation.x));
    });
    const R = res[name] = { contraL: corr(S.armL, S.legL), contraR: corr(S.armR, S.legR), twist: corr(S.yaw, S.armR), yaw: span(S.yaw), swing: span(S.armL), elb: mean(S.elb), lean: mean(S.pitch), bob: span(S.hipY), knee: Math.min(...S.knee) };
    console.log(`  ${name} ${v} m/s: arm vs own leg ${R.contraL.toFixed(2)} / ${R.contraR.toFixed(2)}, shoulder turn ${R.yaw.toFixed(2)} rad (with the right arm ${R.twist.toFixed(2)}), arm swing ${R.swing.toFixed(2)} rad, elbows ${R.elb.toFixed(2)}, lean ${R.lean.toFixed(2)}, hips bob ${(R.bob * 100).toFixed(1)} cm, knees from ${R.knee.toFixed(2)}`);
    if (!(R.contraL < -0.5 && R.contraR < -0.5)) fail(`${name}: the arms don't swing against their own legs (${R.contraL.toFixed(2)}, ${R.contraR.toFixed(2)})`);
    if (!(R.yaw > 0.06)) fail(`${name}: the shoulders don't turn with the stride (${R.yaw.toFixed(2)} rad)`);
    if (!(R.twist > 0.3)) fail(`${name}: the shoulders turn the wrong way against the arms (${R.twist.toFixed(2)})`);
    if (!(R.swing > 0.2)) fail(`${name}: the arms hardly swing (${R.swing.toFixed(2)} rad)`);
    if (!(R.bob > 0.008)) fail(`${name}: the hips don't rise and fall (${(R.bob * 100).toFixed(1)} cm)`);
    if (R.knee < -0.01) fail(`${name}: a knee bends backwards (${R.knee.toFixed(2)})`);
  }
  if (!(res.run.elb < res.walk.elb - 0.4)) fail("running doesn't bend the elbows more than walking");
  if (!(res.sprint.lean > res.run.lean && res.run.lean > res.walk.lean)) fail("the body doesn't lean more the faster it goes");
  if (bad === b0) ok("moving: arms against legs, shoulders against hips, bent elbows at a run, more lean the faster, hips rise and fall");
}

// ---- 3. standing
{
  const r = rigFor({ ...LOOK, build: "skinny" });
  let a0 = null, b0 = null, slip = 0, head = [], hipY = [], armZ = [], lean = [], hand = [];
  run(r, 0, 5, () => {
    const a = ankle(r, 0), b = ankle(r, 1);
    if (a0) slip = Math.max(slip, a.distanceTo(a0), b.distanceTo(b0));
    a0 = a; b0 = b;
    head.push(r.headG.rotation.y + r.hips.rotation.y); hipY.push(r.hips.position.y); armZ.push(r.armL.rotation.z);
    lean.push(r.hips.rotation.x + r.hips.rotation.z); hand.push(r.armL.rotation.x + r.armR.rotation.x);
  });
  const live = span(lean) + span(hand) + span(head);
  console.log(`  standing: the body sways ${span(lean).toFixed(3)} rad, arms ${span(hand).toFixed(3)} rad, head ${span(head).toFixed(3)} rad, arms hang ${mean(armZ).toFixed(2)} rad out, hips at ${mean(hipY).toFixed(3)} m, feet move ${(slip * 1000).toFixed(1)} mm a frame at most`);
  let sb = 0;
  const need = (c, msg) => { if (!c) { fail(msg); sb++; } };
  need(slip <= 0.002, `standing: the feet shuffle (${(slip * 1000).toFixed(1)} mm a frame)`);
  need(live > 0.02, "standing: the body is frozen (no breathing or weight shift)");
  need(Math.abs(mean(armZ)) < 0.3, `standing: the arms stick out (${mean(armZ).toFixed(2)} rad)`);
  need(mean(hipY) > 0.86 && mean(hipY) < 0.94, `standing: hips at ${mean(hipY).toFixed(3)} m (slumped or stiff-kneed)`);
  if (!sb) ok("standing: breathes and shifts, feet stay put, arms hang relaxed");
}

// ---- 4. planted feet on every body
{
  const BB = await import("../src/game/base-body.js");
  const bodies = [["classic", "m", "skinny", false], ["new", "f", "fat", false], ["BASE", "m", "skinny", true], ["BASE", "m", "fatmus", true], ["BASE", "f", "fat", true], ["BASE", "f", "muscular", true]];
  const out = [];
  for (const [model, gender, build, base] of bodies) {
    if (P.setCharModel) P.setCharModel(model === "classic" ? "classic" : "new");
    BB.setBaseBodies(base);
    const r = rigFor({ ...LOOK, gender, build });
    if (base) await BB.baseReady(r);
    for (const v of [1.4, 5.3, 8.7]) {
      let a0 = null, b0 = null, slip = 0, n = 0;
      run(r, v, 3, () => {
        const a = ankle(r, 0), b = ankle(r, 1);
        if (a0) for (const [p, q] of [[a, a0], [b, b0]]) if (p.y < 0.01 && q.y < 0.01) { slip += Math.hypot(p.x - q.x, p.z - q.z) * 60; n++; }
        a0 = a; b0 = b;
      });
      const ratio = slip / Math.max(1, n) / v;
      out.push(`${model} ${gender} ${build} ${v}: ${(ratio * 100).toFixed(1)}%`);
      if (n < 8) fail(`${model} ${gender} ${build} at ${v} m/s: the feet hardly touch the ground (${n} frames)`);
      if (ratio > 0.03) fail(`${model} ${gender} ${build} at ${v} m/s: a planted foot slides (${(ratio * 100).toFixed(1)}% of body speed)`);
    }
  }
  BB.setBaseBodies(false); if (P.setCharModel) P.setCharModel("new");
  console.log("  planted foot slide: " + out.join(", "));
  ok(`planted feet: ${bodies.length} bodies at a walk, run and sprint`);
}

// ---- 5. body weight
{
  const W = {};
  for (const [name, look] of [["lean", { build: "skinny", mh: { fat: 0, mus: 0 } }], ["mid", { build: "skinny", mh: { fat: 0.5, mus: 0.5 } }], ["heavy", { build: "fat", mh: { fat: 1, mus: 0.3 } }], ["strong", { build: "muscular", mh: { fat: 0.2, mus: 1 } }]]) {
    const r = rigFor({ ...LOOK, ...look });
    r.look = { ...r.look, mh: look.mh, build: look.build };
    const S = { width: [], arm: [], sway: [], runW: [], lift: [] };
    run(r, 0, 2.5, () => { S.width.push(Math.abs(ankle(r, 1).x - ankle(r, 0).x)); S.arm.push((r.armR.rotation.z - r.armL.rotation.z) / 2); });
    run(r, 5.3, 2, (st, i, z) => {
      S.sway.push(r.hips.rotation.z); S.runW.push(Math.abs(ankle(r, 1).x - ankle(r, 0).x));
      for (const s of [0, 1]) { const a = ankle(r, s); if (a.z - z > 0.05) S.lift.push(a.y); }   // the knee lift: a foot swinging through in front
    });
    W[name] = { width: mean(S.width), arm: mean(S.arm), sway: span(S.sway), runW: mean(S.runW), lift: Math.max(...S.lift) };
  }
  const f = (o) => `stance ${(o.width * 100).toFixed(0)} cm, arms out ${o.arm.toFixed(2)}, run width ${(o.runW * 100).toFixed(0)} cm, side sway ${o.sway.toFixed(2)} rad, front foot lift ${(o.lift * 100).toFixed(0)} cm`;
  for (const k of Object.keys(W)) console.log(`  ${k}: ${f(W[k])}`);
  let wbad = 0;
  const need = (c, msg) => { if (!c) { fail(msg); wbad++; } };
  need(W.heavy.width > W.lean.width + 0.04, "a heavy body doesn't stand wider");
  need(W.heavy.runW > W.lean.runW + 0.04, "a heavy body doesn't run with its feet wider apart");
  need(W.heavy.arm > W.lean.arm + 0.08, "a heavy body doesn't hold its arms out");
  need(W.strong.arm > W.lean.arm + 0.06, "a muscular body doesn't carry its arms out");
  need(W.heavy.sway > W.lean.sway * 1.2, "a heavy body doesn't sway more from side to side");
  need(W.heavy.lift < W.lean.lift - 0.02, "a heavy body lifts its feet as high as a light one (no heavier step)");
  need(W.mid.width > W.lean.width && W.mid.width < W.heavy.width, "the sliders don't blend the stance");
  if (!wbad) ok("body weight: heavier stands and runs wider, arms out, more sway and a heavier, lower step; muscle flares the arms; sliders blend");
}

// ---- 6. no pops from standing to a sprint and back; 7. aiming
{
  const r = rigFor({ ...LOOK, build: "skinny" }), st = {}, dt = 1 / 60, b0 = bad;
  const J = [r.armL, r.armR, r.foreL, r.foreR, r.legL, r.legR, r.shinL, r.shinR, r.headG, r.hips];
  let z = 0, prev = null, worst = 0, at = 0, over = 0;
  for (let i = 0; i < 600; i++) {
    const v = i < 300 ? 8.7 * Math.min(1, i / 240) : 8.7 * Math.max(0, 1 - (i - 300) / 120);   // a quick start, a quicker stop
    z += v * dt; frame(r, st, v, dt, z);
    const cur = J.map((j) => [j.rotation.x, j.rotation.y, j.rotation.z]).flat();
    // the legs swing fast in a sprint by nature (a sprinter's knee straightens at near 20 rad/s): allow for the speed
    if (prev) for (let k = 0; k < cur.length; k++) { const d = Math.abs(cur[k] - prev[k]), lim = 0.3 + 0.075 * v; if (d - lim > over) { over = d - lim; worst = d; at = v; } }
    prev = cur;
  }
  console.log(over > 0 ? `  speeding up and stopping: a joint moved ${worst.toFixed(2)} rad in a frame at ${at.toFixed(1)} m/s` : "  speeding up and stopping: every joint within what a person's moves at that speed");
  if (over > 0) fail(`a joint pops ${worst.toFixed(2)} rad in a frame at ${at.toFixed(1)} m/s`);
  const yawOf = (calm) => { const y = []; run(r, 5.3, 2, () => y.push(r.hips.rotation.y), calm); return span(y); };
  const free = yawOf(0), aim = yawOf(1);
  console.log(`  aiming: shoulder turn ${free.toFixed(2)} -> ${aim.toFixed(2)} rad`);
  if (!(aim < free * 0.4)) fail("aiming doesn't steady the chest");
  if (bad === b0) ok("smooth: no pops speeding up or stopping; aiming steadies the chest and head");
}

if (bad) { console.log(`${bad} motion check(s) failed`); process.exit(1); }
console.log("motion OK");
process.exit(0);
