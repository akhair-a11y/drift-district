// time of day clock, sky colours, sun/moon, rain, night length, shadow light
import * as THREE from "three";
import { ui } from "./ctx.js";
import { ACT_FOG } from "./act-fog.js";
import { SUN_DIR, camera, fastNow, gfxFlags, hemi, isGuest, net, online, rebakeEnv, renderer, rr, scene, skyMat, sun } from "./00-scene.js";
import { _wm, asphalt, mountains, sideMat } from "./01-city-layout.js";
import { beacon, headMesh, lampPts, wMat } from "./02-city-build.js";
import { NEWMAP } from "./map-mode.js";
import { cityLights } from "./city-kit.js";
import { car, coneMat, headLampMat, headRig } from "./04-vehicles.js";
import { session, spawnP } from "./05-player.js";
import { groundDecal } from "./ground-order.js";

// state owned by this file
export let tod, todErr, timeFast, rainOn, wet, lightsOn, nightF, SET;
export let TILT, moonDir, lightDir, Cc, SKY, SUN_LOW, SUN_HIGH, MOON_COL;
export let _ec, smooth, poolTex, poolMat, poolMesh, RAIN_N, RBOX, rainPos;
export let drops, rainGeo, rainMat, rainLines, wrap, envBakeT, lastBakeTod, lastBakeWet;
export let clockT, _lq, _lqLast;
export let todEpoch = 0, todRate = 1 / 40;   // online: bumped when the host sets the time on purpose; hours per real second now
let envRealT = 0, followR = 0;
// setters for other files
export function set_tod(v) { return (tod = v); }
export function set_todErr(v) { return (todErr = v); }
export function bumpTodEpoch() { return ++todEpoch; }
export function set_timeFast(v) { return (timeFast = v); }
export function set_rainOn(v) { return (rainOn = v); }
export function set_wet(v) { return (wet = v); }
export function set_envBakeT(v) { return (envBakeT = v); }
export function set_lastBakeTod(v) { return (lastBakeTod = v); }

// Online plan 32.2: deterministic world clock and weather derived from the wall clock.
// Matches normal time flow (1 game hour every 40 real seconds -> 960 s per 24-hour day).
export const WORLD_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
export const WORLD_DAY_SECONDS = 24 * 40;
function weatherHash(n) {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export function worldClockAt(ms = Date.now(), epochMs = WORLD_EPOCH_MS, daySeconds = WORLD_DAY_SECONDS) {
  const safeDaySec = daySeconds > 0 ? daySeconds : WORLD_DAY_SECONDS;
  const totalDays = (ms - epochMs) / 1000 / safeDaySec;
  let dayIndex = Math.floor(totalDays);
  let phase = totalDays - dayIndex;
  if (phase >= 1) { dayIndex += 1; phase = 0; }
  const todNow = phase * 24;
  // Two deterministic smooth showers per game day (one per half-day), averaging ~15% rain.
  const halfTotal = totalDays * 2;
  let halfIndex = Math.floor(halfTotal);
  let halfPhase = halfTotal - halfIndex;
  if (halfPhase >= 1) { halfIndex += 1; halfPhase = 0; }
  const dur = 0.12 + weatherHash(halfIndex * 2 + 2) * 0.06;
  const start = 0.04 + weatherHash(halfIndex * 2 + 1) * (0.92 - dur);
  const rain = halfPhase >= start && halfPhase < start + dur;
  return { tod: todNow, rain, dayIndex, phase };
}
export function syncFromWallClock(ms = Date.now(), epochMs = WORLD_EPOCH_MS, daySeconds = WORLD_DAY_SECONDS) {
  const s = worldClockAt(ms, epochMs, daySeconds);
  tod = s.tod;
  rainOn = s.rain;
  wet = s.rain ? 1 : 0;
  envBakeT = 0;
  return s;
}

// day 05:30 → 19:30 maps to half a circle, night to the other half (continuous at midnight)
export function sunDirAt(h, out) {
  const hh = (((h - 5.5) % 24) + 24) % 24;
  const a = hh < 14 ? (hh / 14) * Math.PI : Math.PI + ((hh - 14) / 10) * Math.PI;
  const sa = Math.sin(a);
  return out.copy(SET).multiplyScalar(-Math.cos(a)).addScaledVector(TILT, 0.28 * sa)
    .setY(0.95 * sa).normalize();
}
export function skyMix(out, n, d, t, dayF, twi, r, wetK) {
  out.copy(n).lerp(d, dayF).lerp(t, twi);
  if (wetK > 0) out.lerp(_ec.copy(r).multiplyScalar(0.22 + 0.78 * dayF), wetK);
  return out;
}
export function updateRain(dt) {
  const cx = camera.position.x, cz = camera.position.z;
  for (let i = 0; i < RAIN_N; i++) {
    let x = drops[i * 3] + 2.4 * dt, y = drops[i * 3 + 1] - 27 * dt, z = drops[i * 3 + 2];
    if (y < 0) {
      y += 30;
      if (Math.random() < 0.03)   // the odd splash near you
        spawnP(x, 0.05, z, 0, 0.8, 0, 0.12, 0.25, 0xc9d4e6);
    }
    x = wrap(x, cx); z = wrap(z, cz);
    drops[i * 3] = x; drops[i * 3 + 1] = y; drops[i * 3 + 2] = z;
    const k = i * 6;
    rainPos[k] = x; rainPos[k + 1] = y; rainPos[k + 2] = z;
    rainPos[k + 3] = x - 0.1; rainPos[k + 4] = y + 1.05; rainPos[k + 5] = z;
  }
  rainGeo.attributes.position.needsUpdate = true;
}
export function clampLight(d) {
  // shadows from a grazing sun are long and shimmer: keep the shadow light at least ~17° up
  const minY = 0.3;
  if (d.y < minY) { const hz = Math.hypot(d.x, d.z) || 1, k = Math.sqrt(1 - minY * minY) / hz; d.set(d.x * k, minY, d.z * k); }
  // and only move it in small steps (about a quarter of a degree), or switch when the moon takes over
  if (d.dot(_lqLast) < 0.99999 || d.dot(_lqLast) < 0) _lqLast.copy(d);
  d.copy(_lqLast);
}
// how fast the clock runs at hour h (hours per real second): 1 game hour = 40 s by day at normal flow, night goes faster
const _rd = new THREE.Vector3();
export function todRateAt(h, flow) {
  if (fastNow()) return 0.75;
  sunDirAt(h, _rd);
  return (flow / 40) * (1 + 0.43 * (1 - smooth(-0.12, 0.02, _rd.y)));   // night lasts half as long as the day
}
function wrap24(d) { return d > 12 ? d - 24 : d < -12 ? d + 24 : d; }
/* ONLINE WORLD TIME (fix Dec 14, 2026): the host's clock is the only one.
   - host: tod runs on real time (performance.now), not the frame time the main loop caps at 0.05 s, so a slow,
     stuttering or hidden host tab never falls behind; a long gap is caught up in 1 s steps.
   - guests: follow the host's last sample predicted forward at the host's own rate (net.tw, set in applyWorld).
     Behind: speed up (up to 3x), or jump forward if far behind. Ahead: slow down, or stand still until the
     host catches up. Never step back, except when the host changes the time on purpose (todEpoch). */
function advanceTod(dt) {
  const flow = ui.cfgRef.current.timeFlow;
  if (online() && !isGuest() && dt > 0) {            // host: real elapsed time
    const t = performance.now() / 1000;
    if (envRealT && t > envRealT) dt = Math.min(t - envRealT, 3600);
    envRealT = t;
  } else if (!online()) envRealT = 0;
  const tw = isGuest() && !(net.todHold > performance.now() / 1000) ? net.tw : null;   // (my own change on its way: run free)
  if (!tw) {
    for (let left = dt; left > 0; left -= 1) { const s = Math.min(1, left); todRate = todRateAt(tod, flow); tod = (tod + s * todRate + 24) % 24; }
    return;
  }
  envRealT = 0;
  const nowR = performance.now() / 1000;
  const r = tw.rate;
  const target = (((tw.tod + r * Math.min(nowR - tw.rx, 30)) % 24) + 24) % 24;   // where the host is now
  const e = wrap24(target - tod);
  todRate = r;
  const away = nowR - followR > 0.5;                  // no frames for a while (tab hidden): nobody saw it, catch up at once
  followR = nowR;
  if ((e > 0 && away) || e > Math.max(0.4, r * 12) || e < -3) { tod = target; return; }   // far behind: jump forward
  const v = THREE.MathUtils.clamp(r + e * 0.8, 0, r * 3 + 0.002);     // ahead: slower, down to standing still
  tod = (tod + Math.min(v * dt, Math.max(0, e) + r * dt) + 24) % 24;   // and never overshoot past the host
}
export function updateEnvironment(dt) {
  advanceTod(dt);
  wet += ((rainOn ? 1 : 0) - wet) * Math.min(1, dt * 0.35);
  sunDirAt(tod, SUN_DIR);
  moonDir.copy(SUN_DIR).negate();
  const el = SUN_DIR.y;
  const dayF = smooth(-0.10, 0.30, el);
  const twi = Math.exp(-Math.pow((el - 0.03) / 0.13, 2)) * 0.85;
  nightF = 1 - smooth(-0.2, -0.02, el);
  lightsOn = Math.max(1 - smooth(-0.04, 0.14, el), wet * 0.7);

  const u = skyMat.uniforms;
  skyMix(u.zenith.value, SKY.zN, SKY.zD, SKY.zT, dayF, twi, SKY.rZ, wet * 0.85);
  skyMix(u.horizon.value, SKY.hN, SKY.hD, SKY.hT, dayF, twi, SKY.rH, wet * 0.85);
  u.below.value.copy(u.horizon.value).multiplyScalar(0.3);
  u.sunDir.value.copy(SUN_DIR);
  u.moonDir.value.copy(moonDir);
  u.sunCol.value.copy(SUN_LOW).lerp(SUN_HIGH, smooth(0.0, 0.45, el));
  u.sunVis.value = smooth(-0.08, 0.02, el) * (1 - 0.9 * wet);
  u.moonVis.value = nightF * (1 - 0.85 * wet);
  u.starAmt.value = nightF * (1 - wet);

  skyMix(scene.fog.color, SKY.fN, SKY.fD, SKY.fT, dayF, twi, SKY.rF, wet * 0.9);
  scene.fog.near = THREE.MathUtils.lerp(130, 50, wet);
  scene.fog.far = THREE.MathUtils.lerp(540, 240, wet);
  if (ACT_FOG.k > 0) {   // stage 23: a minigame's own fog (act-fog.js)
    const k = ACT_FOG.k;
    scene.fog.near = THREE.MathUtils.lerp(scene.fog.near, ACT_FOG.near, k); scene.fog.far = THREE.MathUtils.lerp(scene.fog.far, ACT_FOG.far, k);
    scene.fog.color.lerp(ACT_FOG.col, k);
  }

  // key light: the sun by day, the moon by night (both ~0 at the hand-over)
  if (el > -0.04) {
    lightDir.copy(SUN_DIR);
    clampLight(lightDir);
    sun.color.copy(u.sunCol.value);
    sun.intensity = smooth(-0.04, 0.12, el) * 1.2 * (1 - 0.65 * wet);
  } else {
    lightDir.copy(moonDir);
    clampLight(lightDir);
    sun.color.copy(MOON_COL);
    sun.intensity = (1 - smooth(-0.12, -0.04, el)) * 0.3 * (1 - 0.6 * wet);
  }
  hemi.intensity = THREE.MathUtils.lerp(0.17, 0.48, dayF) + twi * 0.1;
  hemi.color.setHex(0x34407a).lerp(_ec.setHex(0x9ec2ff), dayF);
  hemi.groundColor.setHex(0x18141f).lerp(_ec.setHex(0x5a4a3a), dayF);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.3, 0.88, dayF) + twi * 0.22;
  // distant mountains are unlit silhouettes: shade them with the sky
  const mK = (0.18 + 0.82 * dayF) * (1 - 0.35 * wet) + twi * 0.12;
  for (const m of mountains.children) m.material.color.copy(m.userData.base).multiplyScalar(mK);

  // city lights
  wMat.color.setScalar(THREE.MathUtils.lerp(0.35, gfxFlags.hdr ? 2.1 : 1.75, Math.max(nightF, lightsOn * 0.6)));
  cityLights(Math.max(nightF, lightsOn * 0.6), gfxFlags.hdr);
  headMesh.material.color.setHex(0xffcf8a).multiplyScalar(THREE.MathUtils.lerp(0.5, 2.6, lightsOn) * (gfxFlags.hdr ? 1 + 0.5 * lightsOn : 1));
  headLampMat.color.setHex(0xfff1c9).multiplyScalar(gfxFlags.hdr ? 1 + 3 * lightsOn : 1);   // headlights bloom at night
  if (beacon) beacon.material.color.setHex(0xff2a2a).multiplyScalar(gfxFlags.hdr ? 4 : 1);
  poolMat.opacity = 0.42 * lightsOn * (1 + 0.5 * wet);   // wet tarmac glows more
  coneMat.opacity = THREE.MathUtils.lerp(0.035, 0.14, lightsOn);
  const lamps = session.mode === "foot" ? 0 : 1;
  for (const h of headRig) {
    const ok = car.lamps.some((m) => m.visible && Math.sign(m.position.x) === Math.sign(h.sx)) ? 1 : 0;
    h.spot.intensity = THREE.MathUtils.lerp(1.0, 2.6, lightsOn) * lamps * ok;
    h.cone.visible = lamps * ok > 0;
  }

  // wet roads go glossy and pick up the sky
  asphalt.material.roughness = THREE.MathUtils.lerp(1, 0.3, wet);
  asphalt.material.metalness = THREE.MathUtils.lerp(0, 0.35, wet);
  sideMat.roughness = THREE.MathUtils.lerp(0.95, 0.5, wet);
  rainLines.visible = wet > 0.02;
  rainMat.opacity = 0.38 * wet;
  if (rainLines.visible) updateRain(dt);

  // re-bake reflections once the sky has drifted enough
  envBakeT -= dt;
  if (envBakeT <= 0 && (Math.abs(tod - lastBakeTod) > 0.12 || Math.abs(wet - lastBakeWet) > 0.05)) {
    envBakeT = 1.5; lastBakeTod = tod; lastBakeWet = wet;
    rebakeEnv();
  }
  clockT -= dt;
  if (clockT <= 0 && ui.clockRef.current) {
    clockT = 0.25;
    const hh = Math.floor(tod), mm = Math.floor((tod % 1) * 60);
    ui.clockRef.current.textContent =
      (lightsOn > 0.5 && wet < 0.5 ? "☾ " : wet >= 0.5 ? "☂ " : "☀ ") +
      String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0") +
      (timeFast ? "  ▶▶" : "");
  }
}

export function init() {
  /* =====================================================================
     TIME OF DAY + WEATHER — one clock drives the sun/moon path, sky,
     fog, every light in the city and the reflections. Rain wets the
     roads (reflective, less grip) and fills the air with streaks.
     ===================================================================== */
  tod = 18.3, todErr = 0;
                  // hours 0..24 (starts at golden hour)
  timeFast = false;
  rainOn = false, wet = 0, lightsOn = 0, nightF = 0;
  SET = new THREE.Vector3(-0.62, 0, -0.72).normalize();
 // where the sun sets
  TILT = new THREE.Vector3(-SET.z, 0, SET.x);
            // arc leans off the zenith
  moonDir = new THREE.Vector3();
  lightDir = SUN_DIR.clone();
  Cc = (h) => new THREE.Color(h);
  SKY = {
    zN: Cc(0x03060f), zD: Cc(0x3d7fd0), zT: Cc(0x1c2450), rZ: Cc(0x4a5160),
    hN: Cc(0x0c1226), hD: Cc(0xb5d6ee), hT: Cc(0xff9a5c), rH: Cc(0x6c7382),
    fN: Cc(0x070914), fD: Cc(0x8fb0cc), fT: Cc(0x8a5f78), rF: Cc(0x5c6371),
  };
  SUN_LOW = Cc(0xff9d5c), SUN_HIGH = Cc(0xfff3e2), MOON_COL = Cc(0x8ea6ff);
  _ec = new THREE.Color();
  smooth = (a, b, x) => {
    const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  // warm pools of light under every streetlamp (additive decals, faded in at dusk)
  poolTex = (() => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 128;
    const g = cv.getContext("2d");
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,214,160,1)");
    gr.addColorStop(0.4, "rgba(255,190,125,0.45)");
    gr.addColorStop(1, "rgba(255,170,100,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  })();
  poolMat = new THREE.MeshBasicMaterial({
    map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const PY = NEWMAP ? 0.075 : 0.045;   // new map: above its sidewalks and lot floors (up to 0.07)
  groundDecal(poolMat, PY);   // lies 0.045 m up: drawn above the ground layers under it (no flicker)
  poolMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), poolMat, lampPts.length);
  lampPts.forEach(([x, z, y = 0], i) => { _wm.makeTranslation(x, y + PY, z); poolMesh.setMatrixAt(i, _wm); });
  poolMesh.instanceMatrix.needsUpdate = true;
  poolMesh.frustumCulled = false;
  scene.add(poolMesh);
  // rain: streaks in a box that wraps around the camera (world-space, so driving through it reads)
  RAIN_N = 3200, RBOX = 32;
  rainPos = new Float32Array(RAIN_N * 6);
  drops = new Float32Array(RAIN_N * 3);
  for (let i = 0; i < RAIN_N; i++) {
    drops[i * 3] = rr(-RBOX, RBOX); drops[i * 3 + 1] = rr(0, 30); drops[i * 3 + 2] = rr(-RBOX, RBOX);
  }
  rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage));
  rainMat = new THREE.LineBasicMaterial({ color: 0xaabbd6, transparent: true, opacity: 0, depthWrite: false });
  rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  scene.add(rainLines);
  wrap = (v, c) => c + ((((v - c + RBOX) % (2 * RBOX)) + 2 * RBOX) % (2 * RBOX)) - RBOX;
  envBakeT = 0, lastBakeTod = -99, lastBakeWet = -1, clockT = 0;
  _lq = new THREE.Vector3(), _lqLast = new THREE.Vector3(0, 1, 0);
}
