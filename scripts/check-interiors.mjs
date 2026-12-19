// Interiors (headless, real game code): Ayan Autos, Race HQ and SYDNEY SWEENEY JEANS are fitted out by interiors.js.
//  1. every room is built, its geometry is sound, and it stays inside its mesh/triangle budget
//  2. every piece stays inside its room (nothing pokes through a wall, the roof or the floor)
//  3. the gameplay spaces stay clear: the drive-in path and the shop camera's orbit in Ayan Autos, the doorway,
//     the start pad and the parking spots in Race HQ, the doorway and the 360 preview around the changing spot
//     in SYDNEY SWEENEY JEANS. No furniture and no collider may stand in them.
//     The 3INCH PUNISHER gun shop (P7, gunshop.js): the doorway and the buying spot at the counter.
//  4. the rooms still work: stopping on the Ayan Autos ring opens the shop, the SYDNEY SWEENEY JEANS ring is reachable.
// Exit code 1 on any failure.   npm run check:interiors
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { NEWMAP } = await import("../src/game/map-mode.js");
const K = await import("../src/game/interior-kit.js");
const L = m["01"], G = m["17"], V = m["04"], P = m["05"], RC = m["26"];
let bad = 0;
const fail = (msg) => { bad++; if (bad < 40) console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

const SPECS = {
  ayan: { meshes: 30, tris: 30000 },
  race: { meshes: 30, tris: 40000 },
  blonde: { meshes: 32, tris: 40000 },
  guns: { meshes: 26, tris: 20000 },   // P7: 3INCH PUNISHER gun shop (gunshop.js)
  guns2: { meshes: 26, tris: 20000 },  // R17: the second 3INCH PUNISHER store (new map only, same build)
  casino: { meshes: 10, tris: 5000 },
  bank: { meshes: 20, tris: 12000 },   // stage 24.2: MERIDIAN TRUST (bank.js)
};
const rooms = Object.fromEntries(K.INTERIORS.map((r) => [r.name, r]));
for (const name of ["ayan", "race", "blonde", "guns", "bank", ...(NEWMAP ? ["casino"] : [])]) if (!rooms[name]) fail(`room ${name} was not built`);

/* ---- 1. geometry + budget ---- */
for (const r of K.INTERIORS) {
  const spec = SPECS[r.name];
  if (!spec) { fail(`unknown room ${r.name}`); continue; }
  let tris = 0;
  for (const mesh of r.meshes) {
    const g = mesh.geometry, n = g.attributes.position.count;
    if (n % 3) fail(`${r.name}/${mesh.material.name}: vertex count ${n} is not whole triangles`);
    for (const a of ["normal", "uv"]) if (!g.attributes[a] || g.attributes[a].count !== n) fail(`${r.name}/${mesh.material.name}: ${a} does not line up`);
    const A = g.attributes.position.array;
    for (let i = 0; i < A.length; i++) if (!Number.isFinite(A[i])) { fail(`${r.name}/${mesh.material.name}: position not a number`); break; }
    tris += n / 3;
  }
  if (r.meshes.length > spec.meshes) fail(`${r.name}: ${r.meshes.length} meshes (budget ${spec.meshes})`);
  if (tris > spec.tris) fail(`${r.name}: ${tris} triangles (budget ${spec.tris})`);
  ok(`${r.name}: ${r.meshes.length} meshes, ${tris} triangles, ${r.pieces.length} pieces`);
}

/* ---- 2. inside the room ---- */
for (const r of K.INTERIORS) {
  const b = r.bounds, e = 0.02;
  let out = 0;
  for (const p of r.pieces) {
    if (p.x0 < b.x0 - e || p.x1 > b.x1 + e || p.z0 < b.z0 - e || p.z1 > b.z1 + e || p.y0 < -e || p.y1 > b.H + e) {
      out++; if (out < 6) fail(`${r.name}: ${p.tag || p.mat} pokes out of the room (x ${p.x0.toFixed(2)}..${p.x1.toFixed(2)} y ${p.y0.toFixed(2)}..${p.y1.toFixed(2)} z ${p.z0.toFixed(2)}..${p.z1.toFixed(2)})`);
    }
  }
  if (!out) ok(`${r.name}: every piece inside the walls`);
}

/* ---- 3. clear zones ---- */
// zone kinds: rect {x0,x1,z0,z1,y} or disc {x,z,r,y}; a piece blocks if it overlaps the zone below height y
// (floors, ceilings and wall-mounted trim never reach into these zones by construction, so every piece counts)
const IGNORE = new Set(["floor", "ceiling", "ceiling-light", "clad"]);
const hitsRect = (a, z) => a.x1 > z.x0 && a.x0 < z.x1 && a.z1 > z.z0 && a.z0 < z.z1;
const hitsDisc = (a, z) => { const cx = Math.max(a.x0, Math.min(z.x, a.x1)), cz = Math.max(a.z0, Math.min(z.z, a.z1)); return Math.hypot(cx - z.x, cz - z.z) < z.r; };
const hits = (a, z) => (z.r ? hitsDisc(a, z) : hitsRect(a, z));
function clear(room, zones) {
  const r = rooms[room]; if (!r) return;
  for (const z of zones) {
    let n = 0;
    for (const p of r.pieces) {
      // doorways also count the wall cladding: a wall face drawn across an open doorway looks like a wall you walk through
      if ((IGNORE.has(p.tag) && !(z.door && p.tag === "clad")) || p.y0 > z.y || p.y1 < 0.07) continue;
      if (hits(p, z)) { n++; if (n < 4) fail(`${room}: ${p.tag || p.mat} stands in the ${z.name} (x ${p.x0.toFixed(2)}..${p.x1.toFixed(2)} z ${p.z0.toFixed(2)}..${p.z1.toFixed(2)})`); }
    }
    let c = 0;
    for (const col of L.colliders) {
      if (col.x0 < r.bounds.x0 - 1 || col.x1 > r.bounds.x1 + 1 || col.z0 < r.bounds.z0 - 1 || col.z1 > r.bounds.z1 + 1) continue;   // only this room's furniture
      if ((col.y0 || 0) > z.y) continue;   // a roof slab above the zone (y0 = its underside) leaves the zone clear, same rule as the pieces above
      if (hits(col, z)) { c++; if (c < 4) fail(`${room}: a collider blocks the ${z.name} (x ${col.x0.toFixed(2)}..${col.x1.toFixed(2)} z ${col.z0.toFixed(2)}..${col.z1.toFixed(2)})`); }
    }
    if (!n && !c) ok(`${room}: ${z.name} clear`);
  }
}
{
  const gx = G.GARAGE.x, gz = G.GARAGE.z;
  clear("ayan", [
    { name: "drive-in path", door: true, x0: gx, x1: -9, z0: gz - 3.6, z1: gz + 3.6, y: 2.6 },
    { name: "shop camera orbit", x: gx, z: gz, r: 8.0, y: 4.3 },
  ]);
}
if (rooms.race) {
  const { x0 } = RC.RHQ, R = RC.RACE;
  const spots = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((s) => ({ name: `parking spot ${s + 1}`, x0: x0 + 7 + 6.5 * (s % 3) - 2.8, x1: x0 + 7 + 6.5 * (s % 3) + 2.8, z0: -121 + (6 * Math.floor(s / 3)) % 18 - 1.6, z1: -121 + (6 * Math.floor(s / 3)) % 18 + 1.6, y: 2.2 }));
  // spots 4 and 5 share the pad (cars just come back onto it); the other seven must stay open floor
  const open = spots.filter((z) => Math.hypot((z.x0 + z.x1) / 2 - R.ring.x, (z.z0 + z.z1) / 2 - R.ring.z) > R.ringR + 1);
  clear("race", [
    { name: "doorway path", door: true, x0: x0, x1: R.ring.x, z0: R.ring.z - 4.4, z1: R.ring.z + 4.4, y: 4.8 },
    { name: "start pad", x: R.ring.x, z: R.ring.z, r: R.ringR + 1.2, y: 4.8 },
    ...open,
  ]);
}
if (rooms.blonde) {
  const S = G.STYLE;
  clear("blonde", [
    { name: "doorway path", door: true, x0: S.x - 2.0, x1: S.x + 2.0, z0: S.rz, z1: S.z1, y: 2.6 },
    { name: "360 preview orbit", x: S.x, z: S.rz, r: 4.3, y: 3.0 },
  ]);
}

if (rooms.guns) {
  const GS = (await import("../src/game/gunshop.js")).GUNSHOP;
  clear("guns", [
    { name: "doorway path", door: true, x0: GS.x - GS.door / 2 + 0.02, x1: GS.x + GS.door / 2 - 0.02, z0: GS.z0, z1: GS.rz, y: 2.6 },
    { name: "buying spot", x: GS.rx, z: GS.rz, r: 1.0, y: 2.6 },
  ]);
}

/* ---- 4. the rooms still work ---- */
{
  const car = V.car, ses = P.session;
  const was = { x: car.pos.x, z: car.pos.z, mode: ses.mode };
  ses.mode = "drive"; car.wreck = false;
  car.pos.set(G.GARAGE.x, 0, G.GARAGE.z); car.vel.set(0, 0, 0);
  G.garage.cd = 0; G.garage.inRing = false;
  G.updateGarage(0.016);
  if (ses.mode !== "garage") fail("stopping on the Ayan Autos ring no longer opens the shop"); else ok("Ayan Autos shop opens on the ring");
  G.closeGarage();
  car.pos.set(was.x, 0, was.z); ses.mode = was.mode;
  // the ring sits on open floor: no collider on it (the roof slab overhead, underside above 3 m, doesn't count)
  const ringCol = L.colliders.filter((c) => (c.y0 || 0) < 3 && hitsDisc(c, { x: G.GARAGE.x, z: G.GARAGE.z, r: 3.6 }));
  if (ringCol.length) fail("a collider sits on the Ayan Autos ring");
  const S = G.STYLE, sc = L.colliders.filter((c) => (c.y0 || 0) < 3 && hitsDisc(c, { x: S.x, z: S.rz, r: 1.8 }));
  if (sc.length) fail("a collider sits on the SYDNEY SWEENEY JEANS changing spot"); else ok("SYDNEY SWEENEY JEANS changing spot is open floor");
}

// the style studio's name: one shared definition (STYLE_NAME in 01-city-layout.js) used by the zone banner, GPS,
// map label, billboard, door sign, door arch and the customizer title; no copy of an older name left in the code
{
  const fs = await import("node:fs"), path = await import("node:path");
  const want = "SYDNEY SWEENEY JEANS";
  if (L.STYLE_NAME !== want) fail(`the studio's name is "${L.STYLE_NAME}", expected "${want}"`); else ok(`the studio is called ${want}`);
  if (L.ZONE_NAMES.style !== L.STYLE_NAME) fail("the zone banner doesn't use the studio's name");
  const GPS = await import("../src/game/gps.js");
  const gp = GPS.gpsPlaces().find((q) => q.id === "blonde");
  if (!gp || gp.name !== L.STYLE_NAME) fail("the GPS place list doesn't use the studio's name"); else ok("GPS and zone banner use it");
  const src = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../src");
  const users = ["game/17-garage-style.js", "game/32-maps.js", "game/city-kit.js", "game/interiors.js", "DriftDistrict.jsx"];
  for (const f of users) if (!fs.readFileSync(path.join(src, f), "utf8").includes("STYLE_NAME")) fail(`${f} no longer takes the studio's name from STYLE_NAME`);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const stale = walk(src).filter((f) => /\.(js|jsx)$/.test(f)).filter((f) => /["'`](FEEL BLONDE|SWEENEY JEANS|SWEENEY)["'`]/.test(fs.readFileSync(f, "utf8")));
  if (stale.length) fail("an old studio name is still written out in " + stale.map((f) => path.relative(src, f)).join(", ")); else ok("sign, arch, map, billboard and customizer all take the shared name");
}

console.log(bad ? `\n${bad} problem(s)` : "\nall interior checks passed");
process.exit(bad ? 1 : 0);
