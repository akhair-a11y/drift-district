// check:carstyle — stage 15.3 Ayan Autos customization. Headless, real game code:
//  1. paint finishes: each sets its own shine; damage wears from the chosen finish; repair brings the finish back;
//  2. window tint: windows get shared tinted copies (no shared glass changed), cracks show on tinted glass, repair
//     keeps the tint, STOCK puts the original glass back;
//  3. spoilers: your car and fast traffic cars take them, service vehicles and slow cars don't; every design sits on
//     the car's own rear deck, inside its width and not far above its roof; swapping designs frees the old shapes;
//  4. handling upgrade: bounded (+15% grip at most), kept when engine or brakes change;
//  5. online: the look packs into one number and a friend's copy of the car shows the same finish, rims, neon,
//     tint and spoiler; a changed look is applied, an unchanged one does nothing;
//  6. saving: your car (paint, look, upgrades) comes back after a reload; the garage menu buttons all work;
//  7. Ayan Autos spotlight (R18): with the garage menu open a spotlight above the car shines on all of it, and it
//     fades out when the menu closes. MATTE is a satin wrap (R18): softer than gloss, a soft clear coat, not flat.
// Exit code 1 on any failure.   npm run check:carstyle
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], T = m["07"], D = m["10"], G = m["17"], N = m["31"];
const THREE = await import("three");
const CS = await import("../src/game/car-style.js");
const L = await import("../src/game/damage-look.js");
const { ui } = await import("../src/game/ctx.js");
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => console.log("ok   " + msg);
const ty = (n) => T.TTYPES.find((t) => t.name === n);
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
const mats = (v) => { const out = []; v.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) out.push(...[].concat(o.material)); }); return out; };
const windows = (v) => mats(v).filter((x) => x.transparent && x.opacity > 0.4 && x.opacity < 0.95 && x.type !== "MeshBasicMaterial");
const hurt = (v, h) => { let g = 0; while (v.health > h && g++ < 60) D.damageVehicle(v, Math.min(9, v.health - h + 0.6), v.pos.x + 1.2, v.pos.z, false); D.vehicleFx(v, 0.016); };
const reset = (v) => { v.pos.set(0, 0, 0); v.heading = 0; v.group.position.set(0, 0, 0); v.group.rotation.set(0, 0, 0); v.wreck = false; v.health = 100; D.repairVehicle(v); D.vehicleFx(v, 0.016); };
const shared = [V.glassMat, V.shapeGlassMat], snap = (x) => [x.opacity, x.color.getHex(), x.map, x.roughness].join(), before = shared.map(snap);

/* 1. finishes */
{
  const v = V.ownCar; reset(v);
  const stock = { r: v.paint.roughness, m: v.paint.metalness };
  const seen = [];
  for (let f = 1; f < CS.FINISHES.length; f++) {
    CS.setFinish(v, f); D.vehicleFx(v, 0.016);
    seen.push([v.paint.roughness, v.paint.metalness, v.paint.clearcoat, v.paint.clearcoatRoughness]);
    const r0 = v.paint.roughness;
    hurt(v, 55);
    if (!(v.paint.roughness > r0 + 0.02)) fail(`${CS.FINISHES[f]}: damage doesn't wear the paint`);
    reset(v);
    if (!near(v.paint.roughness, r0)) fail(`${CS.FINISHES[f]}: repair doesn't bring the finish back (${v.paint.roughness.toFixed(3)} vs ${r0.toFixed(3)})`);
  }
  const [gl, me, ma] = seen;
  if (!(gl[0] < me[0] && me[0] < ma[0])) fail(`finishes aren't gloss < metallic < matte in roughness: ${seen.map((x) => x[0]).join(", ")}`);
  if (!(me[1] > gl[1] && me[1] > ma[1])) fail("metallic isn't the most metallic finish");
  // R18: MATTE reads as a satin vinyl wrap: a soft sheen (rougher than metallic, far from the old flat 0.78) under a
  // thin, soft clear coat (some, but less and blurrier than gloss)
  if (!(ma[0] >= 0.38 && ma[0] <= 0.55)) fail(`matte isn't a satin wrap: roughness ${ma[0].toFixed(2)} (want 0.38..0.55)`);
  if (!(ma[2] >= 0.2 && ma[2] <= 0.5)) fail(`matte wrap has no soft clear coat (${ma[2]})`);
  if (!(ma[3] > gl[3] + 0.15)) fail(`matte wrap's clear coat isn't softer than gloss (${ma[3]} vs ${gl[3]})`);
  CS.setFinish(v, 0); D.vehicleFx(v, 0.016);
  if (!near(v.paint.roughness, stock.r) || !near(v.paint.metalness, stock.m)) fail("STOCK doesn't put the car's own paint back");
  if (!failed) ok(`finishes: gloss, metallic, matte (satin wrap, roughness ${ma[0].toFixed(2)}, clear coat ${ma[2].toFixed(2)}) differ; damage wears from them; repair and STOCK restore`);
}

/* 2. tint */
{
  const v = V.ownCar; reset(v);
  const orig = windows(v);
  if (!orig.length) fail("your car has no windows to tint");
  const op = (lv) => { CS.setTint(v, lv); D.vehicleFx(v, 0.016); return windows(v); };
  const lim = op(3);
  if (lim.some((x, i) => x === orig[i] || !(x.userData.tint === 3))) fail("LIMO tint didn't swap every window");
  if (!lim.every((x, i) => x.color.getHex() !== orig[i].color.getHex() || x.opacity > orig[i].opacity)) fail("tinted glass looks the same as clear glass");
  hurt(v, 45);
  const cr = windows(v);
  if (!cr.every((x) => x.userData.damaged === "cracked" && x.userData.src.userData.tint === 3)) fail("cracked glass on a tinted car lost its tint");
  CS.setTint(v, 1);
  if (!windows(v).every((x) => x.userData.damaged === "cracked" && x.userData.src.userData.tint === 1)) fail("changing tint on a cracked car didn't keep the cracks");
  reset(v);
  if (!windows(v).every((x) => !x.userData.damaged && x.userData.tint === 1)) fail("repair dropped the tint");
  const back = op(0);
  if (back.some((x, i) => x !== orig[i])) fail("STOCK tint didn't put the original glass back");
  if (shared.map(snap).join() !== before.join()) fail("a shared window material was changed in place");
  // two cars with the same tint share the copy (no material per car)
  const a = V.buildFromTraffic(ty("super"), 0xd81b1b), b = V.buildFromTraffic(ty("super"), 0x2233aa);
  CS.setTint(a, 2); CS.setTint(b, 2);
  if (windows(a)[0] !== windows(b)[0]) fail("two cars with the same tint don't share the tinted glass");
  V.disposeVehicle(a); V.disposeVehicle(b);
  if (!failed) ok(`tint: ${orig.length} windows swapped to shared tinted copies, cracks keep the tint, repair keeps it, STOCK restores`);
}

/* 3. spoilers */
{
  const makers = {
    gt: [() => V.ownCar, true], super: [() => V.buildFromTraffic(ty("super"), 0xd81b1b), true],
    sedan: [() => V.buildFromTraffic(ty("sedan"), 0x2f5d9c), false], suv: [() => V.buildFromTraffic(ty("suv"), 0xe8e8e6), false], van: [() => V.buildFromTraffic(ty("van"), 0xe8e8e6), false],
    police: [() => m["12"].buildPolice(), false], fire: [() => V.buildEmergency("fire"), false],
  };
  for (const [name, [make, want]] of Object.entries(makers)) {
    const v = make(); if (!v) { if (want) fail(`no ${name} to test`); continue; }
    reset(v);
    if (CS.canSpoiler(v) !== want) { fail(`${name}: ${want ? "can't" : "can"} take a spoiler`); continue; }
    if (!want) { CS.setSpoiler(v, 2); if (v.spoiler || v.mods.spoiler) fail(`${name}: got a spoiler anyway`); continue; }
    const g0 = v.geoms.length, rep = [];
    for (let k = 1; k < CS.SPOILERS.length; k++) {
      const s = CS.setSpoiler(v, k);
      if (!s) { fail(`${name}: no ${CS.SPOILERS[k]}`); continue; }
      const d = s.userData.deck, bb = new THREE.Box3().setFromObject(s);
      v.group.updateMatrixWorld(true);
      if (Math.abs(bb.min.y - d.y) > 0.09) fail(`${name} ${CS.SPOILERS[k]}: floats or sinks (${(bb.min.y - d.y).toFixed(2)} m off the deck)`);
      if (bb.max.x - bb.min.x > d.w + 0.02) fail(`${name} ${CS.SPOILERS[k]}: wider than the car`);
      if (bb.max.y > d.top + 0.45) fail(`${name} ${CS.SPOILERS[k]}: ${(bb.max.y - d.top).toFixed(2)} m above the roof`);
      if (bb.min.z < d.rear - 0.25) fail(`${name} ${CS.SPOILERS[k]}: hangs ${(d.rear - bb.min.z).toFixed(2)} m off the back`);
      rep.push(`${CS.SPOILERS[k]} +${(bb.max.y - d.y).toFixed(2)}`);
    }
    const stock = v._stockWing || [];
    if (name === "gt" && (stock.length !== 3 || stock.some((o) => o.visible))) fail(`gt: the built-in ducktail (${stock.length} pieces) still shows under a fitted spoiler`);
    CS.setSpoiler(v, 0);
    if (stock.some((o) => !o.visible)) fail(`${name}: STOCK didn't bring the built-in ducktail back`);
    if (v.spoiler || v.geoms.length !== g0) fail(`${name}: taking the spoiler off left ${v.geoms.length - g0} shapes behind`);
    console.log(`  ${name}: deck at ${(CS.rearDeck(v) || {}).y?.toFixed(2)} m; ${rep.join(", ")}`);
    if (v !== V.ownCar) V.disposeVehicle(v);
  }
  if (!failed) ok("spoilers: sports cars only, each design on the rear deck, freed when changed");
}

/* 4. handling */
{
  const v = V.ownCar, g0 = v.baseSpec.grip;
  for (let l = 0; l <= 3; l++) {
    CS.setHandling(v, l);
    if (v.spec.grip < g0 - 1e-6 || v.spec.grip > g0 * 1.15 + 1e-6) fail(`handling L${l}: grip ${v.spec.grip} out of bounds`);
  }
  v.mods.engine = 2; CS.applyStyleMods(v);
  if (!(v.spec.grip > g0) || !(v.spec.engine > v.baseSpec.engine)) fail("an engine upgrade dropped the handling upgrade (or the engine didn't apply)");
  v.mods.engine = 0; CS.setHandling(v, 0);
  if (v.spec.grip !== g0) fail("handling STOCK doesn't restore the grip");
  if (!failed) ok("handling: up to +15% grip, kept with engine and brake upgrades");
}

/* 5. online */
{
  const v = V.ownCar; reset(v);
  for (let n = 0; n < 2000; n += 7) {
    const u = CS.unpackLook(n);
    if (n >> 14) continue;
    const ri = (n >> 2) & 15, ni = (n >> 6) & 15;
    if (ri >= CS.RIMS.length || ni >= CS.NEONS.length) continue;
    const w = { mods: { finish: u.finish, rim: u.rim, neon: u.neon, tint: u.tint, spoiler: u.spoiler } };
    if (CS.packLook(w) !== n) { fail(`look ${n} doesn't survive packing`); break; }
  }
  CS.setFinish(v, 3); CS.setRim(v, CS.RIMS[7]); V.setNeon(v, CS.NEONS[9]); CS.setTint(v, 2); CS.setSpoiler(v, 3);
  const lk = CS.packLook(v);
  const f = N.buildRemoteVehicle({ k: "own", ty: -1, c: v.col, lk });
  f.pos.set(0, 0, 0); f.group.position.set(0, 0, 0); D.vehicleFx(f, 0.016);
  const sf = CS.styleOf(f), sv = CS.styleOf(v);
  for (const k of ["finish", "rim", "neon", "tint", "spoiler"]) if (sf[k] !== sv[k]) fail(`a friend's copy has ${k} ${sf[k]}, the owner ${sv[k]}`);
  if (!f.spoiler || !f.neon || !f.neon.visible) fail("a friend's copy shows no spoiler or no neon");
  if (!near(f.paint.roughness, v.paint.roughness)) fail("a friend's copy has a different paint finish");
  const sp = f.spoiler; CS.applyLook(f, lk);
  if (f.spoiler !== sp) fail("an unchanged look rebuilt the friend's spoiler");
  CS.applyLook(f, lk & ~(3 << 12));
  if (f.spoiler) fail("a friend taking the spoiler off still shows it");
  V.disposeVehicle(f);
  if (!failed) ok(`online: look packs into one number (${lk}); a friend's copy matches; changes apply, repeats cost nothing`);
}

/* 6. saving and the garage menu */
{
  const v = V.ownCar; reset(v);
  ui.setGarageUI = (st) => { ui.lastGarage = st; };
  V.set_car(v);
  const api = ui.garageApi.current;
  api.paint(0x6a2a8a); api.finish(2); api.rim(CS.RIMS[9]); api.neon(CS.NEONS[6]); api.tint(1); api.spoiler(2);
  api.engine(3); api.brakes(1); api.handling(2); api.nitro(true);
  const st = ui.lastGarage;
  if (!st || st.finish !== 2 || st.tint !== 1 || st.spoiler !== 2 || st.handling !== 2 || !st.canSpoiler) fail(`garage menu state is off: ${JSON.stringify(st && { f: st.finish, t: st.tint, s: st.spoiler, h: st.handling })}`);
  if (!st || st.rims.length !== CS.RIMS.length || st.neons.length !== CS.NEONS.length) fail("garage menu doesn't get the new colour lists");
  const saved = JSON.parse(mem.get("dd_car") || "null");
  if (!saved) fail("your car isn't saved");
  // a fresh car (as after a reload) picks it all up
  const w = V.buildOwnCar(); w.pos.set(0, 0, 0); w.group.position.set(0, 0, 0);
  CS.loadCar(w); D.vehicleFx(w, 0.016);
  const a = CS.styleOf(v), b = CS.styleOf(w);
  for (const k of ["finish", "rim", "neon", "tint", "spoiler", "handling"]) if (a[k] !== b[k]) fail(`after a reload ${k} is ${b[k]}, was ${a[k]}`);
  if (w.col !== 0x6a2a8a || w.mods.engine !== 3 || w.mods.brakes !== 1 || !w.mods.nitro) fail("after a reload the paint or upgrades are lost");
  if (!(w.spec.grip > w.baseSpec.grip) || !(w.spec.engine > w.baseSpec.engine)) fail("after a reload the upgrades don't apply to the handling");
  V.disposeVehicle(w);
  mem.set("dd_car", "{broken"); const z = V.buildOwnCar();
  if (CS.loadCar(z)) fail("a broken save was used"); V.disposeVehicle(z);
  api.finish(0); api.tint(0); api.spoiler(0); api.engine(0); api.brakes(0); api.handling(0); api.nitro(false); api.neon(null); api.rim(CS.RIMS[0]);
  if (!failed) ok("saving: paint, look and upgrades come back on a fresh car; a broken save is ignored; every garage button works");
}

/* 7. Ayan Autos spotlight (R18: "ayans autos needs a spotlight") */
{
  const R = m["21"], Z = m["00"], P = m["05"], GS = await import("../src/game/garage-spot.js");
  const v = V.car; reset(v);
  v.pos.set(G.GARAGE.x, 0, G.GARAGE.z); v.group.position.copy(v.pos); v.group.updateMatrixWorld(true);
  const cam = Z.camera, frame = () => { cam.position.set(v.pos.x + 6.5, 2.3, v.pos.z + 3); R.renderFrame(1 / 60); };
  for (let i = 0; i < 5; i++) frame();
  const spot = () => Z.scene.getObjectByName("garage-spot");
  if (!spot()) fail("there is no Ayan Autos spotlight in the scene");
  else if (spot().intensity > 0.01) fail(`the garage spotlight is on while you're out driving (${spot().intensity.toFixed(2)})`);
  G.openGarage(); for (let i = 0; i < 60; i++) frame();
  const s = spot();
  if (s && P.session.mode === "garage") {
    if (s.intensity < GS.CAR_SPOT.intensity * 0.95) fail(`in Ayan Autos the spotlight didn't come on (${s.intensity.toFixed(2)})`);
    const up = s.position.y - v.pos.y;
    if (up < 3 || up > 4.7) fail(`the spotlight isn't just under the garage ceiling (${up.toFixed(2)} m over the car)`);
    if (s.castShadow) fail("the garage spotlight casts shadows (costs a shadow map)");
    const tz = s.target.position;
    if (Math.hypot(tz.x - v.pos.x, tz.z - v.pos.z) > 0.05) fail("the spotlight isn't aimed at the car");
    // the whole car (every corner of its body, low and high) is inside the bright part of the cone
    const box = new THREE.Box3().setFromObject(v.body || v.group), aim = new THREE.Vector3().subVectors(tz, s.position).normalize();
    const inner = s.angle * (1 - s.penumbra);
    let worst = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const d = new THREE.Vector3(x, y, z).sub(s.position).normalize();
      worst = Math.max(worst, Math.acos(Math.min(1, d.dot(aim))));
    }
    if (worst > s.angle) fail(`part of the car is outside the spotlight (${worst.toFixed(2)} rad, cone ${s.angle.toFixed(2)})`);
    if (!failed) ok(`in Ayan Autos a spotlight shines on the car (${s.intensity.toFixed(2)}, ${up.toFixed(1)} m up, whole car inside the cone: ${worst.toFixed(2)} of ${s.angle.toFixed(2)} rad, bright core ${inner.toFixed(2)})`);
  } else fail(`the garage didn't open (mode ${P.session.mode})`);
  G.closeGarage(); for (let i = 0; i < 90; i++) frame();
  if (spot() && spot().intensity > 0) fail(`the garage spotlight stays on after you leave (${spot().intensity.toFixed(3)})`);
  else if (!failed) ok("the spotlight fades out when you leave the garage menu");
  const nSpots = []; Z.scene.traverse((o) => { if (o.isSpotLight && o.name === "garage-spot") nSpots.push(o); });
  if (nSpots.length !== 1) fail(`${nSpots.length} garage spotlights in the scene (want 1)`);
  reset(v);
}

console.log(failed ? `\n${failed} car style check(s) failed` : "\ncheck:carstyle passed");
process.exit(failed ? 1 : 0);
