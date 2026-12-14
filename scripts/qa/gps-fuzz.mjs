import { bootGame } from "../headless.mjs";
const m = await bootGame();
const L = m["01"];
const WPm = await import("../../src/game/waypoint.js");
let rs = 99; const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const H = L.HALF, rp = L.roadPos, R = L.ROAD;
const onRoad = (x, z) => rp.some((r) => Math.abs(x - r) <= R / 2 + 0.5) || rp.some((r) => Math.abs(z - r) <= R / 2 + 0.5);
let bad = 0, worst = 0, maxRatio = 0; const t0 = Date.now();
const issue = new Map(); const note = (k, m) => { if (!issue.has(k)) { issue.set(k, m); console.log(k, m); } };
for (let i = 0; i < 4000; i++) {
  const sc = rnd() < 0.1 ? 1.3 : 1;
  const px = (rnd() * 2 - 1) * H * sc, pz = (rnd() * 2 - 1) * H * sc, tx = (rnd() * 2 - 1) * H * sc, tz = (rnd() * 2 - 1) * H * sc;
  const hx = rnd() < 0.5 ? null : Math.cos(rnd() * 6.3), hz = hx === null ? null : Math.sin(rnd() * 6.3);
  const a = performance.now();
  let r;
  try { r = WPm.planRoute(px, pz, tx, tz, hx, hz); } catch (e) { note("exception", e.stack.split("\n").slice(0, 3).join(" | ")); continue; }
  const ms = performance.now() - a; worst = Math.max(worst, ms);
  if (!r.pts.every((p) => Number.isFinite(p[0] + p[1]))) note("nan", JSON.stringify([px, pz, tx, tz]));
  if (!r.direct) {
    for (let k = 1; k < r.pts.length - 1; k++) if (!onRoad(r.pts[k][0], r.pts[k][1])) { note("off-road-point", JSON.stringify([px, pz, tx, tz, r.pts[k]])); break; }
    // every leg between inner points runs along one road (axis aligned)
    for (let k = 2; k < r.pts.length - 1; k++) { const [a1, b1] = [r.pts[k - 1], r.pts[k]]; if (Math.abs(a1[0] - b1[0]) > 0.6 && Math.abs(a1[1] - b1[1]) > 0.6) { note("diagonal-leg", JSON.stringify([px, pz, tx, tz, a1, b1])); break; } }
    const len = WPm.routeLength(r.pts), man = Math.abs(tx - px) + Math.abs(tz - pz);
    maxRatio = Math.max(maxRatio, len / (man + 60));
    if (len > man * 2 + 400) note("long-route", JSON.stringify([px, pz, tx, tz, len.toFixed(0), man.toFixed(0)]));
  }
}
console.log(`4000 routes in ${Date.now() - t0} ms, worst ${worst.toFixed(1)} ms, max len ratio ${maxRatio.toFixed(2)}; issues ${issue.size}`);
