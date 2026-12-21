import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const game = await bootGame();
const traffic = game["07"], vehicles = game["04"];
const { carModel } = await import("../src/game/car-model.js");
const { simVehicle } = await import("../src/game/34-vehicle-physics.js");
assert.ok(Math.abs(traffic.TTYPES.reduce((n,t)=>n+t.weight,0)-1)<1e-9);
for (const key of ["luxury","trail"]) {
  const t = traffic.TTYPES.find(t=>t.name===key);
  assert.ok(t.weight>0 && traffic.TSHAPE[key].neu);
  const v = vehicles.buildFromTraffic(t,0x232a37);
  const parts = carModel(key);
  assert.equal(v.cm.key,key);
  assert.equal(v.spec.sound,key);
  assert.equal(v.doors.length,4);
  assert.ok(!v.twoSeater);
  for (const d of v.doors) {
    const name="Door"+(d.hingeZ>0?"F":"R")+(d.side>0?"L":"R");
    assert.equal(d.skin.geometry,parts[name].geo);
    assert.ok(parts[name+"Win"]);
    d.skin.geometry.computeBoundingBox();
    const delta=Math.abs(d.pivot.position.z-d.skin.geometry.boundingBox.max.z);
    assert.ok(delta<.04,key+" "+name+" hinge offset "+delta);
  }
  vehicles.set_car(v);
  game["05"].session.mode="drive";
  v.pos.copy(vehicles.ownCar.pos);
  const start=v.pos.clone();
  for(let i=0;i<30;i++) simVehicle(v,1/60,{f:true,steer:0});
  assert.ok(v.pos.distanceTo(start)>.1,key+" did not drive");
  console.log(key,"traffic, four hinged doors, glass, engine and acceleration OK");
}

// Breakable windows and damage stages for the two new bodies, in both looks (model and classic).
// check:glassbreak and check:damagelook list their designs by hand; this covers luxury and trail the same way.
{
  const THREE = await import("three");
  const D = game["10"];
  const GB = await import("../src/game/glass-break.js");
  const L = await import("../src/game/damage-look.js");
  const CM = await import("../src/game/car-model.js");
  const triArea = (a, i) => {
    const ux = a[i+3]-a[i], uy = a[i+4]-a[i+1], uz = a[i+5]-a[i+2], vx = a[i+6]-a[i], vy = a[i+7]-a[i+1], vz = a[i+8]-a[i+2];
    return Math.hypot(uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx) / 2;
  };
  const paneArea = (p) => { const a = p.e.geo.attributes.position.array; let s = 0; for (const t of p.tris) s += triArea(a, t*9); return s; };
  const aimAt = (v, p) => {
    const a = p.e.geo.attributes.position.array;
    let best = p.tris[0], ba = -1;
    for (const t of p.tris) { const s = triArea(a, t*9); if (s > ba) { ba = s; best = t; } }
    const i = best*9, c = new THREE.Vector3((a[i]+a[i+3]+a[i+6])/3, (a[i+1]+a[i+4]+a[i+7])/3, (a[i+2]+a[i+5]+a[i+8])/3);
    p.e.mesh.updateWorldMatrix(true, false);
    c.applyMatrix4(p.e.mesh.matrixWorld);
    const n = p.n.clone().transformDirection(v.group.matrixWorld);
    return { point: c.clone().addScaledVector(n, .6), dir: n.clone().negate() };
  };
  const geoOf = (v) => { const out = new Map(); v.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) out.set(o, o.geometry); }); return out; };
  const mats = (v) => { const out = []; v.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) out.push(...[].concat(o.material)); }); return out; };
  const kinds = (v) => mats(v).map((x) => x.userData.damaged).filter(Boolean);
  const reset = (v, x) => {
    v.pos.set(x, 0, 0); v.heading = 0; v.vel.set(0, 0, 0); v.group.position.copy(v.pos); v.group.rotation.set(0, 0, 0);
    v.wreck = false; v.health = 100; v.racing = false; v.remote = false;
    D.repairVehicle(v); v.group.updateMatrixWorld(true);
  };
  let far = 0;
  const glass = (name, v) => {
    reset(v, 0);
    const geo0 = geoOf(v), src = new Map();
    for (const [, g] of geo0) src.set(g, g.attributes.position.array.slice());
    const G = GB.glassOf(v);
    const panes = G.panes.filter((p) => p.e.mesh.visible && p.e.geo === p.e.mesh.geometry);
    assert.ok(panes.length >= 4 && panes.length <= 60, `${name}: ${panes.length} window panes`);
    const key = (a, i) => Math.round(a[i]*1e4)+","+Math.round(a[i+1]*1e4)+","+Math.round(a[i+2]*1e4);
    const corners = (p) => { const a = p.e.orig, out = new Set(); for (const t of p.tris) for (let j = 0; j < 9; j += 3) out.add(key(a, t*9+j)); return out; };
    for (const e of G.byMesh.values()) for (const f of e.panes.filter((p) => p.face === 0)) {
      const c = corners(f);
      for (const r of e.panes) assert.ok(!(r.face === 4 && r.n.z > .1 && [...corners(r)].some((k) => c.has(k))), `${name}: windscreen split into a roof pane`);
    }
    const areas = new Map(panes.map((p) => [p, paneArea(p)]));
    const inDoor = (p) => v.doors.some((d) => { for (let o = p.e.mesh; o; o = o.parent) if (o === d.pivot) return true; return false; });
    const hit = new Set();
    for (const p of panes) {
      if (p.broken) continue;
      const before = GB.brokenPanes(v), { point, dir } = aimAt(v, p), got = GB.shootGlass(v, point, dir);
      assert.equal(GB.brokenPanes(v), before + (got ? 1 : 0), `${name}: one shot broke several panes`);
      if (!got) continue;
      hit.add(got);
      assert.ok(paneArea(got) < 1e-9, `${name}: a broken pane kept its area`);
      for (const q of panes) if (!q.broken) assert.ok(Math.abs(paneArea(q) - areas.get(q)) < 1e-9, `${name}: an unbroken pane changed`);
      assert.notEqual(GB.shootGlass(v, point, dir), got, `${name}: the same pane broke twice`);
    }
    const hs = [...hit];
    assert.ok(hs.some((p) => p.n.z > .3 && p.c.z > 0), `${name}: the windscreen doesn't break`);
    for (const s of [1, -1]) assert.ok(hs.some((p) => Math.sign(p.n.x) === s && Math.abs(p.n.x) > .7), `${name}: a side window doesn't break`);
    if (panes.some(inDoor)) assert.ok(hs.some(inDoor), `${name}: a door's window doesn't break`);
    D.repairVehicle(v); GB.glassOf(v);
    D.damageVehicle(v, 9, 3, 0); D.damageVehicle(v, 40, 0, 0);
    assert.equal(GB.brokenPanes(v), 0, `${name}: a light knock or a centre hit broke glass`);
    v.health = 100; D.damageVehicle(v, 25, 3, 0);
    const cr = v.glass.panes.filter((p) => p.broken);
    assert.equal(cr.length, 1, `${name}: a hard side crash broke ${cr.length} panes`);
    assert.ok(cr[0].c.clone().applyMatrix4(v.group.matrixWorld).x > 0, `${name}: a crash broke glass on the far side`);
    v.health = 5; D.explodeVehicle(v);
    assert.equal(v.glass.panes.filter((p) => !p.broken && p.e.mesh.visible).length, 0, `${name}: a wreck kept windows`);
    D.repairVehicle(v);
    assert.ok(!v.glass, `${name}: repair left the glass state`);
    for (const [o, g] of geoOf(v)) if (geo0.get(o)) assert.equal(g, geo0.get(o), `${name}: repair didn't restore a mesh`);
    for (const [g, a] of src) { const b = g.attributes.position.array; assert.ok(b.length === a.length && b.every((x, i) => x === a[i]), `${name}: a shared geometry changed`); }
    reset(v, 5000 + far++ * 60);
    console.log(`${name}: windows OK (${panes.length} panes, ${hs.length} broke)`);
  };
  const stages = (name, v) => {
    reset(v, 0);
    const r0 = v.paint.roughness, n0 = mats(v).length;
    const setTo = (h) => { let g = 0; while (v.health > h && g++ < 50) D.damageVehicle(v, Math.min(9, v.health - h + .6), v.pos.x + 1.2, v.pos.z, false); D.vehicleFx(v, .016); };
    D.vehicleFx(v, .016);
    assert.ok(L.damageStage(v) === 0 && !kinds(v).length, `${name}: a clean car shows damage`);
    setTo(75); assert.ok(L.damageStage(v) === 1 && v.paint.roughness > r0 + .05 && !kinds(v).length, `${name}: light damage`);
    setTo(50); assert.ok(L.damageStage(v) === 2 && kinds(v).includes("cracked"), `${name}: moderate damage has no cracked glass`);
    setTo(30); assert.ok(L.damageStage(v) === 3 && !(v.lamps || []).some((x) => x.visible), `${name}: heavy damage`);
    setTo(8); assert.equal(L.damageStage(v), 4, `${name}: critical`);
    D.explodeVehicle(v); D.vehicleFx(v, .016);
    assert.ok(kinds(v).includes("sooty") && v.paint.roughness > .8, `${name}: the wreck isn't burnt`);
    D.repairVehicle(v); D.vehicleFx(v, .016);
    assert.ok(!kinds(v).length && Math.abs(v.paint.roughness - r0) < 1e-6 && mats(v).length === n0, `${name}: repair didn't restore the look`);
    reset(v, 5000 + far++ * 60);
    console.log(`${name}: damage stages OK`);
  };
  for (const key of ["luxury", "trail"]) {
    const v = vehicles.buildFromTraffic(traffic.TTYPES.find((t) => t.name === key), 0x5a7a6e);
    glass(key, v); stages(key, v);
    CM.setCarMode(v, "classic"); glass(key + "/classic", v); CM.setCarMode(v, "new");
  }
}

// Catalogue (35.1), registration and chop tier, handling place in the fleet.
{
  const { streetValue } = await import("../src/game/vehicle-values.js");
  const { chopShare } = await import("../worker/vehicles.js");
  const H = vehicles.HANDLING;
  const lux = streetValue("luxury"), trail = streetValue("trail");
  assert.ok(lux && lux.tier === "Sport" && lux.value >= 60000 && lux.value <= 150000 && lux.fee === Math.round(lux.value * .15), "luxury catalogue entry");
  assert.ok(trail && trail.tier === "Everyday" && trail.value >= 12000 && trail.value <= 35000 && trail.fee === Math.max(1000, Math.round(trail.value * .15)), "trail catalogue entry");
  for (const q of [lux, trail]) { const s = chopShare(q.tier, 0); assert.ok(s >= .1 && s <= .2, "chop share " + s); }
  assert.ok(H.luxury.maxSpd > H.sedan.maxSpd && H.luxury.maxSpd < H.muscle.maxSpd && H.luxury.sound === "luxury", "the luxury sedan sits between the sedan and the muscle car");
  assert.ok(H.trail.mass > H.suv.mass && H.trail.maxSpd < H.sedan.maxSpd && H.trail.sound === "trail", "the off-road SUV is heavier than the SUV and slower than a sedan");
  console.log("catalogue, registration fee, chop share and handling OK");
}
console.log("check:fleet passed");
process.exit(0);
