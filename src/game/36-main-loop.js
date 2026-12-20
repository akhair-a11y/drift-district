// animation loop + cleanup
import * as THREE from "three";
import { camera, envRT, mount, net, pmrem, renderer, scene } from "./00-scene.js";
import { aoBlurMat, aoMat, aoRT, aoRT2, compositeMat, cubes, down, downMat, fsQuad, fxaaMat, ldrRT, prefilterMat, raysMat, raysRT, renderFrame, sceneRT, sizeTargets, up, upMat } from "./21-graphics.js";
import { drawBigMap, mapCv, mapOpen, onMapDown, onMapMove, onMapUp, onMapWheel } from "./32-maps.js";
import { onWindowBlur, onCtx, onKeyDown, onKeyUp, onLockChange, onMouseDown, onMouseLeave, onMouseMove, onMouseUp, onWheel } from "./33-input-handlers.js";
import { detail, startFrame, submitFrame } from "./perf-hud.js";
import { step } from "./35-step.js";
import { updateCity } from "./city-kit.js";
import { stopAudio, updateAudio } from "./37-audio.js";

// state owned by this file
export let clock, raf, loop, onResize;

export function init() {
  /* ---------------- main loop ---------------- */
  clock = new THREE.Clock();
  raf = 0;
  loop = () => {
    raf = requestAnimationFrame(loop);
    if (detail) startFrame();
    const dt = Math.min(clock.getDelta(), 0.05);
    if (typeof __TEST_HOOKS__ !== "undefined" && __TEST_HOOKS__ && window.__ddSub) { for (let q = 0; q < window.__ddSub; q++) step(1 / 30, clock.elapsedTime); } else
    if (dt > 0) step(dt, clock.elapsedTime);
    if (detail) detail.sim = performance.now() - detail.start;
    if (mapOpen) drawBigMap();
    updateCity(camera, scene.fog ? scene.fog.far : 1e9);   // hide far detail / chunks past the fog
    if (detail) submitFrame(renderer.info, renderFrame, dt);
    else renderFrame(dt);
    updateAudio(dt);
  };
  loop();
  onResize = () => {
    const w = mount.clientWidth, h = mount.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    sizeTargets();
  };
  window.addEventListener("resize", onResize);
  /* ---------------- cleanup ---------------- */
  return () => {
    cancelAnimationFrame(raf);
    stopAudio();
    if (net.ws) try { net.ws.close(1000, "bye"); } catch (e) { /* closed */ }
    window.removeEventListener("blur", onWindowBlur);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("resize", onResize);
    if (mapCv) { mapCv.removeEventListener("wheel", onMapWheel); mapCv.removeEventListener("mousedown", onMapDown); }
    window.removeEventListener("mousemove", onMapMove);
    window.removeEventListener("mouseup", onMapUp);
    mount.removeEventListener("mousemove", onMouseMove);
    mount.removeEventListener("mousedown", onMouseDown);
    window.removeEventListener("mouseup", onMouseUp);
    mount.removeEventListener("mouseleave", onMouseLeave);
    mount.removeEventListener("contextmenu", onCtx);
    mount.removeEventListener("wheel", onWheel);
    document.removeEventListener("pointerlockchange", onLockChange);
    if (document.pointerLockElement) document.exitPointerLock();
    envRT.dispose();
    pmrem.dispose();
    for (const t of [sceneRT, ...down, ...up, raysRT, ldrRT, aoRT, aoRT2, ...(cubes || [])]) if (t) t.dispose();
    if (sceneRT && sceneRT.depthTexture) sceneRT.depthTexture.dispose();
    for (const m of [prefilterMat, downMat, upMat, raysMat, aoMat, aoBlurMat, compositeMat, fxaaMat]) m.dispose();
    fsQuad.geometry.dispose();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      }
    });
    renderer.dispose();
    if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
  };
}
