// ULTRA pipeline (bloom, god rays, SSAO...), shadows, character preview camera, renderFrame
import * as THREE from "three";
import { ui } from "./ctx.js";
import { SUN_DIR, camera, gfxFlags, hemi, renderer, scene, skyMat, sun } from "./00-scene.js";
import { lookStudio, makeStudioSpot, updateStudioSpot } from "./look-studio.js";
import { updateGarageSpot } from "./garage-spot.js";
import { asphalt, nearColliders } from "./01-city-layout.js";
import { pMesh } from "./02-city-build.js";
import { lightsOn, nightF, set_lastBakeTod, smooth, wet } from "./03-time-weather.js";
import { boxMat, car, chromeMat, glassMat, reflectList } from "./04-vehicles.js";
import { appliedLook, applyLook, player, session, set_appliedLook } from "./05-player.js";
import { effLook } from "./look-override.js";
import { camState } from "./06-skids-input.js";
import { tBody, tGlass, tUp } from "./07-traffic.js";
import { camShake } from "./10-damage-explosions.js";
import { whiteDoorMat } from "./12-police.js";
import { flash } from "./14-law-loop.js";
import { cullBegin, cullEnd, cullScene, cullShadowOf } from "./draw-cull.js";
import { styleOpen } from "./17-garage-style.js";
import { mouseLocked, set_unlockQuiet } from "./18-combat-core.js";

// state owned by this file
export let caps, isGL2, mkDepth, probe, useMSAA, HF, gfx, rtOpts;
export let sceneRT, down, up, raysRT, ldrRT, aoRT, aoRT2, mkCube;
export let cubes, cubeR, cubeCam, sharedRefl, fsCam, fsScene, fsQuad, VS;
export let mkPass, prefilterMat, downMat, upMat, raysMat, aoMat, aoBlurMat, compositeMat;
export let fxaaMat, dbs, rtW, rtH, _vp, _prevVP, _sunP, _camF;
export let havePrev, gfxTime, previewT, blockedAt, previewOn, shadowMode, studioSpot;

// Not every GPU / browser can render to float targets or copy multisampled depth (some Macs,
// Safari). Actually try each setup on a tiny target and keep the best one that really works.
export function probeTargets() {
  if (!isGL2) return null;
  const VSP = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  let force = "";
  try { force = new URL(window.location.href).searchParams.get("gfx") || ""; } catch (e) { /* no URL */ }
  if (force === "classic") return null;                    // ?gfx=classic: skip post-processing entirely
  const floatOK = force !== "ldr" && (!!renderer.extensions.get("EXT_color_buffer_float") || !!renderer.extensions.get("EXT_color_buffer_half_float"));
  const msOK = (caps.maxSamples || 0) >= 4;
  const cands = [];
  if (floatOK && msOK) cands.push([THREE.HalfFloatType, true]);
  if (floatOK) cands.push([THREE.HalfFloatType, false]);
  if (msOK) cands.push([THREE.UnsignedByteType, true]);
  cands.push([THREE.UnsignedByteType, false]);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const sc = new THREE.Scene();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
  plane.position.z = -1; sc.add(plane);   // ortho depth = 0.5
  const readM = new THREE.ShaderMaterial({ uniforms: { tD: { value: null }, tC: { value: null } }, vertexShader: VSP,
    fragmentShader: "uniform sampler2D tD, tC; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tD, vUv).x, texture2D(tC, vUv).r, 0.0, 1.0); }",
    depthTest: false, depthWrite: false });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), readM); q.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(q);
  const out = new THREE.WebGLRenderTarget(8, 8, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  let found = null;
  for (const [type, ms] of cands) {
    const o = { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, stencilBuffer: false };
    const rt = ms ? new THREE.WebGLMultisampleRenderTarget(8, 8, o) : new THREE.WebGLRenderTarget(8, 8, o);
    if (ms) rt.samples = 4;
    rt.depthTexture = mkDepth();
    let ok = false;
    try {
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(sc, cam);
      readM.uniforms.tD.value = rt.depthTexture; readM.uniforms.tC.value = rt.texture;
      renderer.setRenderTarget(out); renderer.clear(); renderer.render(qs, cam);
      const px = new Uint8Array(8 * 8 * 4);
      renderer.readRenderTargetPixels(out, 0, 0, 8, 8, px);
      const k = (4 * 8 + 4) * 4;
      ok = px[k] > 90 && px[k] < 170 && px[k + 1] > 200;
    } catch (e) { ok = false; }
    renderer.setRenderTarget(null);
    rt.depthTexture.dispose(); rt.dispose();
    if (ok) { found = { type, msaa: ms }; break; }
  }
  renderer.toneMapping = tm;
  out.dispose(); plane.geometry.dispose(); plane.material.dispose(); q.geometry.dispose(); readM.dispose();
  return found;
}
export function applyRefl(m) {
  const want = gfx.reflOn ? cubes[cubeR].texture : null;
  if (m.envMap === want) return;
  const prog = !!m.envMap !== !!want;
  m.envMap = want;
  if (prog) m.needsUpdate = true;   // switching between two cube textures needs no recompile
}
export function pass(mat, target) {
  fsQuad.material = mat;
  renderer.setRenderTarget(target);
  renderer.render(fsScene, fsCam);
}
export function sizeTargets() {
  if (!gfx.supported) return;
  renderer.getDrawingBufferSize(dbs);
  // cap the HDR chain at ~1440p worth of pixels (retina screens upscale from there)
  gfx.maxScale = Math.min(1, Math.sqrt(3.7e6 / Math.max(1, dbs.x * dbs.y)));
  gfx.scale = Math.min(gfx.scale, gfx.maxScale);
  const W = Math.max(8, Math.round(dbs.x * gfx.scale)), H = Math.max(8, Math.round(dbs.y * gfx.scale));
  if (W === rtW && H === rtH) return;
  rtW = W; rtH = H;
  sceneRT.setSize(W, H);
  let w = W, h = H;
  for (let i = 0; i < 5; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); down[i].setSize(w, h); if (i < 4) up[i].setSize(w, h); }
  raysRT.setSize(Math.max(1, W >> 1), Math.max(1, H >> 1));
  aoRT.setSize(Math.max(1, W >> 1), Math.max(1, H >> 1));
  aoRT2.setSize(Math.max(1, W >> 1), Math.max(1, H >> 1));
  if (ldrRT) ldrRT.setSize(W, H);
}
export function setUltra(on) {
  gfx.ultra = on && gfx.supported;
  gfx.hdr = gfx.ultra && gfx.floatRT;
  gfxFlags.hdr = gfx.hdr;
  gfx.reflOn = gfx.ultra;
  renderer.toneMapping = gfx.hdr ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  skyMat.uniforms.linOut.value = gfx.ultra ? 1 : 0;
  for (const m of sharedRefl) applyRefl(m);
  for (const m of reflectList) applyRefl(m);
  set_lastBakeTod(-99);   // re-bake the sky env
  gfx.lastT = 0; resetBudget(gfx);
  if (gfx.ultra) sizeTargets();
}
// turning the preview by hand: drag with the mouse anywhere outside the panel. The camera never turns by itself
// (owner, Dec 15: "stop the unnecessary spin of the camera in sweeny jeans"); it stays where you left it
const PREVIEW = { auto: 0, yaw: 0, held: false, lastT: -1e9, focus: "full", f: null };
// where the camera looks while you dress (the clothing menu sets it: head for hair and hats, feet for shoes...):
// [distance, camera height, look height, fov, turn round you]; it glides between them
export const PREVIEW_FOCUS = { full: [3.6, 1.45, 1.02, 42, 0], head: [1.25, 1.66, 1.58, 34, 0], torso: [2.2, 1.42, 1.15, 40, 0],
  legs: [2.4, 0.95, 0.62, 40, 0], feet: [1.55, 0.5, 0.14, 38, 0], back: [2.4, 1.42, 1.2, 40, Math.PI] };
export function setPreviewFocus(f) { PREVIEW.focus = PREVIEW_FOCUS[f] ? f : "full"; }
export function previewGrab(e, onClick) {
  if (!previewOn || e.button !== 0) { if (onClick) onClick(); return; }
  e.preventDefault && e.preventDefault();
  let x = e.clientX, moved = 0;
  PREVIEW.held = true;
  const move = (ev) => { const dx = ev.clientX - x; x = ev.clientX; moved += Math.abs(dx); previewTurn(dx); };
  const up = () => {
    window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
    PREVIEW.held = false; PREVIEW.lastT = performance.now();
    if (moved < 4 && onClick) onClick();   // a plain click keeps doing what it did (the menu's backdrop closes the menu)
  };
  window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
}
export function previewTurn(dx) { PREVIEW.yaw -= dx * 0.009; PREVIEW.lastT = performance.now(); }   // drag right: you turn to the right
export const previewState = PREVIEW;
export function previewCam(dt) {
  if (!previewOn) { previewOn = true; previewT = 0; PREVIEW.auto = 0; PREVIEW.yaw = 0; PREVIEW.held = false; PREVIEW.lastT = -1e9; PREVIEW.f = null; }
  previewT += dt;
  const want = PREVIEW_FOCUS[PREVIEW.focus] || PREVIEW_FOCUS.full;
  if (!PREVIEW.f) PREVIEW.f = want.slice();
  const kf = 1 - Math.exp(-7 * dt);
  for (let i = 0; i < 5; i++) PREVIEW.f[i] += (want[i] - PREVIEW.f[i]) * kf;
  const [dist, camY, lookY, fov, turn] = PREVIEW.f;
  const a = player.heading + PREVIEW.yaw + turn;   // in front of you, or where your drag put it
  const sx = Math.sin(a), sz = Math.cos(a);
  const rx = -sz, rz = sx, side = dist * 0.32;
  _camF.set(player.pos.x + sx * dist, player.pos.y + camY, player.pos.z + sz * dist);
  camState.pos.lerp(_camF, previewT < 0.6 ? 1 - Math.exp(-8 * dt) : 1);
  // look a little to the left of you so you stand in the open right half of the screen, beside the menu
  camState.look.set(player.pos.x + rx * side, player.pos.y + lookY, player.pos.z + rz * side);
  camera.position.copy(camState.pos);
  camera.lookAt(camState.look);
  camera.fov = fov; camera.updateProjectionMatrix();
}
export function applyShadows(m) {
  if (m === shadowMode) return;
  shadowMode = m;
  sun.castShadow = m !== "off";
  const sz = m === "high" ? 4096 : 2048;
  const R = m === "high" ? 110 : 80;   // high: sharper AND further
  const sc = sun.shadow.camera;
  if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.updateProjectionMatrix(); }
  if (sun.shadow.mapSize.x !== sz) {
    sun.shadow.mapSize.set(sz, sz);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }   // rebuilt at the new size
  }
}
// Alternate reflection capture under sustained load. Hysteresis avoids
// switching every other frame as soon as one cheaper frame completes.
export function renderBudget(state, dt) {
  state.frameMs += (1000 * dt - state.frameMs) * .06;
  if (state.frameMs > 23) state.limited = true;
  if (state.frameMs < 18) state.limited = false;
  state.skipReflection = state.limited && !state.skipReflection;
  return state.skipReflection;
}
// A parked vehicle or spare crowd rig may have hundreds of children.
// Hidden roots contribute to neither the shadow map nor the colour pass.
// Refresh a newly visible subtree in full before its very first draw.
export function updateVisibleRoots(world) {
  world.updateWorldMatrix(false, false);
  for (const root of world.children) if (root.visible) root.updateMatrixWorld(true);
}
const _dbs = new THREE.Vector2();
function drawWorld(view) {
  const auto = scene.autoUpdate;
  scene.autoUpdate = false;
  // screen-size culling (draw-cull.js): parts under a pixel or two on screen aren't drawn or shadowed
  const rt = renderer.getRenderTarget();
  cullShadowOf(sun); cullScene(scene);
  cullBegin(view, rt ? rt.height : renderer.getDrawingBufferSize(_dbs).y);
  try { renderer.render(scene, view); }
  finally { scene.autoUpdate = auto; cullEnd(); }
}
// Auto mode can shed extra passes after sustained load. Keep the main
// scene, shadows and HUD current even on a slow GPU. Hysteresis prevents
// changing quality every time a single frame spikes.
function resetBudget(state) {
  state.slowT = state.fastT = state.loadTime = state.bloomTime = 0;
  state.ema = state.frameMs = 16;
  state.economy = state.coarseBloom = state.limited = state.skipReflection = false;
}
export function autoBudget(state, ms) {
  if (state.lockScale) {
    resetBudget(state);
    return;
  }
  const slow = state.ema > 28, fast = state.ema < 19;
  if (state.economy ? fast : slow) state.loadTime = (state.loadTime || 0) + ms;
  else state.loadTime = 0;
  if (state.loadTime >= (state.economy ? 4500 : 1250)) {
    state.economy = !state.economy;
    state.loadTime = 0;
  }
  // Only simplify glow if lower resolution and reduced AO haven't helped.
  // Recover it ahead of AO so the two quality jumps happen separately.
  if (!state.economy) {
    state.coarseBloom = false;
    state.bloomTime = 0;
  } else {
    const change = state.coarseBloom ? state.ema < 22 : state.ema > 32;
    state.bloomTime = change ? (state.bloomTime || 0) + ms : 0;
    if (state.bloomTime >= (state.coarseBloom ? 3000 : 1700)) {
      state.coarseBloom = !state.coarseBloom;
      state.bloomTime = 0;
    }
  }
}
export function renderBloom(sT, width, height, bloomStart, draw = pass) {
  // Reuse the smaller targets. Skip both largest passes under load.
  prefilterMat.uniforms.tSrc.value = sT;
  prefilterMat.uniforms.uTexel.value.set(1 / width, 1 / height);
  draw(prefilterMat, down[bloomStart]);
  for (let i = bloomStart + 1; i < 5; i++) {
    downMat.uniforms.tSrc.value = down[i - 1].texture;
    downMat.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
    draw(downMat, down[i]);
  }
  for (let i = 3; i >= bloomStart; i--) {
    const src = i === 3 ? down[4] : up[i + 1];
    upMat.uniforms.tSrc.value = src.texture;
    upMat.uniforms.tAdd.value = down[i].texture;
    upMat.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
    draw(upMat, up[i]);
  }
  return up[bloomStart].texture;
}

export function renderFrame(dt) {
  gfxTime += dt;
  // settings from the pause menu
  const S = ui.cfgRef.current;
  if (!S.mouseCam && mouseLocked) { set_unlockQuiet(true); document.exitPointerLock(); }
  { const LL = effLook(ui.lookRef.current); if (LL !== appliedLook) { set_appliedLook(LL); applyLook(player.rig, appliedLook); } }   // stage 24: an activity's outfit on top
  if ((ui.menuTabRef.current === "character" || styleOpen) && session.mode === "foot") previewCam(dt); else previewOn = false;
  if (!studioSpot) studioSpot = makeStudioSpot(scene);   // SWEENEY JEANS spotlight (off until you change your look there)
  updateStudioSpot(studioSpot, previewOn && styleOpen, player.pos, camera.position, dt);
  updateGarageSpot(scene, session.mode === "garage", car.pos, camera.position, dt);   // Ayan Autos spotlight on your car (R18)
  lookStudio(player.rig, previewOn, { hemi, sun, exposure: renderer.toneMappingExposure, spot: studioSpot });   // fitting-room light while you change your look
  const wantUltra = S.quality === "ultra" && gfx.supported;
  if (wantUltra !== gfx.ultra) setUltra(wantUltra);
  applyShadows(S.shadows);
  // Moving cars (including interpolated peers) need a fresh depth map at
  // their rendered position every frame. Only the reflection probe can lag.
  const skipReflection = gfx.ultra && S.resScale === "auto" && renderBudget(gfx, dt);
  gfx.reflOn = gfx.ultra && S.refl;
  for (const m of sharedRefl) applyRefl(m);
  for (const m of reflectList) applyRefl(m);
  // Do this before hiding the player and their car for the reflection probe.
  if (scene.autoUpdate) updateVisibleRoots(scene);
  if (!gfx.ultra) {
    renderer.setRenderTarget(null);
    renderer.shadowMap.needsUpdate = true;
    drawWorld(camera);
    havePrev = false;
    return;
  }
  if (S.resScale !== gfx.resMode) {   // fixed or auto resolution
    resetBudget(gfx);
    gfx.resMode = S.resScale;
    gfx.lockScale = S.resScale !== "auto";
    gfx.scale = gfx.lockScale ? S.resScale : gfx.maxScale;
    sizeTargets();
  }
  // dynamic resolution: drop when frames run long, recover when there's headroom
  const now = performance.now();
  const ms = Math.min(100, gfx.lastT ? now - gfx.lastT : 16);   // real frame time (dt is clamped)
  gfx.lastT = now;
  gfx.ema += (ms - gfx.ema) * 0.05;
  autoBudget(gfx, ms);
  if (!gfx.lockScale) {
    const s = ms / 1000;
    if (gfx.ema > 21) { gfx.slowT += s; gfx.fastT = 0; } else if (gfx.ema < 17.5) { gfx.fastT += s; gfx.slowT = 0; } else { gfx.slowT = 0; gfx.fastT = 0; }
    if (gfx.slowT > (gfx.ema > 28 ? .85 : 2) && gfx.scale > 0.55) { gfx.scale = Math.max(0.55, gfx.scale - 0.1); gfx.slowT = 0; sizeTargets(); }
    if (gfx.fastT > 5 && gfx.scale < gfx.maxScale) { gfx.scale = Math.min(gfx.maxScale, gfx.scale + 0.1); gfx.fastT = 0; sizeTargets(); }
  }
  const focusV = session.mode === "foot" ? null : car;
  // one face of the reflection cube, centred on you (your own car hidden so it doesn't reflect itself)
  // In economy mode spread a cube refresh across 24 frames instead of 12.
  if (!skipReflection) gfx.probeTurn = !gfx.probeTurn;
  const reflect = gfx.reflOn && !skipReflection && (!gfx.economy || gfx.probeTurn);
  if (reflect) {
    const fp = session.mode === "foot" ? player.pos : car.pos;
    cubeCam.position.set(fp.x, fp.y + 1.1, fp.z);
    cubeCam.updateMatrixWorld(true);
    if (focusV) focusV.group.visible = false;
    const pv = player.rig.g.visible;
    player.rig.g.visible = false;
    const W = cubes[1 - cubeR];
    W.texture.generateMipmaps = gfx.face === 5;   // build mips once all six faces are fresh
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(W, gfx.face);
    drawWorld(cubeCam.children[gfx.face]);
    W.texture.generateMipmaps = true;
    if (focusV) focusV.group.visible = true;
    player.rig.g.visible = pv;
    gfx.face = (gfx.face + 1) % 6;
    if (gfx.face === 0) {   // swap: the freshly finished cube becomes the one everything reflects
      cubeR = 1 - cubeR;
      for (const m of sharedRefl) applyRefl(m);
      for (const m of reflectList) applyRefl(m);
    }
  }
  // main HDR scene
  renderer.shadowMap.needsUpdate = true;
  renderer.setRenderTarget(sceneRT);
  drawWorld(camera);
  const sT = sceneRT.texture, dT = sceneRT.depthTexture;
  // AO
  const A = aoMat.uniforms;
  A.tDepth.value = dT;
  A.uTexel.value.set(1 / aoRT.width, 1 / aoRT.height);
  const th = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  A.uTanH.value.set(th * camera.aspect, th);
  A.uNear.value = camera.near; A.uFar.value = camera.far;
  A.uProjScale.value = 0.5 / th;   // metres at 1 m distance -> uv
  const useAO = S.ao && !gfx.economy;
  if (useAO) {
    pass(aoMat, aoRT);
    const B = aoBlurMat.uniforms;
    B.tDepth.value = dT; B.uNear.value = camera.near; B.uFar.value = camera.far;
    B.tAO.value = aoRT.texture; B.uDir.value.set(1.5 / aoRT.width, 0); pass(aoBlurMat, aoRT2);
    B.tAO.value = aoRT2.texture; B.uDir.value.set(0, 1.5 / aoRT.height); pass(aoBlurMat, aoRT);
  }
  const bloomStart = gfx.coarseBloom ? 1 : 0;
  const glow = S.bloom ? renderBloom(sT, rtW, rtH, bloomStart) : up[0].texture;
  // sun on screen? (drives god rays + lens flare)
  const U = compositeMat.uniforms;
  _sunP.copy(SUN_DIR).multiplyScalar(600).add(camera.position).project(camera);
  camera.getWorldDirection(_camF);
  const facing = THREE.MathUtils.clamp((_camF.dot(SUN_DIR) - 0.25) / 0.5, 0, 1);
  const sunVis = skyMat.uniforms.sunVis.value * (1 - wet);
  const sunUV = U.uSun.value.set(_sunP.x * 0.5 + 0.5, _sunP.y * 0.5 + 0.5);
  const onScr = sunUV.x > -0.3 && sunUV.x < 1.3 && sunUV.y > -0.3 && sunUV.y < 1.3 && _camF.dot(SUN_DIR) > 0;
  const low = 1 - smooth(0.04, 0.55, SUN_DIR.y);
  U.uRaysK.value = S.sunFx && !gfx.economy && onScr ? sunVis * facing * (0.2 + 0.6 * low) : 0;
  U.uFlareK.value = S.sunFx && onScr && sunUV.x > 0 && sunUV.x < 1 && sunUV.y > 0 && sunUV.y < 1 ? sunVis * facing : 0;
  U.uSunCol.value.copy(skyMat.uniforms.sunCol.value);
  if (U.uRaysK.value > 0.01) {
    raysMat.uniforms.tSrc.value = sT;
    raysMat.uniforms.tDepth.value = dT;
    raysMat.uniforms.uSun.value.copy(sunUV);
    raysMat.uniforms.uAspect.value = rtW / rtH;
    pass(raysMat, raysRT);
  } else if (gfx.raysDirty !== false) {
    renderer.setRenderTarget(raysRT); renderer.setClearColor(0x000000, 1); renderer.clear(true, false, false);
    gfx.raysDirty = false;
  }
  if (U.uRaysK.value > 0.01) gfx.raysDirty = true;
  // camera motion blur: how far did the view move this frame?
  camera.updateMatrixWorld();
  _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  U.uInvVP.value.copy(_vp).invert();
  U.uPrevVP.value.copy(havePrev ? _prevVP : _vp);
  const spd = session.mode === "drive" ? car.vel.length() : 0;
  U.uMB.value = havePrev && S.motionBlur ? smooth(8, 30, spd) * 0.6 * (1 - Math.min(1, camShake * 6)) : 0;
  U.uMaskNear.value = session.mode === "drive" ? camera.position.distanceTo(car.pos) + car.halfL + 0.8 : 3;
  U.uCA.value = S.speedFx ? smooth(20, 45, spd) * (car.boosting ? 0.012 : 0.006) : 0;
  U.uCamPos.value.copy(camera.position);
  U.uExposure.value = renderer.toneMappingExposure;
  // The upsampler sums one sample per level, so compensate for the missing level.
  const gain = bloomStart ? 5 / 4 : 1;
  U.uBloomK.value = S.bloom ? (0.32 + 0.3 * lightsOn + 0.18 * wet) * gain / 4 : 0;
  U.uFilm.value = S.film ? 1 : 0;
  U.uLDR.value = gfx.hdr ? 0 : 1;
  prefilterMat.uniforms.uThresh.value = gfx.hdr ? 2.0 : 0.82;
  prefilterMat.uniforms.uKnee.value = gfx.hdr ? 0.6 : 0.12;
  U.uTime.value = gfxTime;
  U.uAspect.value = rtW / rtH;
  U.uNight.value = nightF;
  U.tAO.value = aoRT.texture; U.uAOTexel.value.set(1 / aoRT.width, 1 / aoRT.height);
  U.uAOK.value = useAO ? 0.9 : 0;
  U.tScene.value = sT; U.tDepth.value = dT; U.tBloom.value = glow; U.tRays.value = raysRT.texture;
  if (ldrRT) {
    pass(compositeMat, ldrRT);
    fxaaMat.uniforms.tSrc.value = ldrRT.texture;
    fxaaMat.uniforms.uRes.value.set(rtW, rtH);
    pass(fxaaMat, null);
  } else pass(compositeMat, null);
  _prevVP.copy(_vp);
  havePrev = true;
}
export function toggleGraphics() {
  if (!gfx.supported) { flash("ULTRA NEEDS WEBGL2 — UPDATE YOUR BROWSER", "#ffb08a", 1.8); return; }
  const next = ui.cfgRef.current.quality === "ultra" ? "classic" : "ultra";
  ui.setCfg((c) => ({ ...c, quality: next }));
  flash(next === "ultra" ? "GRAPHICS · ULTRA" : "GRAPHICS · CLASSIC", next === "ultra" ? "#9fe8ff" : "#ffe9c9", 1.6);
}

export function init() {
  /* =====================================================================
     GRAPHICS PIPELINE ("ULTRA") — hand-built for r128 (core only, no
     examples/jsm): the scene renders in HDR into a 4x-MSAA float target
     with a depth texture, then:
       bloom (dual-filter mip chain on true HDR highlights)
       god rays (depth-masked radial blur from the sun)
       camera motion blur (depth reprojection, your own car masked out)
       lens flare (ghosts + streak, occlusion-tested against depth)
       ACES tone map, colour grade, vignette, grain, FXAA fallback
     Plus a live cube camera around you so paint, glass and wet roads
     reflect the actual city. G toggles ULTRA / CLASSIC; resolution
     scales itself to hold frame rate.
     ===================================================================== */
  caps = renderer.capabilities;
  isGL2 = caps.isWebGL2;
  mkDepth = () => {
    const d = new THREE.DepthTexture(4, 4);
    d.type = THREE.UnsignedIntType;   // DEPTH24 on both sides of the MSAA depth blit
    return d;
  };
  probe = probeTargets();
  useMSAA = !!(probe && probe.msaa);
  HF = probe ? probe.type : THREE.HalfFloatType;
 // HalfFloat = true HDR; UnsignedByte = LDR fallback
  gfx = {
    supported: !!probe,
    ultra: !!probe,
    scale: 1, maxScale: 1, ema: 16, slowT: 0, fastT: 0, lockScale: false,
    frameMs: 16, limited: false, skipReflection: false,
    face: 0, reflOn: false, hdr: false, floatRT: !!probe && probe.type === THREE.HalfFloatType,
  };
  gfx.hdr = gfx.ultra && gfx.floatRT;
  renderer.shadowMap.autoUpdate = false;
 // re-rendered once per frame, not once per pass

  rtOpts = { type: HF, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  sceneRT = null;
  down = [], up = [];
  raysRT = null, ldrRT = null, aoRT = null, aoRT2 = null;
  if (gfx.supported) {
    const o = { type: HF, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false };
    sceneRT = useMSAA ? new THREE.WebGLMultisampleRenderTarget(4, 4, o) : new THREE.WebGLRenderTarget(4, 4, o);
    if (useMSAA) sceneRT.samples = 4;
    sceneRT.depthTexture = mkDepth();
    for (let i = 0; i < 5; i++) down.push(new THREE.WebGLRenderTarget(4, 4, rtOpts));
    for (let i = 0; i < 4; i++) up.push(new THREE.WebGLRenderTarget(4, 4, rtOpts));
    raysRT = new THREE.WebGLRenderTarget(4, 4, rtOpts);
    aoRT = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    aoRT2 = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    if (!useMSAA) ldrRT = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  }
  // ---- live reflections: one cube face per frame around you. Two cubes: the
  // finished one is what materials read while the other is being filled, so
  // nothing samples the texture it is drawn into.
  mkCube = () => new THREE.WebGLCubeRenderTarget(128, {
    type: HF, format: THREE.RGBAFormat, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  cubes = gfx.supported ? [mkCube(), mkCube()] : null;
  cubeR = 0;
 // index of the cube being read
  cubeCam = cubes ? new THREE.CubeCamera(0.6, 900, cubes[1]) : null;
  if (cubeCam) scene.add(cubeCam);
  sharedRefl = [glassMat, whiteDoorMat, boxMat, chromeMat, tBody.material, tUp.material, tGlass.material, pMesh.material, asphalt.material];
  // ---- full-screen passes
  fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  fsScene = new THREE.Scene();
  fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  fsQuad.frustumCulled = false;
  fsScene.add(fsQuad);
  VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  mkPass = (frag, uniforms) => new THREE.ShaderMaterial({
    uniforms, vertexShader: VS, fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false,
  });
  // bright-pass with a soft knee and Karis averaging (keeps single hot pixels from flickering)
  prefilterMat = mkPass(`
      uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh, uKnee; varying vec2 vUv;
      vec3 k(vec3 c){ return c / (1.0 + max(c.r, max(c.g, c.b))); }
      void main(){
        vec3 a = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
        vec3 b = texture2D(tSrc, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
        vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
        vec3 d = texture2D(tSrc, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
        vec3 ka = k(a), kb = k(b), kc = k(c), kd = k(d);
        float wa = 1.0 / (1.0 + max(a.r, max(a.g, a.b))), wb = 1.0 / (1.0 + max(b.r, max(b.g, b.b)));
        float wc = 1.0 / (1.0 + max(c.r, max(c.g, c.b))), wd = 1.0 / (1.0 + max(d.r, max(d.g, d.b)));
        vec3 col = min((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd), vec3(60.0));
        float br = max(col.r, max(col.g, col.b));
        float soft = clamp(br - uThresh + uKnee, 0.0, 2.0 * uKnee);
        soft = soft * soft / (4.0 * uKnee + 1e-4);
        float w = max(soft, br - uThresh) / max(br, 1e-4);
        gl_FragColor = vec4(col * w, 1.0);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 2.0 }, uKnee: { value: 0.6 } });
  downMat = mkPass(`
      uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
        s += texture2D(tSrc, vUv - uTexel).rgb + texture2D(tSrc, vUv + uTexel).rgb;
        s += texture2D(tSrc, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tSrc, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
        gl_FragColor = vec4(s / 8.0, 1.0);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  upMat = mkPass(`
      uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec2 t = uTexel;
        vec3 s = texture2D(tSrc, vUv + vec2(-2.0 * t.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(2.0 * t.x, 0.0)).rgb;
        s += texture2D(tSrc, vUv + vec2(0.0, 2.0 * t.y)).rgb + texture2D(tSrc, vUv + vec2(0.0, -2.0 * t.y)).rgb;
        s += (texture2D(tSrc, vUv + vec2(-t.x, t.y)).rgb + texture2D(tSrc, vUv + vec2(t.x, t.y)).rgb
            + texture2D(tSrc, vUv + vec2(t.x, -t.y)).rgb + texture2D(tSrc, vUv + vec2(-t.x, -t.y)).rgb) * 2.0;
        gl_FragColor = vec4(s / 12.0 + texture2D(tAdd, vUv).rgb, 1.0);
      }`, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } });
  // god rays: march from each pixel toward the sun, accumulating unoccluded sky
  raysMat = mkPass(`
      uniform sampler2D tSrc, tDepth; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
      void main(){
        const int N = 40;
        vec2 dlt = (vUv - uSun) * (0.92 / float(N));
        vec2 uv = vUv; float illum = 1.0; vec3 acc = vec3(0.0);
        for (int i = 0; i < N; i++) {
          uv -= dlt;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
          float sky = step(0.99999, texture2D(tDepth, uv).x);
          acc += min(texture2D(tSrc, uv).rgb, vec3(4.0)) * sky * illum;
          illum *= 0.955;
        }
        vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
        gl_FragColor = vec4(acc / float(N) * exp(-length(d) * 1.6), 1.0);
      }`, { tSrc: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } });
  // ambient occlusion (depth-only SAO, half res): contact shadow where walls meet
  // the street, under cars, in doorways and corners
  aoMat = mkPass(`
      uniform sampler2D tDepth; uniform vec2 uTexel, uTanH; uniform float uNear, uFar, uRadius, uProjScale;
      varying vec2 vUv;
      float viewZ(float d){ return (uNear * uFar) / ((uFar - uNear) * d - uFar); }
      vec3 viewPos(vec2 uv){ float z = viewZ(texture2D(tDepth, uv).x); return vec3((uv * 2.0 - 1.0) * uTanH * -z, z); }
      void main(){
        float d = texture2D(tDepth, vUv).x;
        if (d > 0.99999) { gl_FragColor = vec4(1.0); return; }
        vec3 P = viewPos(vUv);
        vec3 px = viewPos(vUv + vec2(uTexel.x, 0.0)), nx = viewPos(vUv - vec2(uTexel.x, 0.0));
        vec3 py = viewPos(vUv + vec2(0.0, uTexel.y)), ny = viewPos(vUv - vec2(0.0, uTexel.y));
        vec3 dx = abs(px.z - P.z) < abs(P.z - nx.z) ? px - P : P - nx;   // pick the flatter side: no halos at silhouettes
        vec3 dy = abs(py.z - P.z) < abs(P.z - ny.z) ? py - P : P - ny;
        vec3 N = normalize(cross(dx, dy));
        float dist = -P.z;
        float rPx = uRadius * uProjScale / dist;                    // radius in uv
        float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
        float ao = 0.0; float R2 = uRadius * uRadius;
        for (int i = 0; i < 12; i++) {
          float t = (float(i) + 0.5) / 12.0;
          float a = ang + t * 6.2831853 * 3.0;                       // 3-turn spiral
          vec2 o = vec2(cos(a), sin(a)) * rPx * t;
          vec3 Q = viewPos(vUv + o * vec2(uTexel.x / uTexel.y, 1.0));   // uv-y units -> aspect-correct
          vec3 v = Q - P;
          float vv = dot(v, v), vn = dot(v, N);
          float f = max(R2 - vv, 0.0);
          ao += f * f * f * max((vn - 0.04 - 0.002 * dist) / (vv + 0.01), 0.0);
        }
        ao = max(0.0, 1.0 - ao * 2.2 / (R2 * R2 * R2 * 12.0));
        ao = mix(ao, 1.0, smoothstep(60.0, 140.0, dist));           // fade out with distance
        gl_FragColor = vec4(vec3(ao), 1.0);
      }`, {
    tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uTanH: { value: new THREE.Vector2() },
    uNear: { value: 0.1 }, uFar: { value: 1800 }, uRadius: { value: 1.4 }, uProjScale: { value: 1 },
  });
  aoBlurMat = mkPass(`
      uniform sampler2D tAO, tDepth; uniform vec2 uDir; uniform float uNear, uFar; varying vec2 vUv;
      float lin(float d){ return (uNear * uFar) / (uFar - d * (uFar - uNear)); }
      void main(){
        float z0 = lin(texture2D(tDepth, vUv).x);
        float sum = 0.0, wsum = 0.0;
        for (int i = -4; i <= 4; i++) {
          vec2 uv = vUv + uDir * float(i);
          float z = lin(texture2D(tDepth, uv).x);
          float w = exp(-float(i * i) / 8.0) * (1.0 / (1.0 + abs(z - z0) * 4.0 / max(z0, 1.0)));
          sum += texture2D(tAO, uv).r * w; wsum += w;
        }
        gl_FragColor = vec4(vec3(sum / wsum), 1.0);
      }`, { tAO: { value: null }, tDepth: { value: null }, uDir: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 1800 } });
  compositeMat = mkPass(`
      uniform sampler2D tScene, tDepth, tBloom, tRays, tAO; uniform vec2 uAOTexel; uniform float uAOK;
      uniform mat4 uInvVP, uPrevVP; uniform vec3 uCamPos;
      uniform float uMB, uMaskNear, uExposure, uBloomK, uRaysK, uFlareK, uTime, uAspect, uCA, uNight, uFinal, uFilm, uLDR;
      uniform vec2 uSun; uniform vec3 uSunCol;
      varying vec2 vUv;
      vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
      vec3 aces(vec3 c){
        const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
        const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
        c *= uExposure / 0.6;
        return clamp(O * RRTAndODTFit(I * c), 0.0, 1.0);
      }
      vec3 toSRGB(vec3 v){ return mix(pow(v, vec3(0.41666)) * 1.055 - vec3(0.055), v * 12.92, vec3(lessThanEqual(v, vec3(0.0031308)))); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 3.1) * 43758.5453); }
      float disc(vec2 uv, vec2 c, float r, float soft){ return 1.0 - smoothstep(r * (1.0 - soft), r, length((uv - c) * vec2(uAspect, 1.0))); }
      void main(){
        float dc = texture2D(tDepth, vUv).x;
        float skyW = step(0.99999, dc);
        vec3 col;
        // ---- camera motion blur (depth reprojection; near pixels — your car — stay sharp)
        if (uMB > 0.001) {
          vec4 wp = uInvVP * vec4(vUv * 2.0 - 1.0, min(dc, 0.9999995) * 2.0 - 1.0, 1.0);
          wp /= wp.w;
          vec4 pc = uPrevVP * wp;
          vec2 prevUv = pc.xy / pc.w * 0.5 + 0.5;
          vec2 vel = (vUv - prevUv) * uMB;
          vel *= smoothstep(uMaskNear, uMaskNear + 7.0, distance(wp.xyz, uCamPos));
          float vl = length(vel);
          if (vl > 0.045) vel *= 0.045 / vl;
          col = vec3(0.0);
          for (int i = 0; i < 10; i++) {
            float t = float(i) / 9.0 - 0.5;
            col += texture2D(tScene, vUv + vel * t).rgb;
          }
          col /= 10.0;
        } else col = texture2D(tScene, vUv).rgb;
        // ---- ambient occlusion (4 bilinear taps = soft 4x4 blur of the half-res buffer)
        if (uAOK > 0.0 && skyW < 0.5) {
          float ao = texture2D(tAO, vUv + uAOTexel * vec2(-1.0, -1.0)).r + texture2D(tAO, vUv + uAOTexel * vec2(1.0, -1.0)).r
                   + texture2D(tAO, vUv + uAOTexel * vec2(-1.0, 1.0)).r + texture2D(tAO, vUv + uAOTexel * vec2(1.0, 1.0)).r;
          col *= mix(1.0, ao * 0.25, uAOK);
        }
        // ---- speed chromatic fringe at the edges
        if (uCA > 0.0005) {
          vec2 off = (vUv - 0.5) * uCA;
          col.r = mix(col.r, texture2D(tScene, vUv + off).r, 0.85);
          col.b = mix(col.b, texture2D(tScene, vUv - off).b, 0.85);
        }
        // ---- glow: bloom + god rays + lens flare (all HDR)
        vec3 glow = texture2D(tBloom, vUv).rgb * uBloomK + texture2D(tRays, vUv).rgb * uRaysK * uSunCol;
        if (uFlareK > 0.001) {
          // occlusion: is the sun's own pixel clear sky?
          float vis = 0.0;
          for (int i = 0; i < 9; i++) {
            vec2 o = vec2(float(i - 3 * (i / 3)) - 1.0, float(i / 3) - 1.0) * 0.006;
            vis += step(0.99999, texture2D(tDepth, uSun + o).x);
          }
          vis /= 9.0;
          float k = uFlareK * vis;
          if (k > 0.001) {
            vec2 axis = vec2(0.5) - uSun;
            vec3 f = vec3(0.0);
            f += disc(vUv, uSun + axis * 0.42, 0.035, 0.6) * vec3(0.55, 0.85, 1.0) * 0.35;
            f += disc(vUv, uSun + axis * 0.70, 0.075, 0.25) * vec3(1.0, 0.6, 0.3) * 0.16;
            f += disc(vUv, uSun + axis * 1.05, 0.022, 0.5) * vec3(0.6, 1.0, 0.6) * 0.4;
            f += disc(vUv, uSun + axis * 1.35, 0.12, 0.15) * vec3(0.5, 0.6, 1.0) * 0.09;
            f += disc(vUv, uSun + axis * 1.75, 0.05, 0.5) * vec3(1.0, 0.45, 0.7) * 0.18;
            f += disc(vUv, uSun + axis * 2.1, 0.17, 0.08) * vec3(0.9, 0.8, 0.6) * 0.05;
            vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
            f += uSunCol * exp(-abs(d.y) * 90.0) * exp(-abs(d.x) * 2.2) * 0.55;         // anamorphic streak
            float r = length(d);
            f += uSunCol * smoothstep(0.03, 0.0, abs(r - 0.24)) * 0.06;                 // halo ring
            glow += f * k;
          }
        }
        // ---- tone map: geometry through ACES; the sky shader already outputs display-referred colour
        vec3 geo = uLDR > 0.5 ? col + (1.0 - exp(-glow * 1.4)) : aces(col + glow);   // LDR fallback: already tone-mapped
        vec3 mapped = mix(geo, col + (1.0 - exp(-glow * 1.4)), skyW);
        // ---- grade: a touch of contrast + saturation, cooler shadows at night
        float l = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
        mapped = mix(vec3(l), mapped, 1.12);
        mapped = mix(mapped, mapped * vec3(0.92, 0.97, 1.1), uNight * (1.0 - smoothstep(0.0, 0.4, l)) * 0.6);
        mapped = max(mapped, 0.0);
        vec3 c = toSRGB(clamp(mapped, 0.0, 1.0));
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);                                      // gentle S-curve
        vec2 vd = vUv - 0.5;
        c *= 1.0 - dot(vd, vd) * 0.55 * uFilm;                                           // vignette
        c += (hash(vUv * 731.0) - 0.5) * 0.008 * uFilm;                                  // film grain (subtle)
        gl_FragColor = vec4(c, 1.0);
      }`, {
    tScene: { value: null }, tDepth: { value: null }, tBloom: { value: null }, tRays: { value: null },
    tAO: { value: null }, uAOTexel: { value: new THREE.Vector2() }, uAOK: { value: 1 },
    uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
    uMB: { value: 0 }, uMaskNear: { value: 10 }, uExposure: { value: 1 }, uBloomK: { value: 0.8 }, uRaysK: { value: 0 },
    uFlareK: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uCA: { value: 0 }, uNight: { value: 0 }, uFinal: { value: 1 }, uFilm: { value: 1 }, uLDR: { value: 0 },
    uSun: { value: new THREE.Vector2(-9, -9) }, uSunCol: { value: new THREE.Color(1, 0.85, 0.65) },
  });
  fxaaMat = mkPass(`
      uniform sampler2D tSrc; uniform vec2 uRes; varying vec2 vUv;
      void main(){
        vec2 ip = 1.0 / uRes;
        vec3 nw = texture2D(tSrc, vUv + vec2(-1.0, -1.0) * ip).rgb, ne = texture2D(tSrc, vUv + vec2(1.0, -1.0) * ip).rgb;
        vec3 sw = texture2D(tSrc, vUv + vec2(-1.0, 1.0) * ip).rgb, se = texture2D(tSrc, vUv + vec2(1.0, 1.0) * ip).rgb;
        vec3 m = texture2D(tSrc, vUv).rgb;
        vec3 L = vec3(0.299, 0.587, 0.114);
        float lnw = dot(nw, L), lne = dot(ne, L), lsw = dot(sw, L), lse = dot(se, L), lm = dot(m, L);
        float lmin = min(lm, min(min(lnw, lne), min(lsw, lse))), lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
        vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
        float red = max((lnw + lne + lsw + lse) * 0.03125, 1.0 / 128.0);
        float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
        dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * ip;
        vec3 a = 0.5 * (texture2D(tSrc, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tSrc, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
        vec3 b = a * 0.5 + 0.25 * (texture2D(tSrc, vUv + dir * -0.5).rgb + texture2D(tSrc, vUv + dir * 0.5).rgb);
        float lb = dot(b, L);
        gl_FragColor = vec4((lb < lmin || lb > lmax) ? a : b, 1.0);
      }`, { tSrc: { value: null }, uRes: { value: new THREE.Vector2() } });
  // ---- sizing (dynamic resolution keeps the frame rate up)
  dbs = new THREE.Vector2();
  rtW = 0, rtH = 0;
  _vp = new THREE.Matrix4(), _prevVP = new THREE.Matrix4(), _sunP = new THREE.Vector3(), _camF = new THREE.Vector3();
  havePrev = false, gfxTime = 0;
  // character tab: swing the camera round to show you off (front, then the print on your back)
  previewT = 0;
  blockedAt = (x, z, y) => nearColliders(x, z, 0.5).some((c) => x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3 && c.h > y);
  previewOn = false;
  shadowMode = "normal";
}
