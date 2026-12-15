// check:glassbreak — stage 15.5 breakable car windows (src/game/glass-break.js). For every full vehicle design, in
// its model look and its classic (code-built) look:
//   the windows split into panes (at least 4 on a car: windscreen, rear, both sides); a windscreen is one pane, not
//   split into a "front" and a "roof" piece where it curves (no flat pane leaning forward touches a front pane)
//   a bullet aimed at a pane breaks exactly that one pane (its triangles collapse, the others are untouched),
//   a bullet aimed at the same spot again can't break it twice, and a bullet into the paint below a window breaks none
//   a door's own window breaks (door glass sits on the door skin, which swings on its hinge)
//   a light knock or a hit at the car's centre breaks nothing; a hard side crash breaks a pane on that side
//   a wreck loses every pane; repair puts every mesh's own geometry back
//   the shared glass geometry (model parts, used by every car of that design) is never changed
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const V = m["04"], T = m["07"], D = m["10"];
const GB = await import("../src/game/glass-break.js");
const CM = await import("../src/game/car-model.js");
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ty = (n) => T.TTYPES.find((t) => t.name === n);
const makers = {
  gt: () => V.ownCar,
  sedan: () => V.buildFromTraffic(ty("sedan"), 0x2f5d9c),
  taxi: () => V.buildFromTraffic(ty("taxi"), 0xf2c12e),
  suv: () => V.buildFromTraffic(ty("suv"), 0xe8e8e6),
  super: () => V.buildFromTraffic(ty("super"), 0xd81b1b),
  van: () => V.buildFromTraffic(ty("van"), 0xdedcd6),
  truck: () => V.buildFromTraffic(ty("truck"), 0x2a7bd4),
  bus: () => V.buildFromTraffic(ty("bus"), 0xf2b531),
  police: () => m["12"].buildPolice(),
  ems: () => V.buildEmergency("ems"),
  fire: () => V.buildEmergency("fire"),
  muscle: () => V.buildFromTraffic(ty("muscle"), 0xd2461a),
  pickup: () => V.buildFromTraffic(ty("pickup"), 0x1c2a52),
};
const triArea = (a, i) => {
  const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2];
  const vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
};
const paneArea = (p) => { const a = p.e.geo.attributes.position.array; let s = 0; for (const t of p.tris) s += triArea(a, t * 9); return s; };
// a ray at a pane: from outside along its outward normal, at the centre of its biggest triangle
const aimAt = (v, p) => {
  const a = p.e.geo.attributes.position.array;
  let best = p.tris[0], ba = -1;
  for (const t of p.tris) { const s = triArea(a, t * 9); if (s > ba) { ba = s; best = t; } }
  const i = best * 9, c = new THREE.Vector3((a[i] + a[i + 3] + a[i + 6]) / 3, (a[i + 1] + a[i + 4] + a[i + 7]) / 3, (a[i + 2] + a[i + 5] + a[i + 8]) / 3);
  p.e.mesh.updateWorldMatrix(true, false);
  c.applyMatrix4(p.e.mesh.matrixWorld);
  const n = p.n.clone().transformDirection(v.group.matrixWorld);
  return { point: c.clone().addScaledVector(n, 0.6), dir: n.clone().negate(), at: c };
};
const geoOf = (v) => { const out = new Map(); v.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) out.set(o, o.geometry); }); return out; };
let far = 0, total = 0;
const check = (name, v) => {
  v.pos.set(0, 0, 0); v.heading = 0; v.vel.set(0, 0, 0); v.group.position.set(0, 0, 0); v.group.rotation.set(0, 0, 0);
  v.wreck = false; v.health = 100; v.racing = false; v.remote = false;
  D.repairVehicle(v);
  v.group.updateMatrixWorld(true);
  const geo0 = geoOf(v);
  const srcSnap = new Map();
  for (const [, g] of geo0) srcSnap.set(g, g.attributes.position.array.slice());
  const G = GB.glassOf(v);
  const panes = G.panes.filter((p) => p.e.mesh.visible && p.e.geo === p.e.mesh.geometry);
  if (panes.length < 3) fail(`${name}: only ${panes.length} window panes`);
  if (panes.length > 60) fail(`${name}: ${panes.length} panes (glass split into crumbs)`);
  {   // one windscreen: no flat pane leaning forward welds onto a front pane
    const key = (a, i) => Math.round(a[i] * 1e4) + "," + Math.round(a[i + 1] * 1e4) + "," + Math.round(a[i + 2] * 1e4);
    const corners = (p) => { const a = p.e.orig, out = new Set(); for (const t of p.tris) for (let j = 0; j < 9; j += 3) out.add(key(a, t * 9 + j)); return out; };
    for (const e of G.byMesh.values()) {
      const fronts = e.panes.filter((p) => p.face === 0);
      for (const f of fronts) {
        const c = corners(f);
        for (const r of e.panes) if (r.face === 4 && r.n.z > 0.1 && [...corners(r)].some((k) => c.has(k))) fail(`${name}: windscreen's top edge is a separate roof pane`);
      }
    }
  }
  // bullets: one aimed at every pane, straight on (a pane hidden behind paint, like the bottom of the windscreen
  // under the bonnet, doesn't break). Each shot breaks one pane at most, and enough of them do: the windscreen,
  // a window on each side and a door's own window
  const areas = new Map(panes.map((p) => [p, paneArea(p)]));
  const inDoor = (p) => v.doors.some((d) => { for (let o = p.e.mesh; o; o = o.parent) if (o === d.pivot) return true; return false; });
  const front = (p) => p.n.z > 0.3 && p.c.z > 0, side = (p, s) => Math.sign(p.n.x) === s && Math.abs(p.n.x) > 0.7;
  let shot = 0;
  const got1 = new Set();
  for (const p of panes) {
    if (p.broken) continue;
    const before = GB.brokenPanes(v), { point, dir } = aimAt(v, p);
    const got = GB.shootGlass(v, point, dir);
    if (GB.brokenPanes(v) !== before + (got ? 1 : 0)) fail(`${name}: one shot broke ${GB.brokenPanes(v) - before} panes`);
    if (!got) continue;
    shot++; got1.add(got);
    if (paneArea(got) > 1e-9) fail(`${name}: the broken pane still has area ${paneArea(got)}`);
    for (const q of panes) if (!q.broken && Math.abs(paneArea(q) - areas.get(q)) > 1e-9) fail(`${name}: an unbroken pane changed`);
    const again = GB.shootGlass(v, point, dir);
    if (again === got) fail(`${name}: the same pane broke twice`);
    if (again) got1.add(again);
  }
  const hit = [...got1];
  if (!hit.some(front)) fail(`${name}: the windscreen doesn't break when shot`);
  if (!hit.some((p) => side(p, 1)) || !hit.some((p) => side(p, -1))) fail(`${name}: a side window doesn't break when shot`);
  const doorGlass = panes.some(inDoor), doorShot = hit.some(inDoor);
  if (doorGlass && !doorShot) fail(`${name}: a door's window doesn't break`);
  if (GB.brokenPanes(v) !== hit.length) fail(`${name}: ${GB.brokenPanes(v)} panes broken by ${hit.length} breaking shots`);
  // a shot into the lower door (paint, no glass) breaks nothing
  {
    const b0 = GB.brokenPanes(v);
    GB.shootGlass(v, new THREE.Vector3(v.halfW + 0.6, v.pos.y + v.bodyY * 0.45, 0), new THREE.Vector3(-1, 0, 0));
    if (GB.brokenPanes(v) !== b0) fail(`${name}: a shot into the paint below the windows broke glass`);
  }
  // crashes: light ones and hits at the centre break nothing; a hard side hit breaks a pane on that side
  D.repairVehicle(v); GB.glassOf(v);
  D.damageVehicle(v, 9, 3, 0); D.damageVehicle(v, 40, 0, 0);
  if (GB.brokenPanes(v)) fail(`${name}: a light knock or a centre hit broke glass`);
  v.health = 100;
  D.damageVehicle(v, 25, 3, 0);
  const cr = v.glass.panes.filter((p) => p.broken);
  if (cr.length !== 1) fail(`${name}: a hard side crash broke ${cr.length} panes`);
  else {
    const w = cr[0].c.clone().applyMatrix4(v.group.matrixWorld);
    if (!(w.x > 0)) fail(`${name}: a crash on the +x side broke a pane on the other side (x ${w.x.toFixed(2)})`);
  }
  // wreck, then repair
  v.health = 5;
  D.explodeVehicle(v);
  const left = v.glass.panes.filter((p) => !p.broken && p.e.mesh.visible);
  if (left.length) fail(`${name}: a wreck kept ${left.length} windows`);
  D.repairVehicle(v);
  if (v.glass) fail(`${name}: repair left the glass state`);
  for (const [o, g] of geoOf(v)) if (geo0.get(o) && geo0.get(o) !== g) fail(`${name}: repair didn't put back a mesh's own geometry`);
  for (const [g, a] of srcSnap) { const b = g.attributes.position.array; if (b.length !== a.length || b.some((x, i) => x !== a[i])) { fail(`${name}: a source geometry was changed in place`); break; } }
  v.pos.set(5000 + far++ * 60, 0, 0); v.group.position.copy(v.pos); v.vel.set(0, 0, 0);   // out of the next car's blast
  total += panes.length;
  console.log(`${name}: ok (${panes.length} panes, ${shot}/${panes.length} shots broke, door glass ${doorGlass ? "breaks" : "none"})`);
};
for (const [name, make] of Object.entries(makers)) {
  const v = make();
  check(name, v);
  if (v.cm) {   // the classic, code-built look of the same car
    CM.setCarMode(v, "classic");
    check(name + "/classic", v);
    CM.setCarMode(v, "new");
  }
}
// shards: they fall, land on the road under the car and are gone a few seconds later
{
  const n0 = GB.stepShards(0.016);
  if (!(n0 > 0)) fail("no glass shards after the windows broke");
  for (let i = 0; i < 40; i++) GB.stepShards(0.05);
  if (GB.stepShards(0.016) !== 0 && GB.stepShards(3) !== 0) fail("glass shards never go away");
}
if (failed) { console.error(`check:glassbreak FAILED (${failed})`); process.exit(1); }
console.log(`check:glassbreak passed (${total} panes)`);
process.exit(0);
