// Stage 23: a minigame can thicken and tint the fog while you play it (zombie survival's foggy yard).
// k 0..1 blends the weather's fog toward near / far / col; 03-time-weather.js applies it after the weather.
import * as THREE from "three";
export const ACT_FOG = { k: 0, near: 14, far: 70, col: new THREE.Color(0x3c4440) };
