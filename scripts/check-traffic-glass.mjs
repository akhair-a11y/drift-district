// check:trafficglass — stage 15.5b breakable windows on the instanced traffic cars (src/game/traffic-glass.js).
// For every traffic type with windows, in the Blender-made look and the classic (code-built) look:
//   each glass mesh is cut into its four zones with no triangle lost or doubled
//   a bullet (applyHit, from a box point found like rayHit's) at the windscreen, the rear window and each side breaks
//   exactly that zone; a second bullet there breaks nothing more; a shot into the paint below the windows and one
//   down onto the roof break nothing
//   a car with broken glass is drawn by the zone meshes without its broken zones (and not by the whole-glass mesh);
//   a car with whole glass stays on the whole-glass mesh (no extra draw calls); a wreck draws no glass
//   the classic truck's windscreen box goes when its windscreen zone breaks
//   a slot that becomes a fresh car (spawnTraffic) has whole glass
//   a carjacked car keeps the broken windows (the panes of the same facing, on the same side in the world), and a car
//   returned to traffic keeps them too
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const T = m["07"], C = m["18"], J = m["09"], V = m["04"];
const TG = await import("../src/game/traffic-glass.js");
const GB = await import("../src/game/glass-break.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => console.log("ok:", msg);
const ty = (n) => T.TTYPES.find((t) => t.name === n);
const triCount = (g) => (g && g.attributes && g.attributes.position ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0);
const frame = () => T.renderTraffic(1 / 60);
for (let f = 0; f < 3; f++) frame();

// 1. the zones of every glass geometry add up to the whole
for (const set of [T.TSHAPE, T.HEAVY]) for (const key in set) {
  const tg = set[key].tg;
  if (!tg) continue;
  for (const look of ["classic", "neu"]) {
    const s = tg.geos[look];
    if (!s) continue;
    const want = triCount(s.geo), got = s.zones.reduce((a, g) => a + triCount(g), 0);
    if (Math.abs(want - got) > 0.01) fail(`${key} ${look}: zones hold ${got} triangles, the glass ${want}`);
    if (want && s.zones.filter((g) => triCount(g) > 0).length < (key === "bike" ? 1 : 3)) fail(`${key} ${look}: glass in only ${s.zones.filter((g) => triCount(g) > 0).length} zones`);
  }
}
if (!failed) ok("every traffic glass mesh splits into its zones, nothing lost");

// a slot to test with: placed alone, away from the others, heading at an angle
const t = T.traffic.find((o) => o.mode !== "off");
const place = (name, h = 0.7) => {
  t.type = ty(name); t.col = 0x2f5d9c; J.paintTraffic(t);
  t.pos.set(t.pos.x, NEWMAP ? t.pos.y : 0, t.pos.z); t.heading = h; t.vel.set(0, 0, 0); t.speed = 0;
  t.wreck = false; t.dmg = 0; t.burnT = 0; t.driverDead = false; t.riderGone = false; t.glassZ = 0;
  frame();
};
const base = () => (NEWMAP ? t.pos.y || 0 : 0);
// local car point -> world
const toW = (lx, ly, lz) => { const c = Math.cos(t.heading), s = Math.sin(t.heading); return new THREE.Vector3(t.pos.x + lx * c + lz * s, base() + ly, t.pos.z - lx * s + lz * c); };
const dirW = (lx, ly, lz) => { const c = Math.cos(t.heading), s = Math.sin(t.heading); return new THREE.Vector3(lx * c + lz * s, ly, -lx * s + lz * c).normalize(); };
// fire like the game: the box point rayHit would give, then applyHit
const fire = (from, dir) => {
  const b = t.type.body, u = t.type.up, y0 = base();
  const d = C.rayBox(from, dir, t.pos.x, t.pos.z, t.heading, b[0] / 2, y0, y0 + Math.max(b[3] + b[1] / 2, u[3] + u[1] / 2), b[2] / 2);
  if (!Number.isFinite(d)) return false;
  C.applyHit({ kind: "traffic", obj: t, point: from.clone().addScaledVector(dir, d) }, 20, dir, false);
  return true;
};
const shape = (name) => { const S = T.TSHAPE[T.shapeKey(ty(name))] || T.HEAVY[name]; return S && S.tg; };
const zoneShots = (B) => {   // from 6 m out at the glass box's middle height, straight at its centre
  const cx = (B.min.x + B.max.x) / 2, cy = (B.min.y + B.max.y) / 2, cz = (B.min.z + B.max.z) / 2;
  return [[0, [cx, cy, B.max.z + 6], [0, 0, -1]], [1, [cx, cy, B.min.z - 6], [0, 0, 1]], [2, [B.max.x + 6, cy, cz], [-1, 0, 0]], [3, [B.min.x - 6, cy, cz], [1, 0, 0]]];
};
const countOn = (tg) => ({ whole: tg.whole.count, zones: tg.zones.map((z) => z.count) });

for (const mode of ["new", "classic"]) {
  T.syncTrafficModels(mode);
  for (const name of ["sedan", "taxi", "suv", "super", "van", "truck", "bus", "muscle", "pickup", "luxury", "trail"]) {
    place(name);
    const tg = shape(name), before = countOn(tg);
    const gsB = tg.box || (() => { const box = new THREE.Box3(); for (const g of ty(name).glass) box.union(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0, g[3], g[4]), new THREE.Vector3(g[0], g[1], g[2]))); return box; })();
    // paint below the windows (side), and the roof from above: nothing breaks
    const low = Math.max(0.25, gsB.min.y - 0.3);
    fire(toW(gsB.max.x + 6, low, (gsB.min.z + gsB.max.z) / 2), dirW(-1, 0, 0));
    if (t.glassZ) fail(`${name} ${mode}: a shot into the paint below the windows broke glass (${t.glassZ})`);
    if (tg.box) {
      fire(toW((gsB.min.x + gsB.max.x) / 2, gsB.max.y + 4, (gsB.min.z + gsB.max.z) / 2), dirW(0, -1, 0));
      if (t.glassZ) fail(`${name} ${mode}: a shot down onto the roof broke glass (${t.glassZ})`);
    }
    t.driverDead = false;
    let want = 0;
    for (const [zone, o, d] of zoneShots(gsB)) {
      const has = tg.box ? tg.has[zone] : (ty(name)._gShape && ty(name)._gShape.has[zone]);
      const z0 = t.glassZ || 0;
      if (!fire(toW(...o), dirW(...d))) { fail(`${name} ${mode}: the zone ${zone} shot missed the car's box`); continue; }
      if (!has) { if ((t.glassZ || 0) !== z0) fail(`${name} ${mode}: zone ${zone} has no glass but broke`); continue; }
      want |= 1 << zone;
      if ((t.glassZ || 0) !== want) fail(`${name} ${mode}: a shot at zone ${zone} left zones ${t.glassZ} (want ${want})`);
      fire(toW(...o), dirW(...d));
      if ((t.glassZ || 0) !== want) fail(`${name} ${mode}: a second shot at zone ${zone} changed the glass`);
      if (zone === 0 && !tg.box && name === "truck") {   // the classic truck's windscreen box
        frame();
        const mm = new THREE.Matrix4(); T.tGlass.getMatrixAt(t.idx * 3 + 1, mm);
        if (new THREE.Vector3().setFromMatrixScale(mm).lengthSq() > 1e-9) fail("classic truck: its windscreen box is still drawn");
      }
    }
    frame();
    if (tg.box) {   // drawn by the zone meshes, without the broken ones
      const now = countOn(tg);
      if (now.whole !== before.whole - 1) fail(`${name} ${mode}: whole-glass mesh draws ${now.whole}, want ${before.whole - 1}`);
      for (let q = 0; q < 4; q++) if (now.zones[q] !== before.zones[q] + (want & (1 << q) ? 0 : 1)) fail(`${name} ${mode}: zone ${q} mesh draws ${now.zones[q]}`);
    }
    if (!want) fail(`${name} ${mode}: no window broke at all`);
    // a wreck draws no glass
    if (tg.box) {
      t.glassZ = 0; frame();
      const w0 = countOn(tg).whole;
      t.wreck = true; frame();
      const w1 = countOn(tg);
      if (w1.whole !== w0 - 1 || w1.zones.some((c, q) => c !== before.zones[q])) fail(`${name} ${mode}: a wreck still draws glass`);
      t.wreck = false;
    }
  }
}
if (!failed) ok("bullets break the windscreen, rear window and sides of every traffic type, one zone a shot");
T.syncTrafficModels("new");

// a fresh car in the slot has whole glass (same type and colour too)
place("sedan"); t.glassZ = 5; frame();
T.spawnTraffic(t, 15, 175, false);
frame();
if (TG.trafficGlass(t)) fail(`a respawned slot keeps broken glass (${TG.trafficGlass(t)})`);
place("suv"); t.glassZ = 3; t.type = ty("sedan"); frame();
if (TG.trafficGlass(t)) fail("a slot that holds another car keeps the old car's broken glass");
else ok("a recycled traffic slot has whole glass");

// carjack: the windscreen and the +x side shot out stay out on the drivable car, on the same side in the world
place("sedan", 1.1);
const tg = shape("sedan"), [front, , side] = zoneShots(tg.box);
fire(toW(...front[1]), dirW(...front[2]));
fire(toW(...side[1]), dirW(...side[2]));
if (t.glassZ !== 5) fail(`sedan: windscreen + side shots gave zones ${t.glassZ}, want 5`);
const sideW = toW(tg.box.max.x, 1, 0);
const nBefore = V.vehicles.length;
J.startJack(t);
const v = V.vehicles.find((o, i) => i >= nBefore - 1 && o.kind === "jacked" && o.type === ty("sedan"));
if (!v) fail("carjack: no drivable car made");
else {
  const G = GB.glassOf(v), broken = G.panes.filter((p) => p.broken);
  if (!broken.length) fail("carjack: the jacked car's windows are all whole");
  if (broken.some((p) => p.face !== 0 && p.face !== 2)) fail(`carjack: other windows broke too (faces ${[...new Set(broken.map((p) => p.face))]})`);
  const shown = (p) => { for (let o = p.e.mesh; o && o !== v.group; o = o.parent) if (!o.visible) return false; return true; };
  if (G.panes.some((p) => (p.face === 0 || p.face === 2) && !p.broken && shown(p))) fail("carjack: a windscreen or side pane that was shot out is whole");
  v.group.updateMatrixWorld(true);
  const sp = broken.find((p) => p.face === 2);
  if (sp) {
    const w = sp.c.clone().applyMatrix4(v.group.matrixWorld), mid = v.pos.clone();
    const sideDir = sideW.clone().sub(new THREE.Vector3(t.pos.x, sideW.y, t.pos.z)).setY(0).normalize();
    if (w.sub(mid).setY(0).dot(sideDir) <= 0) fail("carjack: the broken side window is on the other side of the car");
  } else fail("carjack: no side pane broke");
  if (!failed) ok(`a carjacked car keeps its shot-out windows (${broken.length} panes)`);
  // back to traffic: the slot it lands in keeps them
  V.set_car(V.ownCar); m["05"].session.mode = "foot";
  J.returnToTraffic(v);
  const slot = T.traffic.find((o) => o.mode === "free" && o.type === ty("sedan") && Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) < 0.01);
  if (!slot) fail("return to traffic: no slot took the car");
  else if (TG.trafficGlass(slot) !== 5) fail(`return to traffic: the slot has zones ${TG.trafficGlass(slot)}, want 5`);
  else ok("a car returned to traffic keeps its broken windows");
}
console.log(failed ? `trafficglass: ${failed} problem(s)` : "traffic glass checks passed");
process.exit(failed ? 1 : 0);
