// R12: the DEATHMATCH at CINDER YARD (mg-deathmatch.js, the arena dm-arena.js), headless, in the real game code:
//  1. hitboxes: every box of the arena has a mesh and a collider made from the same numbers (bounds equal to the mm),
//     the gate's too; nothing else solid is left inside the yard (the trees that stood there are gone);
//  2. bullets: a shot at the middle of every open face of every box stops on that face (rayHit, within 2 cm); a
//     shot just over a low wall, through a shed's doorway and its window goes through; a shot coming down onto a
//     top (a crate, a low wall, a roof) stops on the top; a shot from under the roof up stops on its underside;
//  3. walking: you can't walk through the perimeter, a 3 m wall, a crate, a shed wall or the shut gate; the gate (east
//     wall) is open with no match on (walk in from the start), and the start is open ground outside the yard with the
//     prompt (none inside); the spawns: the first two fighters at opposite ends, nobody in anybody's sight;
//  4. vaulting the yard's low walls (0.45, 0.6 and 1.0 m) at a run, on the classic body and the BASE body: the low
//     ones are a hop and the waist-high one a vault, a hand on the top, no part of the body in the wall, landing on
//     the far side still running; walking up to a 0.6 m wall still steps up onto it;
//  5. solo: 3 AI rivals, the gate shuts, everyone at their own spawn facing in with a rifle and a pistol; the AIs
//     fight each other too (an AI kill within a minute with you out of the way); dying is not WASTED: you're out
//     of the round, on the stand, weapons off, can't be hurt, and the match goes on; the round ends with one left,
//     the next one starts with everyone back at new spawns and full gear; pickups work; 5 rounds then results with
//     your wins and kills and the AIs' rows; the gate opens and everything is put back after;
//  6. online: as host with a friend (2 AIs, friendly fire on, a friend out of the round counts, a player kill
//     counts); as a member (my own spawn, the host's rivals drawn and shootable, wins from the host, out of the
//     round reported in my state, the next round respawns me, the end from the host).
// Exit code 1 on any failure.   npm run check:deathmatch
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const THREE = await import("three");
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const DMm = await import("../src/game/mg-deathmatch.js");
const AR = await import("../src/game/dm-arena.js");
const NP = await import("../src/game/mg-npc.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const PD = await import("../src/game/08-peds.js");
const LAY = await import("../src/game/01-city-layout.js");
const LL = await import("../src/game/14-law-loop.js");
const CL = await import("../src/game/climb.js");
const P = m["05"], LW = m["11"], CB = m["18"], S = m["35"], K = m["06"].keys;
const pl = P.player, PL = CB.pl;
const B2 = m["02"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
let gf = 0;
const ONLY = process.env.ONLY;   // run some parts: ONLY=vault or ONLY=decks,vault
const guard = (name, fn) => { if (ONLY && !ONLY.split(",").includes(name)) return; gf = fails; try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const card = () => (ui.actHudRef.current.style.display === "block" ? ui.actHudRef.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "");
let t = 0;
const tick = () => { t += 1 / 60; LW.law.stars = 0; S.step(1 / 60, t); };
const run = (sec, each) => { for (let i = 0; i < Math.round(sec * 60); i++) { tick(); if (each && each(i) === false) break; } };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const cur = () => A.actCur();
const D = () => cur().ctx.data;
const keysOff = () => { for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false; };
const putAt = (x, z, h = 0) => { keysOff(); A.dismountNow(x, z, h); run(0.1); };
const mgPeds = () => PD.peds.filter((p) => p.mg);
CB.set_camDist(3);
m["07"].traffic.length = 0;

run(1);
const DM = AR.DM, W = (x, z) => AR.toWorld(x, z);
const place = AP.place("deathmatch");
if (!place || !DMm.DEATHMATCH) { console.log("FAIL no deathmatch (place or activity)"); process.exit(1); }
const Ar = AR.arenaBuilt();
const G = Ar.y;

// ---------------------------------------------------------------- 1. hitboxes = meshes
guard("boxes", () => {
  let worst = 0, n = 0;
  const box3 = new THREE.Box3();
  const cmp = (mesh, col, b) => {
    mesh.updateWorldMatrix(true, false);
    box3.setFromObject(mesh);
    const want = [DM.cx + b.x0, DM.cx + b.x1, G + b.y0, G + b.h, DM.cz + b.z0, DM.cz + b.z1];
    const got = [box3.min.x, box3.max.x, box3.min.y, box3.max.y, box3.min.z, box3.max.z];
    const cg = [col.x0, col.x1, col.y0 || 0, col.h, col.z0, col.z1];
    for (let i = 0; i < 6; i++) worst = Math.max(worst, Math.abs(got[i] - want[i]), Math.abs(cg[i] - want[i]));
    n++;
  };
  AR.ARENA_BOXES.forEach((b, i) => cmp(Ar.meshes[i], Ar.cols[i], b));
  Ar.gateMesh.visible = true; cmp(Ar.gateMesh, Ar.gateCol, AR.GATE_BOX); Ar.gateMesh.visible = false;
  if (worst > 0.001) fail(`a mesh and its collider differ by ${(worst * 1000).toFixed(1)} mm`);
  for (const c of Ar.cols) if (c.off) fail("an arena collider is switched off");
  // nothing else solid inside the yard (or on the stand)
  const mine = new Set([...Ar.cols, Ar.gateCol]);
  const stray = LAY.nearColliders(DM.cx, DM.cz, DM.hx + 6).filter((c) => !mine.has(c) && c.x1 > DM.cx - DM.hx && c.x0 < DM.cx + DM.hx && c.z1 > DM.cz - DM.hz && c.z0 < DM.cz + DM.hz);
  if (stray.length) fail(`${stray.length} other colliders inside the yard: ${stray.slice(0, 3).map((c) => `${c.x0.toFixed(1)},${c.z0.toFixed(1)} h${c.h.toFixed(1)}`).join(" ")}`);
  // the trees that stood there aren't drawn
  const mat = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion();
  let trees = 0;
  for (let i = 0; i < LAY.nTree; i++) { LAY.trunkMesh.getMatrixAt(i, mat); mat.decompose(p, q, s); if (s.x > 0 && AR.inYard(p.x, p.z, -1)) trees++; }
  if (trees) fail(`${trees} trees still drawn inside the yard`);
  if (fails === gf) ok(`${n} boxes: mesh = collider to ${(worst * 1000).toFixed(2)} mm; nothing else solid in the yard; its trees gone`);
});

// ---------------------------------------------------------------- 1b. props: the hitbox follows the model
// every vertex of a prop's model inside its boxes, every face of a box touching the model (no air to stand on), the
// drawn model's bounds = its boxes' bounds, and no prop on a spawn, a pickup or another box
guard("props", () => {
  const box3 = new THREE.Box3();
  let worstOut = 0, worstFace = 0, worstB = 0, n = 0;
  if (Ar.props.length !== AR.PROP_PLACES.length || Ar.props.length < 6) fail(`${Ar.props.length} props drawn, ${AR.PROP_PLACES.length} placed`);
  AR.PROP_PLACES.forEach((P, k) => {
    const B = P.boxes.map((i) => AR.ARENA_BOXES[i]), p = P.pos, touch = B.map(() => [9, 9, 9, 9, 9, 9]);
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
      let out = 9;
      B.forEach((b, j) => {
        const o = Math.max(b.x0 - x, x - b.x1, b.z0 - z, z - b.z1, b.y0 - y, y - b.h, 0);
        out = Math.min(out, o);
        if (o < 1e-3) [b.x0 - x, x - b.x1, b.z0 - z, z - b.z1, b.y0 - y, y - b.h].forEach((d, f) => { touch[j][f] = Math.min(touch[j][f], Math.abs(d)); });
      });
      worstOut = Math.max(worstOut, out);
    }
    // (a box's bottom at the body's top is a seam inside the model, not a face you can reach)
    touch.forEach((t, j) => t.forEach((d, f) => { if (!(f === 4 && j > 0)) worstFace = Math.max(worstFace, d); }));
    const m = Ar.props[k]; m.updateWorldMatrix(true, false); box3.setFromObject(m);
    const u = { x0: Math.min(...B.map((b) => b.x0)), x1: Math.max(...B.map((b) => b.x1)), z0: Math.min(...B.map((b) => b.z0)), z1: Math.max(...B.map((b) => b.z1)), h: Math.max(...B.map((b) => b.h)) };
    const want = [DM.cx + u.x0, DM.cx + u.x1, G, G + u.h, DM.cz + u.z0, DM.cz + u.z1], got = [box3.min.x, box3.max.x, box3.min.y, box3.max.y, box3.min.z, box3.max.z];
    for (let i = 0; i < 6; i++) worstB = Math.max(worstB, Math.abs(got[i] - want[i]));
    if (!m.visible || B.some((b, j) => Ar.meshes[P.boxes[j]].visible)) fail(`${P.key}: the model should be drawn and its boxes hidden`);
    const near = (x, z, r) => x > u.x0 - r && x < u.x1 + r && z > u.z0 - r && z < u.z1 + r;
    for (const [sx, sz] of AR.SPAWNS) if (near(sx, sz, 1.5)) fail(`${P.key} at ${P.x},${P.z} is on a spawn`);
    for (const q of AR.PICKUPS) if (near(q.x, q.z, 1)) fail(`${P.key} at ${P.x},${P.z} is on a pickup`);
    AR.ARENA_BOXES.forEach((b, i) => { if (!P.boxes.includes(i) && b.x0 < u.x1 + 0.3 && b.x1 > u.x0 - 0.3 && b.z0 < u.z1 + 0.3 && b.z1 > u.z0 - 0.3) fail(`${P.key} at ${P.x},${P.z} is up against box ${i} (${b.kind})`); });
    n += B.length;
  });
  if (worstOut > 0.001) fail(`a prop's model sticks ${(worstOut * 1000).toFixed(1)} mm out of its hitbox`);
  if (worstFace > 0.001) fail(`a prop's hitbox face is ${(worstFace * 1000).toFixed(1)} mm off the model (air you could stand on)`);
  if (worstB > 0.001) fail(`a drawn prop and its hitboxes differ by ${(worstB * 1000).toFixed(1)} mm`);
  if (fails === gf) ok(`${AR.PROP_PLACES.length} CC0 props (wrecks, generators, barrels) on ${n} hitboxes: every vertex inside, every face on the model, drawn = hitbox to ${(worstB * 1000).toFixed(2)} mm; none on a spawn, pickup or other cover`);
});

// ---------------------------------------------------------------- 2. bullets
const ray = (ox, oy, oz, tx, ty, tz) => {
  const o = new THREE.Vector3(ox, oy, oz), d = new THREE.Vector3(tx - ox, ty - oy, tz - oz);
  const L = d.length(); d.normalize();
  const h = CB.rayHit(o, d, L + 3, null, true);
  return { t: h.t, kind: h.kind, obj: h.obj, L };
};
// where a ray from o toward p first enters collider c (and whether through its top)
function slab(o, p, c) {
  const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], L = Math.hypot(...d);
  const lo = [c.x0, c.y0 || 0, c.z0], hi = [c.x1, c.h, c.z1];
  let t0 = 0, t1 = 1e9, ax = -1;
  for (let i = 0; i < 3; i++) {
    const n = d[i] / L;
    if (Math.abs(n) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return { t: 1e9, top: false }; continue; }
    let a = (lo[i] - o[i]) / n, b = (hi[i] - o[i]) / n;
    if (a > b) [a, b] = [b, a];
    if (a > t0) { t0 = a; ax = i; }
    t1 = Math.min(t1, b);
  }
  return { t: t0 <= t1 ? t0 : 1e9, top: ax === 1 };
}
guard("bullets", () => {
  putAt(DM.cx + 200, DM.cz + 200); for (const p of PD.peds) if (Math.abs(p.pos.x - DM.cx) < 40 && Math.abs(p.pos.z - DM.cz) < 40) p.pos.x += 300;
  let faces = 0, hit = 0, other = 0;
  const bad = [];
  AR.ARENA_BOXES.forEach((b, i) => {
    const c = Ar.cols[i];
    const y = G + Math.min(Math.max((b.y0 + b.h) / 2, b.y0 + 0.05), b.h - 0.05);
    const mx = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2;
    for (const [nx, nz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const fx = nx ? (nx < 0 ? c.x0 : c.x1) : mx, fz = nz ? (nz < 0 ? c.z0 : c.z1) : mz;
      const o = [fx + nx * 1.5, y, fz + nz * 1.5];
      // a face against something else (an inner face, a wall corner) can't be shot: skip it
      const inside = Ar.cols.some((q, j) => j !== i && o[0] > q.x0 - 0.05 && o[0] < q.x1 + 0.05 && o[2] > q.z0 - 0.05 && o[2] < q.z1 + 0.05 && y > (q.y0 || 0) && y < q.h);
      if (inside) continue;
      faces++;
      const r = ray(o[0], o[1], o[2], fx, y, fz);
      if (r.obj === c && Math.abs(r.t - 1.5) < 0.02) hit++;
      else if (r.kind === "wall" && r.obj !== c && r.t < 1.5) other++;   // something of the arena in front of it
      else bad.push(`${b.kind} ${i} face ${nx},${nz}: ${r.kind} at ${r.t.toFixed(2)}`);
    }
  });
  if (bad.length) fail(`${bad.length} faces a shot went through: ${bad.slice(0, 4).join("; ")}`);
  // over a low wall, through a doorway and a window: through
  const low = AR.ARENA_BOXES.findIndex((b) => b.kind === "low" && b.h === 1.0), lc = Ar.cols[low];
  const lz = (lc.z0 + lc.z1) / 2, lx = (lc.x0 + lc.x1) / 2, longX = lc.x1 - lc.x0 > lc.z1 - lc.z0;
  const over = longX ? ray(lx, G + 1.1, lc.z0 - 2, lx, G + 1.1, lc.z1 + 2) : ray(lc.x0 - 2, G + 1.1, lz, lc.x1 + 2, G + 1.1, lz);
  if (over.obj === lc) fail("a shot 10 cm over a 1 m wall hit it");
  const sill = AR.ARENA_BOXES.findIndex((b) => b.kind === "sill"), sc = Ar.cols[sill], sz = (sc.z0 + sc.z1) / 2;
  const win = ray(sc.x0 - 2, G + 1.6, sz, sc.x1 + 2, G + 1.6, sz);
  if (win.kind === "wall" && win.t < 4) fail(`a shot through the window hit ${win.obj && Ar.cols.indexOf(win.obj)}`);
  const [dx, dz] = W(AR.SHEDS[0][0] + 1.4, AR.SHEDS[0][1] - 2.5);   // shed A's doorway (from the yard side)
  const door = ray(dx, G + 1.4, dz - 2, dx, G + 1.4, dz + 2);
  if (door.kind === "wall" && door.t < 4) fail("a shot through the doorway hit something");
  // down onto tops: a crate, a low wall, the roof; up into the roof's underside
  const tops = [["crate", 1.2], ["low", 1.0], ["roof", 3.25]];
  for (const [k, h] of tops) {
    const open = (c) => !Ar.cols.some((q) => q !== c && q.x1 > c.x0 && q.x0 < c.x1 && q.z1 > c.z0 && q.z0 < c.z1 && (q.y0 || 0) >= c.h - 0.01);   // nothing stacked on it
    const i = AR.ARENA_BOXES.findIndex((b, j) => b.kind === k && b.h === h && open(Ar.cols[j])), c = Ar.cols[i];
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, wide = c.x1 - c.x0 > c.z1 - c.z0;
    const o = wide ? [cx, G + h + 1.5, c.z0 - 1] : [c.x0 - 1, G + h + 1.5, cz];
    const r = ray(o[0], o[1], o[2], cx, G + h - 0.05, cz);   // aimed down at the middle of the top
    const want = slab(o, [cx, G + h - 0.05, cz], c);   // where it enters the box (on the top, or the face if it gets there first)
    if (r.obj !== c || Math.abs(r.t - want.t) > 0.02 || want.top !== true) fail(`a shot down onto the ${k}'s top: ${r.kind} at ${r.t.toFixed(2)}, the box at ${want.t.toFixed(2)} (${want.top ? "top" : "side"})`);
  }
  const ri = AR.ARENA_BOXES.findIndex((b) => b.kind === "roof"), rc = Ar.cols[ri];
  const [ix, iz] = [(rc.x0 + rc.x1) / 2, (rc.z0 + rc.z1) / 2];
  const up = ray(ix, G + 1.5, iz, ix + 2, G + 6, iz);
  if (up.obj !== rc) fail(`a shot up inside the shed went through the roof (${up.kind})`);
  if (fails === gf) ok(`bullets: ${hit} faces hit on the face, ${other} covered by another box, 0 through; over a wall, through the doorway and the window it passes; down onto tops and up into the roof it stops`);
});

// ---------------------------------------------------------------- 3. walking into things; the start; the gate
function walkInto(lx, lz, heading, secs = 2) {
  const [x, z] = W(lx, lz);
  keysOff(); A.dismountNow(x, z, heading); run(0.5);
  K.f = true; run(secs); K.f = false; run(0.2);
  return [pl.pos.x - DM.cx, pl.pos.z - DM.cz];
}
guard("walk", () => {
  // into the south wall from inside (z -21 heading -z), the east wall, a 3 m wall, a crate, a shed wall
  const tests = [
    ["south wall", -5, -DM.hz + 2, Math.PI, (x, z) => z > -DM.hz - 0.05],
    ["east wall", DM.hx - 3, -8, Math.PI / 2, (x, z) => x < DM.hx + 0.05],
    ["3 m wall", -19, 1, Math.PI / 2, (x, z) => x < -16.3 + 0.05],
    ["crate", 22, -3, Math.PI, (x, z) => z > -5.4 - 0.05],
    ["shed wall", -30, 7.5, Math.PI, (x, z) => z > 5.5 - 0.05 || Math.abs(x + 32) > 3.5],
    ["divider block", -5, 15, Math.PI, (x, z) => z > 13 - 0.05],
  ];
  for (const [name, x, z, h, okFn] of tests) {
    const [ex, ez] = walkInto(x, z, h);
    if (!okFn(ex, ez)) fail(`walked through the ${name}: ended at ${ex.toFixed(2)}, ${ez.toFixed(2)}`);
  }
  // the start: open ground with a prompt; the gate open with nothing running: walk in from the start
  putAt(place.x, place.z, Math.PI); run(0.4);
  if (Math.hypot(pl.pos.x - place.x, pl.pos.z - place.z) > 0.6) fail("the start isn't open ground");
  if (!/START DEATHMATCH|START CINDER YARD/.test(A.actHint())) fail(`no prompt at the start: "${A.actHint()}"`);
  // the start's ring is all outside the wall (you start from outside the yard), and you can't start from inside
  const [slx, slz] = [place.x - DM.cx, place.z - DM.cz];
  if (slx - place.r < DM.hx + DM.thick + 0.3) fail(`the start's ring reaches into the yard (x ${(slx - place.r).toFixed(1)})`);
  putAt(...W(DM.hx - 1.5, (DM.gate[0] + DM.gate[1]) / 2), Math.PI / 2); run(0.3);
  if (/START DEATHMATCH|START CINDER YARD/.test(A.actHint())) fail("you can start the deathmatch from inside the yard");
  const [gx, gz] = walkInto(DM.hx + 3, (DM.gate[0] + DM.gate[1]) / 2, -Math.PI / 2, 2.5);
  if (!(gx < DM.hx - 2)) fail(`couldn't walk in through the open gate (x ${gx.toFixed(1)})`);
  void gz;
  if (fails === gf) ok("walking: stopped by the perimeter, a 3 m wall, a crate and a shed wall; the start is open ground outside the east gate with the prompt (none inside); the gate is open with no match on");
});

// ---------------------------------------------------------------- 3b. the upper walkway: stairs up, along the row, onto the tower
// walk until stop(x, z) says so (or secs run out); the lowest and the last height above the yard's floor
function walkTill(lx, lz, heading, secs, stop, y) {
  const [x, z] = W(lx, lz), cy0 = CB.camYaw;
  keysOff(); A.dismountNow(x, z, heading);
  if (y !== undefined) { pl.pos.y = G + y; pl.rig.g.position.copy(pl.pos); }
  run(0.3);
  let lo = 99;
  K.f = true;
  run(secs, () => { CB.set_camYaw(heading); const lx2 = pl.pos.x - DM.cx, lz2 = pl.pos.z - DM.cz; lo = Math.min(lo, pl.pos.y - G); if (stop(lx2, lz2)) return false; });
  K.f = false; run(0.3);
  CB.set_camYaw(cy0);   // (the camera back where it was: later parts walk by the camera too)
  return { x: pl.pos.x - DM.cx, z: pl.pos.z - DM.cz, y: pl.pos.y - G, lo };
}
guard("decks", () => {
  const U = DM.deck;
  const up1 = walkTill(-27, 13.8, Math.PI / 2, 5, (x) => x > -20.4);
  if (!(Math.abs(up1.y - U) < 0.4)) fail(`the side-lane stair: walked up to ${up1.y.toFixed(2)} m (x ${up1.x.toFixed(1)}), want about ${U}`);
  const up2 = walkTill(21.5, 8.2, -Math.PI / 2, 5, (x) => x < 15.4);
  if (!(Math.abs(up2.y - U) < 0.4)) fail(`the middle-lane stair: walked up to ${up2.y.toFixed(2)} m (x ${up2.x.toFixed(1)}), want about ${U}`);
  const row = walkTill(-28, 11.5, Math.PI / 2, 6, (x) => x > -6, U);
  if (!(row.x > -8 && row.lo > U - 0.05)) fail(`along the north row over the bridge: reached x ${row.x.toFixed(1)}, lowest ${row.lo.toFixed(2)} m`);
  const tw = walkTill(0, 8, Math.PI, 4, (x, z) => z < 0, U);
  if (!(tw.z < 1 && tw.lo > U - 0.05)) fail(`over the bridge onto the tower: reached z ${tw.z.toFixed(1)}, lowest ${tw.lo.toFixed(2)} m`);
  // spawns: open ground, a metre clear of everything; ground pickups clear, raised ones on a top at their height
  const near = (x, z, r) => AR.ARENA_BOXES.filter((b) => b.y0 < 2 && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r);
  for (const [x, z] of AR.SPAWNS) {
    if (near(x, z, 1).length) fail(`spawn ${x},${z} is within a metre of ${near(x, z, 1)[0].kind}`);
    const t = B2.groundHeightAt(DM.cx + x, DM.cz + z) - G;
    if (t > 0.3) fail(`spawn ${x},${z} is on a ${t.toFixed(2)} m rise`);
  }
  // every round: the first two fighters at opposite ends; nobody can see anybody else from their spawn (a shot at head,
  // chest and waist height from each spawn to each other one hits something on the way)
  for (let r = 1; r <= DMm.DMC.rounds; r++) {
    const sp = [0, 1, 2, 3].map((k) => DMm.spawnFor(k, r));
    if (!(sp[0][0] * sp[1][0] < 0 && Math.abs(sp[0][0] - sp[1][0]) > DM.hx)) fail(`round ${r}: the first two spawns aren't at opposite ends (${sp[0]} / ${sp[1]})`);
    if (new Set(sp.map(String)).size < 4) fail(`round ${r}: two fighters share a spawn`);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) for (const y of [0.9, 1.3, 1.7]) {
      const [a, b] = [W(...sp[i]), W(...sp[j])], h = ray(a[0], G + y, a[1], b[0], G + y, b[1]);
      if (!(h.t < h.L - 0.5)) fail(`round ${r}: spawn ${sp[i]} can see ${sp[j]} at ${y} m`);
    }
  }
  for (const q of AR.PICKUPS) {
    const under = AR.ARENA_BOXES.filter((b) => q.x > b.x0 && q.x < b.x1 && q.z > b.z0 && q.z < b.z1);
    const top = Math.max(0, ...under.filter((b) => b.y0 <= (q.y || 0) + 0.01).map((b) => b.h));
    if (Math.abs(top - (q.y || 0)) > 0.01 || under.some((b) => b.y0 > (q.y || 0) && b.y0 < (q.y || 0) + 2)) fail(`the ${q.k} at ${q.x},${q.z} sits at ${q.y || 0} m but the top under it is ${top} m`);
  }
  if (fails === gf) ok(`walkway: up both stairs to ${U} m, along the north row and over its bridge, over the bridge onto the centre tower without dropping; spawns open and level, opposite ends, out of each other's sight; pickups on their tops`);
});

// ---------------------------------------------------------------- 4. vaulting the low walls
const BB = await import("../src/game/base-body.js").catch(() => null);
function vaultRun(bi, label) {
  const b = AR.ARENA_BOXES[bi], c = Ar.cols[bi];
  const longX = b.x1 - b.x0 > b.z1 - b.z0;   // run across its thin side
  const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2;
  const [sx, sz, h] = longX ? [mx, b.z0 - 5, 0] : [b.x0 - 5, mz, Math.PI / 2];
  const [x, z] = W(sx, sz);
  keysOff(); A.dismountNow(x, z, h); CB.set_camYaw(h); run(0.6);   // (you run where the camera faces: behind you)
  K.f = true;
  let kind = null, clip = 0, clipWhat = "", handOn = 9, planted = 0, v0 = 0;
  const top = c.h, depthAxis = longX ? "z" : "x", far = longX ? c.z1 : c.x1;
  run(3, () => {
    CB.set_camYaw(h);
    const d = longX ? c.z0 - pl.pos.z : c.x0 - pl.pos.x;
    if (!pl.climb && !kind && d < 0.95 && d > 0.3) { v0 = Math.hypot(pl.vel.x, pl.vel.z); K.hb = true; }
    else K.hb = false;
    if (pl.climb) {
      kind = kind || pl.climb.L.kind;
      const r = pl.rig; r.g.updateWorldMatrix(true, true);
      const at = (o, ly = 0) => o.localToWorld(new THREE.Vector3(0, ly, 0));
      const pts = { kneeL: at(r.shinL), kneeR: at(r.shinR), soleL: at(r.shinL, -0.456), soleR: at(r.shinR, -0.456), hips: at(r.hips), handL: at(r.foreL, -0.25) };
      for (const [k, p] of Object.entries(pts)) if (p.x > c.x0 + 0.04 && p.x < c.x1 - 0.04 && p.z > c.z0 + 0.04 && p.z < c.z1 - 0.04 && p.y < top - 0.06) { const dd = top - p.y; if (dd > clip) { clip = dd; clipWhat = k; } }
      const near = longX ? c.z0 : c.x0, farF = longX ? c.z1 : c.x1, ax = (p) => (longX ? p.z : p.x);
      const hd = Math.hypot(pts.handL.y - (top + 0.03), Math.max(0, near - 0.08 - ax(pts.handL), ax(pts.handL) - farF));   // the planting hand to the top
      handOn = Math.min(handOn, hd); if (hd < 0.06) planted++;
    }
    if (kind && !pl.climb && (longX ? pl.pos.z : pl.pos.x) > far + 1.2) return false;
  });
  run(0.15);
  K.f = false; K.hb = false;
  const past = (depthAxis === "z" ? pl.pos.z : pl.pos.x) - far, spd = Math.hypot(pl.vel.x, pl.vel.z);
  const want = b.h < CL.CLIMB.STRIDE_MAX ? "stride" : b.h < CL.CLIMB.HOP_MAX ? "hop" : "vault";
  console.log(`  ${label} ${b.h} m ${b.kind}: ${kind || "no climb"} from ${v0.toFixed(1)} m/s, landed ${past.toFixed(2)} m past, running ${spd.toFixed(1)} m/s, clipping ${(clip * 100).toFixed(1)} cm ${clip ? clipWhat : ""}${want === "stride" ? "" : `, hand on the top for ${planted} frames (closest ${(handOn * 100).toFixed(0)} cm)`}`);
  if (kind !== want) return fail(`${label} ${b.h} m: expected ${want}, got ${kind}`);
  if (clip > 0.04) fail(`${label} ${b.h} m: ${clipWhat} ${(clip * 100).toFixed(0)} cm into the wall`);
  if (want !== "stride" && planted < 3) fail(`${label} ${b.h} m: the hand isn't planted on the top (${planted} frames, closest ${(handOn * 100).toFixed(0)} cm)`);
  if (past < 0.5) fail(`${label} ${b.h} m: didn't land beyond`);
  if (Math.abs(pl.pos.y - G) > 0.05) fail(`${label} ${b.h} m: not on the ground after (${(pl.pos.y - G).toFixed(2)})`);
  if (spd < 3) fail(`${label} ${b.h} m: stopped dead after (${spd.toFixed(1)} m/s)`);
}
guard("vault", () => {
  const lows = [0.45, 0.6, 1.0].map((h) => AR.ARENA_BOXES.findIndex((b) => b.kind === "low" && b.h === h));
  for (const i of lows) vaultRun(i, "classic");
  let based = false;
  if (BB && BB.setBaseBodies) {
    try { BB.setBaseBodies(true); based = true; } catch (e) { console.log("  (BASE bodies not available headless: " + e.message + ")"); }
    if (based) { for (const i of lows) vaultRun(i, "BASE"); BB.setBaseBodies(false); }
  }
  // standing at a thin 0.6 m wall: SPACE still gets you over it (a slower hop), not a jump into it
  const b = AR.ARENA_BOXES[lows[1]], c = Ar.cols[lows[1]], longX = b.x1 - b.x0 > b.z1 - b.z0;
  const [x, z] = W(longX ? (b.x0 + b.x1) / 2 : b.x0 - 0.6, longX ? b.z0 - 0.6 : (b.z0 + b.z1) / 2);
  keysOff(); A.dismountNow(x, z, longX ? 0 : Math.PI / 2); run(0.4);
  K.hb = true; run(1 / 60); K.hb = false;
  const k = pl.climb && pl.climb.L.kind; run(1.2);
  const pastW = (longX ? pl.pos.z - c.z1 : pl.pos.x - c.x1);
  if (k !== "hop" || pastW < 0.3 || Math.hypot(pl.vel.x, pl.vel.z) > 2) fail(`standing at a 0.6 m wall, SPACE: ${k}, ${pastW.toFixed(2)} m past it, moving ${Math.hypot(pl.vel.x, pl.vel.z).toFixed(1)} m/s`);
  void c;
  if (fails === gf) ok(`vaulting: 0.45 m a stride, 0.6 m a one-hand hop, 1.0 m a two-hand vault at a run${based ? ", classic and BASE bodies" : ""}: hands planted on the top, nothing in the wall, still running after; from standing, a slower hop`);
});

// ---------------------------------------------------------------- 5. solo
const startSolo = () => { putAt(place.x, place.z, Math.PI); A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const leaveAll = () => { for (let i = 0; i < 3 && cur(); i++) { A.actKey("quit"); run(0.4); } };
const rivalsAlive = () => D().rivals.filter((r) => r.alive && r.p && !r.p.mgDead);
const killRivals = () => { for (const r of D().rivals) if (r.alive && r.p && !r.p.mgDead) CB.hitPed(r.p, 9999, 0, 1, true); };
const spawnDist = (k, r) => { const [lx, lz] = DMm.spawnFor(k, r), [x, z] = W(lx, lz); return Math.hypot(pl.pos.x - x, pl.pos.z - z); };
guard("solo", () => {
  startSolo();
  if (phase() !== "run") { fail(`not running (${phase()})`); return; }
  const Dd = D();
  if (Dd.rivals.length !== 3 || rivalsAlive().length !== 3) fail(`${Dd.rivals.length} rivals (${rivalsAlive().length} alive), want 3`);
  if (Ar.gateCol.off || !Ar.gateMesh.visible) fail("the gate isn't shut during the match");
  if (spawnDist(0, 1) > 0.6) fail(`not at my spawn (${spawnDist(0, 1).toFixed(1)} m off)`);
  const own = (id) => PL.inv[id] && PL.inv[id].owned;
  if (!own("rifle") || !own("pistol") || own("smg") || PL.hp !== 100) fail(`gear: rifle ${own("rifle")} pistol ${own("pistol")} smg ${own("smg")} hp ${PL.hp}`);
  for (const r of Dd.rivals) { const [lx, lz] = DMm.spawnFor(r.slot, 1), [x, z] = W(lx, lz); if (Math.hypot(r.p.pos.x - x, r.p.pos.z - z) > 1) fail(`${r.name} not at its spawn`); }
  // a pickup: the health at the west side
  PL.hp = 40;
  const hp = AR.PICKUPS.find((p) => p.k === "health"), [hx, hz] = W(hp.x, hp.z);
  A.dismountNow(hx, hz, 0); run(0.3);
  if (PL.hp < 85) fail(`the health pickup didn't heal (${PL.hp})`);
  const snp = AR.PICKUPS.find((p) => p.k === "sniper"), [nx, nz] = W(snp.x, snp.z);
  A.dismountNow(nx, nz, 0); pl.pos.y = G + snp.y; run(0.3);
  if (!own("sniper")) fail("the sniper on the tower didn't give a sniper");
  // dying: out of the round, not out of the match
  A.dismountNow(...W(0, -20.5), 0); run(0.2);
  CB.playerHurt(900, pl.pos.x + 1, pl.pos.z); run(0.3);
  if (cur().done) fail(`dying ended my match (done ${cur().done} ${cur().msg})`);
  if (LL.overlayT > 0) fail("WASTED still showing after dying in the round");
  if (!Dd.dead) fail("not marked out of the round");
  const [s0x, s0z] = W(DM.stand.x0, DM.stand.z0), [s1x, s1z] = W(DM.stand.x1, DM.stand.z1);
  if (!(pl.pos.x > s0x && pl.pos.x < s1x && pl.pos.z > s0z && pl.pos.z < s1z && Math.abs(pl.pos.y - (G + DM.stand.top)) < 0.1)) fail(`not on the stand: ${(pl.pos.x - DM.cx).toFixed(1)}, ${(pl.pos.y - G).toFixed(1)}, ${(pl.pos.z - DM.cz).toFixed(1)}`);
  if (!A.actBlocks("Weapons")) fail("weapons still on while out of the round");
  CB.playerHurt(50, pl.pos.x + 1, pl.pos.z); run(0.2);
  if (PL.hp < 100 || LL.overlayT > 0) fail("hurt on the stand");
  if (!/OUT/.test(card())) fail(`hud: ${card()}`);
  // the AIs fight it out (each other): a kill between them in a minute, the round ends with one left
  let aiKill = 0;
  run(75, () => { aiKill = Dd.rivals.reduce((a, r) => a + r.kills, 0); if (Dd.ph !== "fight") return false; });
  if (!aiKill) fail(`no AI killed another in 75 s (alive ${rivalsAlive().length}, round phase ${Dd.ph})`);
  if (Dd.ph !== "break" && Dd.r === 1) fail(`round 1 still going after 75 s (alive ${rivalsAlive().length})`);
  const w1 = Object.entries(Dd.wins);
  console.log(`  round 1: AI kills ${aiKill}, winner ${Dd.win || "none (draw)"}, wins ${JSON.stringify(w1)}`);
  run(DMm.DMC.breakT + 0.5);
  if (Dd.r !== 2 || Dd.ph !== "fight") fail(`no round 2 (r ${Dd.r} ${Dd.ph})`);
  if (Dd.dead || spawnDist(0, 2) > 0.6 || PL.hp !== 100 || !own("rifle") || own("sniper")) fail(`round 2: dead ${Dd.dead}, ${spawnDist(0, 2).toFixed(1)} m from my spawn, hp ${PL.hp}, sniper kept ${own("sniper")}`);
  if (rivalsAlive().length !== 3) fail(`round 2: ${rivalsAlive().length} rivals`);
  if (A.actBlocks("Weapons")) fail("weapons off in round 2");
  // rounds 2-5: I take them out
  let rounds = 0;
  for (let i = 0; i < 40 && phase() === "run" && !cur().done; i++) {
    if (Dd.ph === "fight" && Dd.myR === Dd.r) { killRivals(); PL.hp = 100; }
    run(1);
    if (Dd.ph === "break" && Dd.win === cur().ctx.me) rounds = Math.max(rounds, Dd.r - 1);
  }
  const myWins = Dd.wins[cur().ctx.me] || 0;
  if (myWins !== 4) fail(`my wins ${myWins}, want 4 (rounds 2-5)`);
  for (let i = 0; i < 60 * 20 && phase() === "run"; i++) tick();
  if (phase() !== "results") fail(`after 5 rounds: ${phase()}`);
  const rows = cur().rows || [];
  if (!cur().res || !cur().res.won) fail(`not the winner with 4 wins: ${JSON.stringify(rows.map((r) => [r.name, r.score, r.msg]))}`);
  if (rows.filter((r) => /\(AI\)/.test(r.name)).length !== 3) fail("results don't list the 3 AIs");
  const me = rows.find((r) => r.me);
  if (!me || Math.floor(me.score) !== 4 || Math.round((me.score % 1) * 100) < 12) fail(`my score ${me && me.score} (want 4 wins + 12 kills)`);
  console.log(`  results: ${rows.map((r) => `${r.name} ${r.score}${r.msg ? " " + r.msg : ""}`).join(" | ")}`);
  leaveAll(); run(12);
  if (cur()) leaveAll();
  if (!Ar.gateCol.off || Ar.gateMesh.visible) fail("the gate still shut after");
  if (mgPeds().length || NP.activeSquads()) fail("rivals left after");
  if (fails === gf) ok("solo: 3 rivals at their spawns, gate shut, same gear; pickups work; dying puts you on the stand (no WASTED, weapons off, can't be hurt); the AIs fight each other; 5 rounds, respawn each round, 4 wins and results; all cleared after");
});

// ---------------------------------------------------------------- 6. online
const net = SC.net, sent = [];
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send(s) { try { sent.push(JSON.parse(s)); } catch { sent.push(s); } } };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
const frAt = (x, z) => { fr.st = { ...(fr.st || {}), m: "f", p: [x, 0, z], h: 0, sp: 0 }; fr.x = x; fr.z = z; fr.y = 0; };
guard("host", () => {
  putAt(place.x, place.z, Math.PI); frAt(place.x + 1.5, place.z);
  A.actKey("race"); run(0.3);
  fr.st.ac = [cur().sid, 0, 0, 0, -1]; run(0.2);
  A.actKey("race"); run(.1);
  if (phase() !== "lobby") fail("started with an unready guest");
  fr.st.ac[4] = 1;
  A.actKey("race"); run(0.2);
  fr.st.ac = [cur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  fr.st.ac = [cur().sid, 2, 0, 0, "0W 0K"];
  if (phase() !== "run") { fail(`not running (${phase()})`); return; }
  if (D().rivals.length !== 2) fail(`${D().rivals.length} rivals with 2 players`);
  if (A.actFriendly("p2")) fail("friendly fire is off");
  ON.directMsg({ k: "kill", f: "p2" }); run(0.1);
  if (Math.round((cur().score % 1) * 100) !== 1) fail(`a player kill didn't count (${cur().score})`);
  killRivals(); run(1);
  if (D().ph !== "fight") fail("the round ended with the friend still in");
  fr.st.ac = [cur().sid, 2, 0, 0, "0W 0K OUT R1"]; run(0.5);
  if (D().ph !== "break" || D().win !== "me1") fail(`friend out: round ${D().ph}, winner ${D().win}`);
  const hn = A.actNet().ao[7];
  if (!hn || hn.r !== 1 || hn.ph !== "break" || !(hn.w || []).some(([id, n]) => id === "me1" && n === 1)) fail(`host state: ${JSON.stringify(hn)}`);
  if (fails === gf) ok(`host with a friend: 2 rivals, friendly fire on, a player kill counts, the friend out of the round counts, I win it; host state ${JSON.stringify(A.actNet().ao).length} bytes`);
  leaveAll(); run(1);
});
guard("member", () => {
  net.peers.delete("p2"); ON.addPeer("h1", "Kai");
  const h = net.peers.get("h1");
  putAt(place.x, place.z, Math.PI); run(0.2);
  const sid = "h1-dm";
  h.st = { m: "f", p: [place.x + 1.5, 0, place.z], h: 0, sp: 0, ao: [sid, "deathmatch", A.PH.lobby, 10, ["h1"], 77, {}] }; h.x = place.x + 1.5; h.z = place.z; h.y = 0;
  run(0.5);
  if (cur()) fail("auto-joined without consent");
  A.actKey("race"); run(.1); A.actKey("race"); run(.1);
  if (!cur() || cur().def.id !== "deathmatch") { fail("didn't join"); return; }
  h.st.ao = [sid, "deathmatch", A.PH.count, 1, ["h1", "me1"], 77, {}]; run(0.4);
  if (spawnDist(1, 1) > 0.6) fail(`the member isn't at their own spawn (${spawnDist(1, 1).toFixed(1)} m)`);
  run(1);
  const [ax, az] = W(5, 0), [bx, bz] = W(-5, 0);
  const e = [[3, ax, az, 0, 3, 6, 8], [4, bx, bz, 0, 3, 6, 0]];
  const hs = (r, ph, extra = {}) => ({ r, ph, pt: 1, wn: 0, w: [["h1", r - 1]], k: [["me1", 1]], ai: [["VIPER", 1, 0, 0], ["GHOST", 1, 0, 0]], e, ...extra });
  h.st.ao = [sid, "deathmatch", A.PH.run, 300, ["h1", "me1"], 77, {}, hs(1, "fight")];
  h.st.ac = [sid, 2, 0, 0, "0W 0K"];
  run(0.5);
  if (phase() !== "run") { fail(`member not running (${phase()})`); return; }
  if (NP.hostRigCount() !== 2 || SC.remoteTargets.filter((p) => p.state === "mg" && p.remote).length !== 2) fail("the host's rivals aren't drawn and shootable");
  if (mgPeds().length) fail("a member borrowed peds");
  if (Math.round((cur().score % 1) * 100) !== 1) fail(`member kills from the host: ${cur().score}`);
  if (!/4 LEFT/.test(card())) fail(`alive count: ${card()}`);
  ON.directMsg({ k: "mg", f: "h1", a: 2, d: 900, x: pl.pos.x + 2, z: pl.pos.z }); run(0.3);
  if (cur().done || !D().dead) fail(`member killed: done ${cur().done}, out ${D().dead}`);
  const ex = A.actNet().ac[4];
  if (!/OUT R1$/.test(String(ex))) fail(`member out not in my state: "${ex}"`);
  h.st.ao[7] = hs(2, "fight", { w: [["h1", 1]] }); run(0.4);
  if (D().dead || spawnDist(1, 2) > 0.6) fail(`round 2 didn't respawn the member (out ${D().dead}, ${spawnDist(1, 2).toFixed(1)} m)`);
  h.st.ao[7] = hs(5, "over", { w: [["h1", 1], ["me1", 3]] }); run(0.4);
  if (cur().done !== 1 || Math.floor(cur().score) !== 3) fail(`member end: done ${cur().done}, score ${cur().score}`);
  if (fails === gf) ok("member: own spawn, the host's rivals drawn and shootable, kills from the host, out of the round reported in my state, round 2 respawns me, the end from the host");
  leaveAll(); ON.removePeer("h1"); run(5);
  if (NP.hostRigCount()) fail("rigs left after");
});

net.state = "off"; net.peers.clear();
console.log(fails ? `\n${fails} FAILED` : "\nall deathmatch checks passed");
process.exit(fails ? 1 : 0);
