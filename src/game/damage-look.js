// stage 15.1: damage you can see grow as a vehicle's health drops. Read from health alone, so a friend's car online
// (its health comes in every snapshot) shows the same stage as on its owner's screen, with nothing new on the wire.
//   0 clean      health > 85
//   1 light      health > 60   scratched paint: duller, rougher, the clear coat worn
//   2 moderate   health > 40   + cracked glass (every window gets a crazed, starred crack texture)
//   3 heavy      health > 15   + paint badly scuffed, every headlamp out (smoke comes from 10-damage-explosions.js)
//   4 critical   health > 0    + small flames under the bonnet before the real fire
//   5 destroyed  wreck         burnt shell: matte soot paint, sooty glass (explosion in 10-damage-explosions.js)
// Cheap by design: one shared cracked and one sooty glass material per source glass material (no per-car textures),
// changed only when the stage changes; the cracked materials are warmed behind the loading screen (warmDamageLook).
// repairVehicle puts everything back (resetDamageLook).
import * as THREE from "three";

export const STAGES = ["clean", "light", "moderate", "heavy", "critical", "destroyed"];
export function damageStage(v) {
  if (v.wreck) return 5;
  const h = v.health ?? 100;
  return h > 85 ? 0 : h > 60 ? 1 : h > 40 ? 2 : h > 15 ? 3 : h > 0 ? 4 : 4;
}

let crackTex = null, sootTex = null;
const cracked = new Map(), sooty = new Map();   // source glass material -> its damaged copy

// a 256 px tile of star cracks: a few impact points, each with jagged spokes and broken rings
function drawCracks(g, w, h, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.clearRect(0, 0, w, h);
  g.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const cx = w * (0.2 + rnd() * 0.6), cy = h * (0.2 + rnd() * 0.6), R = w * (0.25 + rnd() * 0.25);
    g.strokeStyle = "rgba(235,240,245,0.85)"; g.lineWidth = 1.3;
    const spokes = 9 + Math.floor(rnd() * 6), ends = [];
    for (let i = 0; i < spokes; i++) {
      let a = (i / spokes) * Math.PI * 2 + rnd() * 0.4, x = cx, y = cy;
      g.beginPath(); g.moveTo(x, y);
      const len = R * (0.5 + rnd() * 0.6), steps = 5;
      for (let j = 1; j <= steps; j++) {
        a += (rnd() - 0.5) * 0.5;
        x = cx + Math.cos(a) * (len * j) / steps; y = cy + Math.sin(a) * (len * j) / steps;
        g.lineTo(x, y);
      }
      g.stroke(); ends.push(a);
    }
    g.strokeStyle = "rgba(235,240,245,0.55)"; g.lineWidth = 0.9;   // broken rings between the spokes
    for (const r of [0.18, 0.36]) {
      for (let i = 0; i < spokes; i++) if (rnd() < 0.7) {
        g.beginPath(); g.arc(cx, cy, R * r * (0.9 + rnd() * 0.2), ends[i], ends[(i + 1) % spokes]); g.stroke();
      }
    }
    g.fillStyle = "rgba(240,244,248,0.7)"; g.beginPath(); g.arc(cx, cy, 2.5, 0, Math.PI * 2); g.fill();   // the impact
  }
}
function makeTex(draw) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  draw(c.getContext("2d"), 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.4, 1.4);
  return t;
}
function textures() {
  if (crackTex) return;
  crackTex = makeTex((g, w, h) => drawCracks(g, w, h, 4711));
  sootTex = makeTex((g, w, h) => {   // smoke-blackened glass with a few cracks still showing
    g.fillStyle = "rgba(20,18,16,0.9)"; g.fillRect(0, 0, w, h);
    drawCracks(g, w, h, 99);
  });
}
// the window materials of every vehicle are shared, so a damaged copy is made once per source and shared too
export function crackedOf(m) {
  textures();
  let c = cracked.get(m);
  if (!c) {
    c = m.clone();
    c.map = crackTex; c.color = new THREE.Color(0xffffff).lerp(m.color, 0.35);   // the map's white cracks show; clear parts stay tinted
    c.opacity = Math.min(0.9, Math.max(0.55, m.opacity + 0.12));
    c.roughness = Math.max(m.roughness, 0.35);
    c.userData.damaged = "cracked"; c.userData.src = m;
    cracked.set(m, c);
  }
  return c;
}
export function sootyOf(m) {
  textures();
  let c = sooty.get(m);
  if (!c) {
    c = m.clone();
    c.map = sootTex; c.color = new THREE.Color(0x3a3632);
    c.opacity = 0.9; c.roughness = 0.9; c.metalness = 0.1; c.envMapIntensity = 0.2;
    c.userData.damaged = "sooty"; c.userData.src = m;
    sooty.set(m, c);
  }
  return c;
}
const isWindow = (m) => m && m.transparent && m.opacity > 0.4 && m.opacity < 0.95 && !m.map &&
  m.type !== "MeshBasicMaterial" && m.blending !== THREE.AdditiveBlending;   // window glass (not lamps, glows or decals)
const isDamaged = (m) => m && m.userData && m.userData.damaged;

// swap every window on the vehicle to `pick(glass)` (or back to the original with pick = null)
function swapGlass(v, pick) {
  v.group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const one = (m) => {
      const src = isDamaged(m) ? m.userData.src : m;
      if (!isDamaged(m) && !isWindow(m)) return m;
      return pick ? pick(src) : src;
    };
    if (Array.isArray(o.material)) {
      const next = o.material.map(one);
      if (next.some((m, i) => m !== o.material[i])) o.material = next;
    } else o.material = one(o.material);
  });
}
function basePaint(v) {
  const p = v.paint, L = v.dmgLook;
  if (!L.base) L.base = { r: p.roughness, m: p.metalness, cc: p.clearcoat ?? 0, ccr: p.clearcoatRoughness ?? 0 };
  return L.base;
}
function paintFor(v, stage) {
  const p = v.paint, b = basePaint(v);
  // scratches dull the paint step by step; the burnt shell is matte soot
  const wear = stage >= 5 ? 1 : [0, 0.3, 0.45, 0.7, 0.8][stage];
  p.roughness = THREE.MathUtils.lerp(b.r, 0.85, wear);
  p.metalness = THREE.MathUtils.lerp(b.m, 0.15, wear);
  if (p.clearcoat !== undefined) { p.clearcoat = b.cc * (1 - wear); p.clearcoatRoughness = THREE.MathUtils.lerp(b.ccr, 0.6, wear); }
}

// called every frame for every vehicle (vehicleFx); only does work when the stage changes
export function updateDamageLook(v) {
  if (!v.paint || !v.group) return 0;
  if (!v.dmgLook) v.dmgLook = { stage: 0 };
  const L = v.dmgLook, st = damageStage(v);
  if (st >= 3 && !v.wreck) for (const m of v.lamps || []) if (m.visible) m.visible = false;   // (a car-model switch re-shows lamps)
  if (st === L.stage) return st;
  const was = L.stage;
  L.stage = st;
  paintFor(v, st);
  if (st >= 5) swapGlass(v, sootyOf);
  else if (st >= 2) swapGlass(v, crackedOf);
  else if (was >= 2) swapGlass(v, null);
  return st;
}
export function resetDamageLook(v) {
  if (!v.dmgLook) return;
  const b = v.dmgLook.base;
  if (b) { const p = v.paint; p.roughness = b.r; p.metalness = b.m; if (p.clearcoat !== undefined) { p.clearcoat = b.cc; p.clearcoatRoughness = b.ccr; } }
  swapGlass(v, null);
  v.dmgLook.stage = 0;
}
// stage 15.3 (Ayan Autos): the paint finish sets the undamaged base that the wear above works from, and window tint
// swaps each window for a shared tinted copy (one per source and level), which cracks and burns like any other glass
export function setPaintBase(v, b) {
  if (!v.dmgLook) v.dmgLook = { stage: 0 };
  v.dmgLook.base = { r: b.r, m: b.m, cc: b.cc, ccr: b.ccr };
  paintFor(v, v.dmgLook.stage);
}
export function paintBase(v) { if (!v.dmgLook) v.dmgLook = { stage: 0 }; return { ...basePaint(v) }; }
export const TINT = [0, 0.45, 0.7, 0.86];   // stock, light, dark, limo: how far the glass goes toward near-black
const tinted = new Map();
export function tintOf(m, level) {
  let row = tinted.get(m);
  if (!row) tinted.set(m, (row = []));
  let c = row[level];
  if (!c) {
    c = m.clone();
    c.color = m.color.clone().lerp(new THREE.Color(0x07090c), TINT[level]);
    c.opacity = Math.min(0.92, m.opacity + 0.3 * TINT[level]);
    c.userData = { tint: level, tsrc: m };
    row[level] = c;
  }
  return c;
}
export function setGlassTint(v, level) {
  level = Math.max(0, Math.min(TINT.length - 1, level | 0));
  v.group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const one = (m) => {
      const dmg = isDamaged(m) ? m.userData.damaged : null, src = dmg ? m.userData.src : m;
      if (!dmg && !isWindow(m)) return m;
      const orig = (src.userData && src.userData.tsrc) || src, t = level ? tintOf(orig, level) : orig;
      return dmg === "cracked" ? crackedOf(t) : dmg === "sooty" ? sootyOf(t) : t;
    };
    if (Array.isArray(o.material)) {
      const next = o.material.map(one);
      if (next.some((m, i) => m !== o.material[i])) o.material = next;
    } else o.material = one(o.material);
  });
  v.tint = level;
}
// hidden tiny copies so the cracked and sooty glass shaders are compiled behind the loading screen, not on the
// first crash (the same trick as the rocket's warm copy in 10-damage-explosions.js)
export function warmDamageLook(parent, glassMats) {
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(0.01, 0.01);
  for (const m of glassMats) if (m) g.add(new THREE.Mesh(geo, crackedOf(m)), new THREE.Mesh(geo, sootyOf(m)));
  g.scale.setScalar(0.001);
  parent.add(g);
  return g;
}
