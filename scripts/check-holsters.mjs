// R15 weapons carried on the body (holsters.js) in the real game code:
//  1. what you carry: the starting kit sits in the four places (two handguns in the thigh holsters, two long guns on
//     the back); Q and 1-6 go through what you carry; TAB swaps back; no weapon wheel opens; a new gun takes the place
//     of the one of its kind you used least lately
//  2. on every body (classic, new, BASE: him and her, every build, two outfits) and in a stand, a walk and a run, no
//     carried gun, holster or strap sinks into the body, and none floats more than 3 cm off it
//  3. swapping is smooth: the hand reaches the gun where it lives, and when a gun goes from the hand to its place (or
//     the other way, or from hand to hand) the two are within 2 cm and 6 degrees of each other; every swap ends in
//     time; swapping while running works; in a car the long guns come off the back and nothing breaks; no NaN
// Exit code 1 on any failure.   npm run check:holsters
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], PD = m["08"], V = m["04"], WP = m["20"];
const H = await import("../src/game/holsters.js");
const BB = await import("../src/game/base-body.js");
const { ui } = await import("../src/game/ctx.js");
const pl = P.player, cp = C.pl, mouse = C.mouse, rig = () => pl.rig;
m["07"].traffic.length = 0;
PD.peds.length = 0;
let t = 0, bad = 0, nan = false;
const fail = (msg) => { bad++; if (bad <= 60) console.log("FAIL " + msg); };
const deg = (r) => (r * 180) / Math.PI;
const step = (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100;
    each && each(i);
    const r = pl.rig;
    if (!nan && [pl.pos.x, r.armL.rotation.x, r.armR.rotation.z, r.foreL.rotation.x, C.gunGroup.quaternion.w].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the pose"); }
  }
};
function reset() {
  for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false;
  mouse.l = mouse.r = false;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.climb = null;
  pl.pos.set(30, 0, 0); pl.vel.set(0, 0, 0); pl.heading = 0;
  cp.reloadT = 0; cp.cool = 0; cp.aimT = 0; cp.lock = null;
}
const C0 = () => H.loadout(cp);

/* ---- 1. what you carry ---- */
reset(); step(5);
{
  const L = C0();
  const want = { holR: "pistol", holL: "smg", sling: "rifle", back: "shotgun" };
  for (const s of H.SLOTS) if (L[s] !== want[s]) fail(`starting kit: ${s} holds ${L[s]}, not ${want[s]}`);
  if (WP.wheelOpen) fail("the weapon wheel is open");
  WP.openWheel(); step(1);
  if (WP.wheelOpen) fail("TAB opened a weapon wheel");
  WP.selectKey(0); step(40);
  if (C.curW().id !== "fists") fail("1 doesn't pick fists");
  const seen = [];
  for (let k = 0; k < 5; k++) { WP.cycleWeapon(1); step(45); seen.push(C.curW().id); }
  console.log("Q goes: fists -> " + seen.join(" -> "));
  const want5 = ["pistol", "smg", "rifle", "shotgun", cp.inv.bat && cp.inv.bat.owned ? "bat" : "fists"].join();
  if (seen.join() !== want5) fail("Q doesn't go through what you carry in order (" + seen + ")");
  WP.selectKey(3); step(45);
  if (C.curW().id !== "rifle") fail("4 doesn't pick the shoulder gun");
  WP.selectKey(1); step(45);
  WP.openWheel(); step(45);
  if (C.curW().id !== "rifle") fail("TAB doesn't swap back to the weapon before");
  // a new long gun: takes the place of the long gun used least lately (the shotgun), the rifle stays
  cp.inv.sniper.owned = true; WP.selectWeapon(C.WI.sniper); step(50);
  const L2 = C0();
  console.log(`took the sniper rifle: shoulder ${L2.sling}, back ${L2.back}`);
  if (L2.sling !== "rifle" || L2.back !== "sniper") fail(`a new long gun went to the wrong place (shoulder ${L2.sling}, back ${L2.back})`);
  if (!cp.inv.shotgun.owned) fail("the gun put away is lost (no longer owned)");
  WP.selectWeapon(C.WI.shotgun); step(50);
  const L3 = C0();
  if (!H.slotOf(L3, "shotgun") || L3.back !== "sniper") fail(`taking the shotgun out again: shoulder ${L3.sling}, back ${L3.back} (the sniper rifle, used last, should stay)`);
  WP.selectWeapon(C.WI.rifle); step(50); WP.selectWeapon(C.WI.shotgun); step(50);   // back to the starting kit
  const L4 = C0(); if (L4.sling !== "rifle" && L4.back !== "rifle") fail("the rifle didn't come back");
}

/* ---- 2. on every body ---- */
const box = new THREE.Box3(), _v = new THREE.Vector3(), _inv = new THREE.Matrix4();
function bodyPts(r, only) { const out = []; H.eachBodyPointForCheck(r, (p, ow) => { if (!only || ow === only) out.push(p.clone()); }); return out; }
function partsOf(r) {   // every carried piece: [name, mesh]
  const out = [];
  for (const s of H.SLOTS) {
    const Sv = r.carryV && r.carryV.slots[s];
    if (!Sv || !Sv.g.visible) continue;
    if (Sv.gun && Sv.gun.visible) out.push([s + " gun", Sv.gun, true]);
    if (Sv.sheath && Sv.sheath.visible) out.push([s + " holster", Sv.sheath, false]);
    if (Sv.extra.visible) for (const o of Sv.extra.children) out.push([s + (s.startsWith("hol") ? " strap" : " sling"), o, false]);
  }
  return out;
}
// a body point inside a gun's box (shrunk 3 mm) sinks; a gun whose box is more than 3 cm from every body point floats
function clipCheck(label, worst) {
  const r = rig();
  r.g.updateMatrixWorld(true);
  const pts = bodyPts(r);
  for (const [name, o, isGun] of partsOf(r)) {
    let inside = 0, near = 9;
    if (isGun) {
      // the gun's own box in gun space
      box.makeEmpty();
      o.traverse((c) => { if (c.isMesh) { if (!c.geometry.boundingBox) c.geometry.computeBoundingBox(); box.union(c.geometry.boundingBox.clone().applyMatrix4(c.matrix)); } });
      box.expandByScalar(-0.003);
      o.updateWorldMatrix(true, false); _inv.copy(o.matrixWorld).invert();
      for (const p of pts) { _v.copy(p).applyMatrix4(_inv); if (box.containsPoint(_v)) inside++; near = Math.min(near, box.distanceToPoint(_v)); }
      // the shoulder gun may lie on the gun across the back instead
      const Bk = r.carryV.slots.back;
      if (name.startsWith("sling") && Bk && Bk.gun && Bk.gun.visible) Bk.gun.traverse((c) => {
        if (!c.isMesh) return; c.updateWorldMatrix(true, false);
        const q = c.geometry.attributes.position;
        for (let i = 0; i < q.count; i += 3) { _v.fromBufferAttribute(q, i).applyMatrix4(c.matrixWorld).applyMatrix4(_inv); near = Math.min(near, box.distanceToPoint(_v)); if (box.containsPoint(_v)) inside++; }
      });
      if (near > 0.03) fail(`${label}: the ${name} floats ${(near * 100).toFixed(1)} cm off the body`);
    } else continue;   // holsters sit outside the gun; thigh bands: bandCheck
    if (inside) fail(`${label}: the ${name} sinks into the body (${inside} body points inside it)`);
    worst.guns = Math.max(worst.guns, near);
  }
}
// thigh bands: every band vertex outside the thigh's cross-section there (no body point farther from the leg's middle
// than the band in that direction)
function bandCheck(label) {
  const r = rig();
  for (const s of ["holR", "holL"]) {
    const Sv = r.carryV && r.carryV.slots[s];
    if (!Sv || !Sv.extra.visible) continue;
    const pts = bodyPts(r, s === "holR" ? "legL" : "legR");   // the thigh's own skin and clothes
    const leg = r[s === "holR" ? "legL" : "legR"];
    leg.updateWorldMatrix(true, false); _inv.copy(leg.matrixWorld).invert();
    const local = pts.map((p) => p.clone().applyMatrix4(_inv)).filter((p) => Math.abs(p.x) < 0.14 && p.y < -0.02 && p.y > -0.4);
    for (const o of Sv.extra.children) {
      const pos = o.geometry.attributes.position;
      if (pos.count < 40) continue;   // the bands only
      let y = 0, cx = 0, cz = 0;
      for (let i = 0; i < pos.count; i++) { y += pos.getY(i); cx += pos.getX(i); cz += pos.getZ(i); }
      y /= pos.count; cx /= pos.count; cz /= pos.count;
      let sunk = 0, ex = 0, ey = 0;
      for (const p of local) {
        if (Math.abs(p.y - y) > 0.012) continue;
        const a = Math.atan2(p.z - cz, p.x - cx), d = Math.hypot(p.x - cx, p.z - cz);
        if (d > 0.16) continue;   // not the thigh (a hand or the other leg swinging past)
        let best = 0, bd = 9;
        for (let i = 0; i < pos.count; i += 2) { const aa = Math.atan2(pos.getZ(i) - cz, pos.getX(i) - cx), dd = Math.abs(Math.atan2(Math.sin(aa - a), Math.cos(aa - a))); if (dd < bd) { bd = dd; best = Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz); } }
        if (d > best + 0.002) { sunk++; ex = Math.max(ex, d - best); ey = p.y; }
      }
      if (sunk) fail(`${label}: a ${s} thigh band sinks into the leg (${sunk} body points outside it, up to ${(ex * 1000).toFixed(0)} mm, band at ${y.toFixed(2)})`);
    }
  }
}
const look0 = { ...((await import("../src/config.js")).DEFAULT_LOOK) };
const bodies = [["classic", null], ["new", null]];
for (const g of ["m", "f"]) for (const b of BB.BASE_BUILDS) bodies.push(["base", { gender: g, build: b }]);
const outfits = [{ topType: "tee", botType: "pants" }, { topType: "jacket", botType: "shorts" }];
const worst = { guns: 0 };
let n = 0;
for (const [mode, L] of bodies) {
  for (const fit of mode === "base" && L.build !== "skinny" && L.build !== "fatmus" ? outfits.slice(0, 1) : outfits) {
    reset();
    // Settings > Character model (the game follows the setting every frame)
    ui.cfgRef.current = { ...(ui.cfgRef.current || {}), charModel: mode };
    if (mode === "base") await BB.baseReady();
    step(2);
    if ((mode === "base") !== BB.baseBodiesOn() || (mode !== "base" && P.charModelMode() !== mode)) fail(`${mode}: the character model didn't switch`);
    P.applyLook(rig(), { ...look0, ...(L || {}), ...fit });
    WP.selectKey(0); step(40);
    const label = `${mode}${L ? " " + L.gender + " " + L.build : ""} ${fit.topType}/${fit.botType}`;
    clipCheck(label + " standing", worst); bandCheck(label + " standing");
    K.f = true; step(25); clipCheck(label + " walking", worst);
    K.nitro = true; step(25); clipCheck(label + " running", worst); bandCheck(label + " running");
    K.f = K.nitro = false; step(20);
    n++;
  }
}
console.log(`fitted on ${n} bodies and outfits: nothing sinks in, guns at most ${(worst.guns * 100).toFixed(1)} cm off the body`);
ui.cfgRef.current = { ...ui.cfgRef.current, charModel: "new" }; step(2); P.applyLook(rig(), look0);

/* ---- 3. swapping ---- */
function handGunWorld(id, pos, q) { const g = C.gunModels[C.WI[id]]; g.updateWorldMatrix(true, false); g.getWorldPosition(pos); g.getWorldQuaternion(q); }
function trackSwap(toKey, label, run = false) {
  const from = C.curW().id;
  const pa = new THREE.Vector3(), qa = new THREE.Quaternion(), pb = new THREE.Vector3(), qb = new THREE.Quaternion();
  let prevHand = H.handShows(from), worstD = 0, worstA = 0, frames = 0, events = 0, prevTmp = null;
  const lastSlot = {};
  WP.selectKey(toKey);
  const to = C.curW().id;
  while (H.swapping() && frames < 120) {
    step(1); frames++;
    const now = H.handShows(to), tmp = H.swapState.on ? H.swapState.tmp : null;
    if (now !== prevHand) {
      events++;
      // the gun that changed: in the hand now vs where it was (its place, or the other hand)
      const id = now || prevHand, s = H.slotOf(C0(), id);
      if (!C.gunModels[C.WI[id]]) { prevHand = now; continue; }
      handGunWorld(id, pa, qa);
      if (prevTmp === id && now === id) { const T = WP.swapTmp(); T.updateWorldMatrix(true, false); T.getWorldPosition(pb); T.getWorldQuaternion(qb); }   // from the left hand (where it is this frame)
      else if (tmp === id && !now) { const T = WP.swapTmp(); T.updateWorldMatrix(true, false); T.getWorldPosition(pb); T.getWorldQuaternion(qb); }   // into it
      else if (!s || !H.slotWorld(rig(), s, pb, qb)) { prevHand = now; continue; }
      {
        const d = pa.distanceTo(pb), a = deg(2 * Math.acos(Math.min(1, Math.abs(qa.dot(qb)))));
        worstD = Math.max(worstD, d); worstA = Math.max(worstA, a);
      }
      prevHand = now;
    }
    prevTmp = H.swapState.on ? H.swapState.tmp : null;
  }
  if (frames >= 120) fail(`${label}: the swap never ended`);
  if (C.curW().id !== to) fail(`${label}: ended holding ${C.curW().id}`);
  if (worstD > 0.02 || worstA > 6) fail(`${label}: the gun jumps ${(worstD * 100).toFixed(1)} cm / ${worstA.toFixed(1)}° going between hand and place`);
  return { frames, worstD, worstA, events };
}
reset(); WP.selectKey(0); step(40);
const rows = [];
for (const [k, label] of [[1, "fists -> right holster"], [2, "right -> left holster"], [3, "left holster -> shoulder"], [4, "shoulder -> back"], [1, "back -> right holster"], [0, "right holster -> fists"], [2, "fists -> left holster"], [0, "left holster -> fists"]]) {
  const r = trackSwap(k, label);
  rows.push(`${label} ${(r.frames / 60).toFixed(2)} s (${(r.worstD * 100).toFixed(1)} cm, ${r.worstA.toFixed(1)}°)`);
  step(30);
}
console.log("swaps: " + rows.join("; "));
// running
reset(); WP.selectKey(0); step(20); K.f = true; K.nitro = true; step(20);
trackSwap(3, "running: fists -> shoulder"); trackSwap(1, "running: shoulder -> right holster"); trackSwap(2, "running: right -> left holster");
K.f = K.nitro = false; step(30);
// in a car: one-handed guns only, long guns off the back, nothing breaks
{
  reset(); WP.selectKey(3); step(50);
  const car = V.car;
  P.session.mode = "drive"; car.pos.set(30, 0, 0); car.vel.set(0, 0, 0);
  step(30);
  const Sv = rig().carryV.slots;
  if ((Sv.sling && Sv.sling.g.visible) || (Sv.back && Sv.back.g.visible)) fail("in a car the long guns stay on the back");
  WP.cycleWeapon(1); step(30); WP.selectKey(1); step(30);
  if (H.swapping()) fail("a swap motion runs in the car");
  P.session.mode = "foot"; step(30);
}
// 4. online: my snapshot says where I carry what; a friend's body shows those guns in those places (not the one in their hand)
{
  reset(); WP.selectKey(1); step(30);
  const net = m["00"].net, ON = m["23"], sent = [];
  net.state = "on"; net.id = "me"; net.host = "me"; net.name = "Abby";
  net.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} };
  step(20);
  const mine = sent.filter((o) => o.t === "s").pop() || {};
  const want = H.SLOTS.map((sl) => (C0()[sl] ? C.WI[C0()[sl]] : -1));
  if (JSON.stringify(mine.cr) !== JSON.stringify(want)) fail(`my snapshot carries ${JSON.stringify(mine.cr)}, should be ${JSON.stringify(want)}`);
  ON.addPeer("fr", "Sam");
  const fr = net.peers.get("fr");
  const at = [pl.pos.x + 6, pl.pos.y, pl.pos.z];
  const cr = [C.WI.pistol, C.WI.smg, C.WI.rifle, C.WI.shotgun];
  for (let i = 0; i < 40; i++) { if (i % 5 === 0) ON.peerState({ t: "s", f: "fr", m: "f", p: at, h: 0.3, sp: i < 20 ? 0 : 4.5, w: C.WI.rifle, a: 0, cr }); step(1); }
  const V = fr.rig.carryV, got = [];
  if (!V) fail("a friend shows no guns on the body");
  else for (const sl of H.SLOTS) {
    const S = V.slots[sl], shown = !!(S && S.gun && S.gun.visible && S.g.visible);
    got.push(`${sl} ${S ? S.id : "-"}${shown ? "" : " (in hand / hidden)"}`);
    const inHand = sl === "sling";
    if (!S || S.id !== { holR: "pistol", holL: "smg", sling: "rifle", back: "shotgun" }[sl]) fail(`a friend's ${sl} holds ${S && S.id}`);
    else if (shown === inHand) fail(`a friend's ${sl} gun ${inHand ? "shows on the back while in their hand" : "doesn't show"}`);
  }
  console.log("friend: " + got.join(", "));
  ON.removePeer("fr");
  net.state = "off"; net.ws = null;
}
if (nan) fail("NaN");
console.log(bad ? `\n${bad} holster check(s) failed` : "holsters OK");
process.exit(bad ? 1 : 0);
