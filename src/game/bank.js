// Stage 24.2: MERIDIAN TRUST, the city's bank (one building, one small interior, made for the co-op heist, 24.3).
// It stands on its own block in Downtown (block 5,7, marked "bank" in 01-city-layout; the block's usual buildings are
// built muted so the rest of the city's random fill stays the same). Its anchor is the shared place "bank"
// (activity-places.js), so the city redesign moves it by moving that place.
//  - Outside: a pale stone front with four columns, tall dark windows, a lit sign, and a getaway lot of four bays
//    between the doors and the street.
//  - Inside (interior-kit.js, merged meshes): a marble lobby with the reception desk on the left and the security
//    desk (monitors) on the right; the teller counter across the room with glass screens and a gap at the east end;
//    behind it, the partition wall and the round vault door; the small vault room behind that (deposit boxes,
//    racks of cash).
//  - The vault door is the only moving part: setVault(open) swings it on its hinge (stepBank eases it, a few
//    matrix updates, nothing else runs per frame) and switches its collider off once it's open.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, addRoofOf, bcen, lastCollider } from "./01-city-layout.js";
import { cnv, glow, M, makeRoom, std, toTex } from "./interior-kit.js";
import { groundDecal } from "./ground-order.js";
import { definePlace, place } from "./activity-places.js";
import { siteXZ } from "./world-sites.js";

export const BANK_BLOCK = [5, 7];
export const BANK_NAME = "MERIDIAN TRUST";
// the anchor: the middle of the bank's block (the front faces +z, the street to the south)
// (world-sites.js: block 5,7 on the old map, its own Downtown lot on the redeveloped map, stage 27)
definePlace({ id: "bank", name: "MERIDIAN TRUST BANK", at: () => siteXZ("bank"), h: 0, r: 6, col: "#3fd0a0" });

export let BANK = null;
const W = 22, D = 18, H = 5.4, T = 0.3, DOOR = 3.2;

function signCanvas() {
  const [c, g] = cnv(1024, 200);
  g.fillStyle = "#0f1a1c"; g.fillRect(0, 0, 1024, 200);
  g.strokeStyle = "#c9a85a"; g.lineWidth = 8; g.strokeRect(6, 6, 1012, 188);
  g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = "#ffe2a0"; g.shadowBlur = 18; g.fillStyle = "#f4e2b0";
  g.font = "700 92px Georgia, 'Times New Roman', serif"; g.fillText(BANK_NAME, 512, 86);
  g.shadowBlur = 0; g.font = "600 30px Georgia, serif"; g.fillStyle = "#c9a85a"; g.fillText("SAVINGS  ·  LOANS  ·  SINCE 1924", 512, 158);
  return toTex(c);
}
function marbleTex() {
  const [c, g] = cnv(256, 256);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? "#d9d4c9" : "#3a3f45"; g.fillRect(i * 128, j * 128, 128, 128); }
  g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = 2;
  for (let k = 0; k < 14; k++) { g.beginPath(); g.moveTo((k * 37) % 256, 0); g.bezierCurveTo(60, 90, 200, 140, (k * 71) % 256, 256); g.stroke(); }
  const t = toTex(c, { repeat: true }); return t;
}
function boxesTex() {
  const [c, g] = cnv(256, 256);
  g.fillStyle = "#7d8288"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    g.fillStyle = (i * 3 + j) % 5 ? "#9aa0a6" : "#a8adb2"; g.fillRect(i * 32 + 2, j * 32 + 2, 28, 28);
    g.fillStyle = "#4a4e54"; g.beginPath(); g.arc(i * 32 + 16, j * 32 + 16, 3, 0, Math.PI * 2); g.fill();
  }
  return toTex(c, { repeat: true });
}

export function buildBank() {
  const p = place("bank"), X = p.x, Z = p.z;
  const x0 = X - W / 2, x1 = X + W / 2, z0 = Z - 15, z1 = z0 + D;   // z1 = the front (doors), facing the street
  const zp = z0 + 5.2;                                               // the partition wall (the vault behind it)
  const zt = zp + 5.6;                                               // the teller counter line
  BANK = { x: X, z: Z, x0, x1, z0, z1, H, zp, zt, door: { x: X, z: z1 + 1.6 }, vault: { x: X, z: zp, open: false, a: 0, want: 0 },
    vaultIn: { x0: X - 5.2, x1: X + 5.2, z0: z0 + T, z1: zp - 0.2 },
    reception: { x: X - 7, z: z1 - 2.6 }, security: { x: X + 7, z: z1 - 2.6 }, tellers: [-7.5, -4, -0.5, 3].map((dx) => ({ x: X + dx, z: zt })),
    loot: [[-3.6, 1.2], [-1.2, 1.0], [1.2, 1.0], [3.6, 1.2], [-2.4, 3.0], [2.4, 3.0]].map(([dx, dz]) => ({ x: X + dx, z: z0 + T + dz })),
    parking: [-9, -3, 3, 9].map((dx) => ({ x: X + dx, z: z1 + 8.5, h: 0 })) };
  /* ---- shell ---- */
  const stone = new THREE.MeshStandardMaterial({ color: 0xd9cfbd, roughness: 0.8 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xb8ab92, roughness: 0.7 });
  const darkGlass = new THREE.MeshStandardMaterial({ color: 0x1b2a33, roughness: 0.1, metalness: 0.6 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a85a, roughness: 0.35, metalness: 0.8 });
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
  const wall = (x, z, w, d) => { add(new THREE.BoxGeometry(w, H, d), stone, x, H / 2, z); addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, H); };
  wall(X, z0 + T / 2, W, T); wall(x0 + T / 2, (z0 + z1) / 2, T, D); wall(x1 - T / 2, (z0 + z1) / 2, T, D);
  const seg = (W - DOOR) / 2;
  wall(x0 + seg / 2, z1 - T / 2, seg, T); wall(x1 - seg / 2, z1 - T / 2, seg, T);
  add(new THREE.BoxGeometry(DOOR + 0.2, H - 3, T + 0.1), stone, X, 3 + (H - 3) / 2, z1 - T / 2);          // over the doors
  addRoofOf(add(new THREE.BoxGeometry(W + 0.8, 0.5, D + 0.8), trim, X, H + 0.25, (z0 + z1) / 2));         // roof slab (solid from above: helicopters land on it)
  add(new THREE.BoxGeometry(W + 1.4, 0.7, 1.6), trim, X, H + 0.15, z1 + 0.9);                             // cornice over the columns
  for (const dx of [-7.5, -3, 3, 7.5]) {                                                                   // columns
    add(new THREE.CylinderGeometry(0.42, 0.48, H - 0.2, 14), stone, X + dx, (H - 0.2) / 2, z1 + 1.2);
    addCollider(X + dx - 0.45, X + dx + 0.45, z1 + 0.75, z1 + 1.65, H);
  }
  for (const sx of [-1, 1]) for (const k of [0, 1]) {                                                      // tall dark windows
    const wx = X + sx * (DOOR / 2 + 1.6 + k * 3.6);
    add(new THREE.BoxGeometry(2.2, 3.0, 0.06), darkGlass, wx, 2.2, z1 + 0.02);
    add(new THREE.BoxGeometry(2.4, 0.12, 0.12), gold, wx, 0.66, z1 + 0.06);
  }
  const sign = add(new THREE.PlaneGeometry(6.6, 1.3), new THREE.MeshBasicMaterial({ map: signCanvas() }), X, 4.1, z1 + 0.03);
  sign.castShadow = false;
  const roofSign = add(new THREE.PlaneGeometry(8, 1.6), new THREE.MeshBasicMaterial({ map: sign.material.map, side: THREE.DoubleSide }), X, H + 1.45, z1 - 1);
  roofSign.castShadow = false;
  // the getaway lot: four painted bays between the doors and the street
  const paint = groundDecal(new THREE.MeshBasicMaterial({ color: 0xf2f2f2 }), 0.055);
  const lot = groundDecal(new THREE.MeshStandardMaterial({ color: 0x33363b, roughness: 0.95 }), 0.035);
  const lotM = new THREE.Mesh(new THREE.PlaneGeometry(W + 6, 11).rotateX(-Math.PI / 2), lot); lotM.position.set(X, 0.035, z1 + 8.5); lotM.receiveShadow = true; scene.add(lotM);
  for (const dx of [-12, -6, 0, 6, 12]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 5.4).rotateX(-Math.PI / 2), paint); l.position.set(X + dx, 0.055, z1 + 8.5); scene.add(l); }
  buildInterior({ x0: x0 + T, x1: x1 - T, z0: z0 + T, z1: z1 - T, zp, zt, X });
  buildVaultDoor(X, zp);
  return BANK;
}

function buildInterior(o) {
  const { x0, x1, z0, z1, zp, zt, X } = o;
  const room = makeRoom("bank", { x0, x1, z0, z1, H });
  const marble = groundDecal(std("bankmarble", { map: marbleTex(), roughness: 0.2, envMapIntensity: 0.6 }), 0.04);   // floor 4 cm up, drawn over the street under it
  marble.map.repeat.set(1, 1);
  const plaster = std("bankplaster", { color: 0xe8e0d0, roughness: 0.85 });
  const wood = std("bankwood", { color: 0x5a3520, roughness: 0.5 });
  const brass = std("bankbrass", { color: 0xc9a85a, metalness: 0.85, roughness: 0.3 });
  const steel = M.brushed(), glass = M.glass(), black = M.matteBlack();
  const deposit = std("bankboxes", { map: boxesTex(), metalness: 0.6, roughness: 0.4 });
  const cash = std("bankcash", { color: 0x5f8a4a, roughness: 0.8 });
  const light = glow(0xfff4dc, 1.6), screen = glow(0x5fb4ff, 1.8);
  const w = x1 - x0, d = z1 - z0;
  room.flat(marble, w, d, (x0 + x1) / 2, 0.04, (z0 + z1) / 2, false, 2, "floor");
  room.flat(plaster, w, d, (x0 + x1) / 2, H - 0.01, (z0 + z1) / 2, true, 0, "ceiling");
  for (const lx of [-6, 0, 6]) for (const lz of [zt + 2.5, z1 - 2.2]) room.box(light, 2.2, 0.06, 0.6, X + lx, H - 0.05, lz, 0, "ceiling-light");
  room.box(light, 2.2, 0.06, 0.6, X, H - 0.05, (z0 + zp) / 2, 0, "ceiling-light");
  // wall faces (plaster), the front split round the doors
  room.panel(plaster, w, H, (x0 + x1) / 2, H / 2, z0 + 0.01, 0, 0, "clad");
  room.panel(plaster, d, H, x0 + 0.01, H / 2, (z0 + z1) / 2, Math.PI / 2, 0, "clad");
  room.panel(plaster, d, H, x1 - 0.01, H / 2, (z0 + z1) / 2, -Math.PI / 2, 0, "clad");
  const seg = (w - DOOR) / 2;
  room.panel(plaster, seg, H, x0 + seg / 2, H / 2, z1 - 0.01, Math.PI, 0, "clad");
  room.panel(plaster, seg, H, x1 - seg / 2, H / 2, z1 - 0.01, Math.PI, 0, "clad");
  // reception desk (left of the doors) and the security desk (right), with its monitors
  const desk = (x, z, ww) => { room.block(wood, ww, 1.0, 0.85, x, 0, z, 0, "desk"); room.block(brass, ww + 0.1, 0.05, 0.95, x, 1.0, z, 0, "desk-top"); addCollider(x - ww / 2, x + ww / 2, z - 0.45, z + 0.45, 1.05); };
  desk(X - 7, z1 - 2.6, 3.0);
  desk(X + 7, z1 - 2.6, 3.0);
  for (const k of [-0.8, 0, 0.8]) { room.block(black, 0.6, 0.42, 0.06, X + 7 + k, 1.08, z1 - 2.9, 0, "monitor"); room.box(screen, 0.52, 0.34, 0.01, X + 7 + k, 1.29, z1 - 2.86, 0, "screen"); }
  room.block(black, 0.55, 0.5, 0.55, X + 7, 0, z1 - 1.6, 0, "chair");
  // the teller counter across the room, glass screens over it, the gap at the east end
  const cx0 = x0, cx1 = x1 - 3.2;
  room.block(wood, cx1 - cx0, 1.1, 0.8, (cx0 + cx1) / 2, 0, zt, 0, "counter");
  room.block(brass, cx1 - cx0, 0.05, 0.9, (cx0 + cx1) / 2, 1.1, zt, 0, "counter-top");
  addCollider(cx0, cx1, zt - 0.4, zt + 0.4, 1.15);
  for (let k = 0; k < 5; k++) {
    const a = cx0 + k * ((cx1 - cx0) / 5), b = a + (cx1 - cx0) / 5;
    room.box(glass, b - a - 0.9, 1.0, 0.03, (a + b) / 2 + 0.45, 1.75, zt, 0, "screen-glass");
    room.block(brass, 0.08, 1.05, 0.08, a + 0.04, 1.15, zt, 0, "post");
  }
  for (const t of [-7.5, -4, -0.5, 3]) room.block(black, 0.5, 0.65, 0.5, X + t, 0, zt - 1.2, 0, "stool");
  // the partition wall and its round doorway frame; the vault room's side walls
  const pw = 2.6;
  room.block(plaster, (X - pw / 2) - x0, H, 0.4, (x0 + X - pw / 2) / 2, 0, zp, 0, "partition");
  room.block(plaster, x1 - (X + pw / 2), H, 0.4, (x1 + X + pw / 2) / 2, 0, zp, 0, "partition");
  room.block(plaster, pw, H - 2.8, 0.4, X, 2.8, zp, 0, "partition");
  addCollider(x0, X - pw / 2, zp - 0.2, zp + 0.2, H); addCollider(X + pw / 2, x1, zp - 0.2, zp + 0.2, H);
  room.torus(steel, 1.42, 0.12, X, 1.56, zp + 0.22, 0, 40, "vault-frame");
  for (const sx of [-1, 1]) {
    room.block(plaster, 0.3, H, zp - z0 - 0.2, X + sx * 5.4, 0, (z0 + zp - 0.2) / 2, 0, "vault-wall");
    addCollider(X + sx * 5.4 - 0.15, X + sx * 5.4 + 0.15, z0, zp, H);
  }
  // inside the vault: deposit boxes on three walls, two racks of cash
  room.panel(deposit, 10.2, 3.2, X, 1.7, z0 + 0.03, 0, 2, "deposit");
  room.panel(deposit, zp - z0 - 0.4, 3.2, X - 5.23, 1.7, (z0 + zp) / 2, Math.PI / 2, 2, "deposit");
  room.panel(deposit, zp - z0 - 0.4, 3.2, X + 5.23, 1.7, (z0 + zp) / 2, -Math.PI / 2, 2, "deposit");
  for (const sx of [-1, 1]) {
    const rx = X + sx * 3.9, rz = z0 + 2.1;
    room.block(steel, 0.7, 1.8, 1.6, rx, 0, rz, 0, "rack");
    for (const y of [0.5, 1.1, 1.6]) room.block(cash, 0.5, 0.18, 1.3, rx, y, rz, 0, "cash");
    addCollider(rx - 0.35, rx + 0.35, rz - 0.8, rz + 0.8, 1.8);
  }
  room.finish(scene);
  BANK.room = room;
}

function buildVaultDoor(X, zp) {
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa1aa, metalness: 0.9, roughness: 0.28 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.8, roughness: 0.4 });
  const hinge = new THREE.Group(); hinge.position.set(X - 1.25, 0, zp + 0.05); scene.add(hinge);
  const door = new THREE.Group(); door.position.set(1.25, 1.5, 0); hinge.add(door);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.42, 36).rotateX(Math.PI / 2), steel); disc.castShadow = true; door.add(disc);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 28), dark); wheel.position.z = 0.26; door.add(wheel);
  for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.84, 0.05), dark); b.rotation.z = (k * Math.PI) / 3; b.position.z = 0.26; door.add(b); }
  for (let k = 0; k < 8; k++) { const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8).rotateX(Math.PI / 2), dark); const a = (k / 8) * Math.PI * 2; bolt.position.set(Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0.23); door.add(bolt); }
  addCollider(X - 1.3, X + 1.3, zp - 0.25, zp + 0.3, H);
  BANK.vault.col = lastCollider; BANK.vault.hinge = hinge;
}

// open (true) or shut the vault door; instant skips the swing
export function setVault(open, instant) {
  if (!BANK) return;
  const V = BANK.vault;
  V.want = open ? 1 : 0;
  if (instant) { V.a = V.want; poseVault(); }
}
function poseVault() {
  const V = BANK.vault;
  V.hinge.rotation.y = -V.a * 1.75;   // swings out into the teller side
  V.open = V.a > 0.6;
  V.col.off = V.open;
}
export function stepBank(dt) {
  if (!BANK) return;
  const V = BANK.vault;
  if (V.a === V.want) return;
  V.a = V.want > V.a ? Math.min(V.want, V.a + dt / 2.2) : Math.max(V.want, V.a - dt / 1.2);
  poseVault();
}
// inside the bank's walls (or the vault room)
export const inBank = (x, z) => !!BANK && x > BANK.x0 && x < BANK.x1 && z > BANK.z0 && z < BANK.z1;
export const inVault = (x, z) => !!BANK && x > BANK.vaultIn.x0 && x < BANK.vaultIn.x1 && z > BANK.vaultIn.z0 && z < BANK.vaultIn.z1;
