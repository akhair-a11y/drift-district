// Stage 25.2: the TANK YARD at the docks (block 11,1 on the old map, next to the FREIGHT YARD; marked "tankyard"
// in 01-city-layout, the block's usual buildings built muted so the city's random fill stays the same). Its anchor is
// the shared place "tankyard" (activity-places.js), so the city redesign moves the whole yard by moving that place.
//  - a fenced concrete pad with two gates (south to the street, east to the freight yard), three painted bays,
//    a guard booth and a boom gate, floodlight poles, a sign; inside, two containers and two ramps to play on.
//  - three tanks stand in the bays (tank.js buildTank), but only while you're within TANK.yardR of the yard (cheap).
//    A bay whose tank has gone refills TANK.refill seconds later, only while nobody is right by it; a tank taken
//    from the yard and left far away (or burnt out) is cleared. Taking one draws a little police interest (crime
//    "jack"); its cannon draws a lot (tank.js).
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, bcen } from "./01-city-layout.js";
import { addRamp, groundHeightAt } from "./02-city-build.js";
import { car, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { focusPos } from "./07-traffic.js";
import { simNow } from "./10-damage-explosions.js";
import { crime } from "./11-wanted.js";
import { actBlocks } from "./activity.js";
import { definePlace, place } from "./activity-places.js";
import { siteXZ } from "./world-sites.js";
import { groundDecal } from "./ground-order.js";
import { cnv, toTex } from "./interior-kit.js";
import { TANK, buildTank, clearTank, yardHook } from "./tank.js";

export const YARD_BLOCK = [11, 1];
definePlace({ id: "tankyard", name: "TANK YARD", at: () => siteXZ("tankyard"), h: 0, r: 8, col: "#9fb86a" });
export let YARD = null;
const HALF = 14.5, GATE = 4.6;
const PAINTS = [0x5d6b3d, 0x8a7a55, 0x4f5a4c];

function signTex() {
  const [c, g] = cnv(512, 128);
  g.fillStyle = "#2e3526"; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = "#e8d98a"; g.lineWidth = 6; g.strokeRect(5, 5, 502, 118);
  g.fillStyle = "#f1e9c6"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "800 58px 'Arial Narrow', Arial, sans-serif"; g.fillText("TANK YARD", 256, 50);
  g.font = "700 22px Arial, sans-serif"; g.fillStyle = "#e8d98a"; g.fillText("D.D. GUARD  ·  AUTHORISED CREWS ONLY", 256, 100);
  return toTex(c);
}
function linkTex() {   // chain-link fence (see-through)
  const [c, g] = cnv(64, 64);
  g.clearRect(0, 0, 64, 64); g.strokeStyle = "#b9bcc0"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.moveTo(32, -32); g.lineTo(96, 32); g.moveTo(-32, 32); g.lineTo(32, 96); g.moveTo(32, 96); g.lineTo(96, 32); g.moveTo(-32, 32); g.lineTo(32, -32); g.stroke();
  const t = toTex(c, { repeat: true }); t.repeat.set(1, 1); return t;
}
function containerTex() {
  const [c, g] = cnv(128, 64);
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 64);
  for (let x = 0; x < 128; x += 8) { g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(x, 0, 3, 64); }
  g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, 0, 128, 4); g.fillRect(0, 60, 128, 4);
  return toTex(c, { repeat: true });
}

export function buildTankYard() {
  const P = place("tankyard"), X = P.x, Z = P.z;
  const add = (geo, mat, x, y, z, ry = 0, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(X + x, y, Z + z); m.rotation.y = ry; m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
  const metal = new THREE.MeshStandardMaterial({ color: 0x4b4f55, roughness: 0.6, metalness: 0.5 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9b23a, roughness: 0.6 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a59c, roughness: 0.9 });
  // the pad and the bay lines
  add(new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2), groundDecal(new THREE.MeshStandardMaterial({ color: 0x5d5f61, roughness: 0.95 }), 0.025), 0, 0.025, 0, 0, false);
  const paint = groundDecal(new THREE.MeshBasicMaterial({ color: 0xe0c24a }), 0.035);
  const bays = [-7.5, 0, 7.5].map((x) => ({ x: X + x, z: Z - 8.6, h: 0, v: null, goneT: -1e9 }));
  for (const dx of [-11.25, -3.75, 3.75, 11.25]) add(new THREE.PlaneGeometry(0.18, 9.5).rotateX(-Math.PI / 2), paint, dx, 0.035, -8.6, 0, false);
  add(new THREE.PlaneGeometry(22.5, 0.18).rotateX(-Math.PI / 2), paint, 0, 0.035, -3.85, 0, false);
  // the fence: posts, a top rail and chain-link panels, with gaps for the gates (south and east)
  const link = new THREE.MeshStandardMaterial({ map: linkTex(), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 });
  const runs = [   // [x0, z0, x1, z1]
    [-HALF, -HALF, HALF, -HALF], [-HALF, -HALF, -HALF, HALF],
    [-HALF, HALF, -GATE, HALF], [GATE, HALF, HALF, HALF],
    [HALF, -HALF, HALF, -GATE], [HALF, GATE, HALF, HALF],
  ];
  const postG = [], railG = [];
  for (const [x0, z0, x1, z1] of runs) {
    const L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const pg = new THREE.PlaneGeometry(L, 2.3); const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 0.8, uv.getY(i) * 2.3 / 0.8);
    add(pg, link, mx, 1.2, mz, ry, false);
    railG.push(new THREE.BoxGeometry(L, 0.06, 0.06).rotateY(ry).translate(X + mx, 2.38, Z + mz));
    const n = Math.max(1, Math.round(L / 3));
    for (let k = 0; k <= n; k++) postG.push(new THREE.CylinderGeometry(0.05, 0.05, 2.45, 6).translate(X + x0 + ((x1 - x0) * k) / n, 1.22, Z + z0 + ((z1 - z0) * k) / n));
    addCollider(X + Math.min(x0, x1) - 0.08, X + Math.max(x0, x1) + 0.08, Z + Math.min(z0, z1) - 0.08, Z + Math.max(z0, z1) + 0.08, 2.4);
  }
  const fm = new THREE.Mesh(mergeList([...postG, ...railG]), metal); fm.castShadow = true; scene.add(fm);
  // gate posts and the boom gate (raised) at the south gate
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.4, 2.6, 0.4), yellow, s * GATE, 1.3, HALF);
  const boom = add(new THREE.BoxGeometry(7.4, 0.12, 0.12).translate(3.7, 0, 0), yellow, -GATE + 0.2, 1.15, HALF - 0.35);
  boom.rotation.z = 1.25;
  // the guard booth by the south gate
  add(new THREE.BoxGeometry(2.4, 2.6, 2.4), concrete, 9.6, 1.3, 11.4);
  add(new THREE.BoxGeometry(2.8, 0.2, 2.8), metal, 9.6, 2.7, 11.4);
  add(new THREE.BoxGeometry(2.0, 0.9, 0.05), new THREE.MeshStandardMaterial({ color: 0x1d2830, roughness: 0.1, metalness: 0.6 }), 9.6, 1.7, 12.62, 0, false);
  addCollider(X + 8.4, X + 10.8, Z + 10.2, Z + 12.6, 2.8);
  // the sign over the south fence, by the gate
  const sign = add(new THREE.PlaneGeometry(5.2, 1.3), new THREE.MeshBasicMaterial({ map: signTex(), side: THREE.DoubleSide }), -9, 3.1, HALF + 0.05, 0, false);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.12, 3.7, 0.12), metal, -9 + s * 2.4, 1.85, HALF + 0.1);
  // floodlights in the corners
  const glow = new THREE.MeshBasicMaterial({ color: 0xfff1cf });
  for (const [x, z] of [[-13.6, -13.6], [13.6, -13.6], [-13.6, 13.6]]) {
    add(new THREE.CylinderGeometry(0.1, 0.14, 8, 8), metal, x, 4, z);
    add(new THREE.BoxGeometry(1.1, 0.35, 0.5), metal, x, 8.1, z, Math.atan2(-x, -z));
    add(new THREE.BoxGeometry(0.9, 0.06, 0.32), glow, x, 7.92, z, Math.atan2(-x, -z), false);
  }
  // containers to hide behind (two high on the west side, one on the east) and two ramps
  const ctex = containerTex();
  const cont = (x, z, y, col, ry) => {
    const m = new THREE.MeshStandardMaterial({ color: col, map: ctex, roughness: 0.7, metalness: 0.3 });
    add(new THREE.BoxGeometry(2.44, 2.59, 6.06), m, x, y + 1.3, z, ry);
  };
  cont(-12.1, 6.2, 0, 0x2f6fb5, 0); cont(-12.1, 6.2, 2.6, 0xb5442f, 0); addCollider(X - 13.35, X - 10.85, Z + 3.15, Z + 9.25, 5.2);
  cont(11.9, -9.5, 0, 0x3f8a5a, 0); addCollider(X + 10.65, X + 13.15, Z - 12.55, Z - 6.45, 2.6);
  addRamp(X - 7, Z + 1.5, 0, 4, 1.3, 6);           // rises toward the south fence
  addRamp(X + 6, Z + 10, Math.PI, 4, 1.3, 6);      // rises toward the bays
  // low concrete barriers along the south side
  for (const [x, z, ry] of [[-3.2, 7.5, 0.4], [2.6, 6.2, -0.3], [-12.3, 12.3, Math.PI / 2]]) {
    add(new THREE.BoxGeometry(3, 0.9, 0.6), concrete, x, 0.45, z, ry);
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = 1.5 * c + 0.3 * s, hz = 1.5 * s + 0.3 * c;
    addCollider(X + x - hx, X + x + hx, Z + z - hz, Z + z + hz, 0.9);
  }
  YARD = { x: X, z: Z, bays, half: HALF, sign };
  yardHook.step = stepYard;
  return YARD;
}
function mergeList(list) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry(); m.setAttribute("position", new THREE.BufferAttribute(pos, 3)); m.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return m;
}
// put a new tank in a bay
export function fillBay(b, i) {
  const v = buildTank(PAINTS[i % PAINTS.length]);
  v.pos.set(b.x, groundHeightAt(b.x, b.z), b.z); v.heading = b.h; v.lastH = b.h;
  v.group.position.copy(v.pos); v.group.rotation.y = b.h;
  v.yardTank = true; b.v = v;
  return v;
}
let upT = 0;
// once every half second: refill bays, let go of tanks driven off, clear the ones left far away
function stepYard(dt) {
  if (!YARD) return;
  if (session.mode === "drive" && car && car.yardTank && !car.yardTaken) {   // took one from the yard
    car.yardTaken = true;
    if (!actBlocks("Police")) crime("jack");
  }
  if ((upT -= dt) > 0) return;
  upT = 0.5;
  const dYard = Math.hypot(focusPos.x - YARD.x, focusPos.z - YARD.z);
  let tanks = 0;
  for (const v of vehicles) if (v.isTank) tanks++;
  YARD.bays.forEach((b, i) => {
    if (b.v) {
      if (vehicles.indexOf(b.v) < 0) { b.v = null; b.goneT = simNow; return; }
      if (Math.hypot(b.v.pos.x - b.x, b.v.pos.z - b.z) > 6 || b.v.wreck) { b.v.leftBay = true; b.v = null; b.goneT = simNow; return; }
      if (dYard > TANK.yardR + 80 && b.v !== car) { clearTank(b.v); b.v = null; }   // you're far away: the parked ones go (they come back when you do)
      return;
    }
    if (dYard > TANK.yardR || tanks >= TANK.max || simNow - b.goneT < TANK.refill) return;
    if (Math.hypot(player.pos.x - b.x, player.pos.z - b.z) < 14 || (session.mode !== "foot" && Math.hypot(car.pos.x - b.x, car.pos.z - b.z) < 14)) return;
    fillBay(b, i); tanks++;
  });
  for (const v of vehicles.slice()) {   // tanks taken from the yard and left behind
    if (!v.isTank || !v.leftBay || v === car || v.battle) continue;
    const far = Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z) > TANK.keepR;
    if (far || (v.wreck && v.burnT > 40)) clearTank(v);
  }
}
