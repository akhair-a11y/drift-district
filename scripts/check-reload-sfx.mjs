// R15.4 reload sounds (headless, real game code, recording stand-in for Web Audio):
//  - every gun has its own string of reload sounds, in order, inside the reload;
//  - a full reload plays every cue of that gun exactly once, with no Web Audio errors, and they all clean up;
//  - a reload cut short (swapping guns) stops its sounds: nothing from the rest of it plays later;
//  - two reloads in a row each play their full set.
// Exit code 1 on any failure.   npm run check:reloadsfx
import { bootGame } from "./headless.mjs";
import { REC, FakeCtx } from "./fake-audio.mjs";

const m = await bootGame();
globalThis.AudioContext = FakeCtx;
const AU = await import("../src/game/37-audio.js");
const { RELOAD_CUES } = await import("../src/game/reload-sfx.js");
const S = m["35"], C = m["18"], WP = m["20"];
const { pl, WEAPONS, WI } = C;
let t = 0, fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const frame = (dt = 1 / 60) => { t += dt; S.step(dt, t); if (AU.A) AU.A.ctx.currentTime += dt; AU.updateAudio(dt); };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) frame(); };
const played = () => (AU.audioDebug().stats.by.reload || 0);
const calm = () => { m["11"].law.stars = 0; m["11"].law.heat = 0; pl.hp = 100; };

AU.unlockAudio();
run(0.5);

/* 1. the cue lists */
for (const w of WEAPONS) {
  if (w.melee) continue;
  const c = RELOAD_CUES[w.id];
  if (!c || c.length < 3) { fail(`${w.id}: no reload sounds of its own`); continue; }
  for (let i = 0; i < c.length; i++) {
    if (!(c[i][0] > 0 && c[i][0] < 1)) fail(`${w.id}: cue ${i} at ${c[i][0]} is outside the reload`);
    if (i && c[i][0] < c[i - 1][0]) fail(`${w.id}: cue ${i} comes before the one ahead of it`);
    if (typeof c[i][1] !== "function") fail(`${w.id}: cue ${i} has no sound`);
  }
}
const sameAs = (a, b) => JSON.stringify(RELOAD_CUES[a].map((c) => [c[0], c[1].name])) === JSON.stringify(RELOAD_CUES[b].map((c) => [c[0], c[1].name]));
if (sameAs("pistol", "shotgun") || sameAs("pistol", "revolver") || sameAs("shotgun", "revolver")) fail("pistol, shotgun and revolver reload the same way");

/* 2. a full reload of each gun */
const reload = (id) => {
  calm();
  const i = WI[id];
  pl.inv[id].owned = true; pl.inv[id].res = 99;
  pl.wi = i; pl.cool = 0; pl.reloadT = 0; pl.atk = null;
  run(0.4);
  pl.inv[id].mag = 0; pl.reloadT = WEAPONS[i].reload;
  const n0 = played(), e0 = REC.errors.length;
  run(WEAPONS[i].reload + 0.5);
  return { n: played() - n0, errs: REC.errors.length - e0, mag: pl.inv[id].mag };
};
for (const w of WEAPONS) {
  if (w.melee) continue;
  const r = reload(w.id);
  const want = RELOAD_CUES[w.id].length;
  console.log(`${w.id}: ${r.n} of ${want} reload sounds`);
  if (r.n !== want) fail(`${w.id}: ${r.n} reload sounds played, expected ${want}`);
  if (r.errs) fail(`${w.id}: ${r.errs} Web Audio errors (${REC.errors.slice(-1)[0]})`);
  if (r.mag !== w.mag) fail(`${w.id}: the reload didn't finish (mag ${r.mag})`);
}
/* 3. twice in a row */
{ const a = reload("smg").n, b = reload("smg").n; if (a !== b || !a) fail(`two SMG reloads in a row played ${a} and ${b} sounds`); }

/* 4. cut short: swap guns at 30% */
{
  calm();
  pl.wi = WI.shotgun; pl.cool = 0; run(0.4);
  pl.inv.shotgun.mag = 0; pl.inv.shotgun.res = 40; pl.reloadT = WEAPONS[WI.shotgun].reload;
  const n0 = played();
  run(WEAPONS[WI.shotgun].reload * 0.3);
  const mid = played() - n0;
  pl.inv.pistol.mag = 12; WP.selectWeapon(WI.pistol);
  run(3);
  const after = played() - n0;
  const pistolCues = after - mid;   // the pistol was empty? then it reloads itself: only count shotgun cues
  const sgLeft = RELOAD_CUES.shotgun.filter((c) => c[0] > 0.3).length;
  console.log(`swap at 30%: ${mid} shotgun sounds before, ${pistolCues} after`);
  if (pl.wi === WI.shotgun) fail("couldn't swap away from the shotgun");
  if (pl.inv.pistol.mag > 0 && pistolCues) fail(`${pistolCues} reload sounds kept playing after swapping away mid-reload`);
  if (!mid || mid >= RELOAD_CUES.shotgun.length - sgLeft + 1) fail(`swap at 30%: ${mid} shotgun reload sounds before the swap`);
}
/* 5. everything cleaned up */
run(3);
if (AU.audioDebug().live > 40) fail(`${AU.audioDebug().live} one-shots still alive after the reloads`);

if (fails) { console.log(`check:reloadsfx: ${fails} failure(s)`); process.exit(1); }
console.log("check:reloadsfx OK");
process.exit(0);
