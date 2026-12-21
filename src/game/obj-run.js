// Online plan 40.6 (A-objectives, minigames): a small per-run helper over the objective tracker (objectives.js) for the
// activities' own `step` code. The tracker's calls bump its version (and so rewrite the panel) every time, so the
// activities call these instead every frame: each one only reaches the tracker when its value changed, and only
// while the tracker still shows this run (a board job or another tracker that took it over is left alone).
//   const T = objRun(ctx, "bounty");
//   T.step(2);                       // objStep(2) once
//   T.progress(1, 3);                // objProgress(null, 1, 3) (the core already skips equal values)
//   T.marks(key, () => [...]);       // objMarkers(list) when key changes (targets as functions follow by themselves)
//   T.target(key, at);               // objTarget(at) when key changes (objStep drops it)
//   T.timer(key, fn);                // objTimer(fn) when key changes
// State lives on ctx.data (a fresh object every run), so nothing leaks from one run to the next.
import { objActive, objMarkers, objProgress, objStep, objTarget, objTimer } from "./objectives.js";
import { KINDS } from "./mg-npc.js";

const NOOP = { on: false, step() {}, progress() {}, marks() {}, target() {}, timer() {} };
export function objRun(ctx, id) {
  if (!ctx || !ctx.data) return NOOP;
  const D = ctx.data;
  if (!objActive("a:" + id + ":" + ctx.sid)) return NOOP;
  const T = D.__obj || (D.__obj = { i: -1, mk: undefined, tg: undefined, tm: undefined, api: null });
  if (T.api) return T.api;
  T.api = {
    on: true,
    step(i) { if (T.i !== i) { T.i = i; T.tg = undefined; objStep(i); } },
    progress(have, need) { objProgress(null, have, need); },
    marks(key, list) { if (T.mk !== key) { T.mk = key; objMarkers((typeof list === "function" ? list() : list) || []); } },
    target(key, at) { if (T.tg !== key) { T.tg = key; objTarget(at == null ? null : at); } },
    timer(key, fn) { if (T.tm !== key) { T.tm = key; objTimer(fn); } },
  };
  return T.api;
}
// the index of the step with this id in a run's list (for activities whose list depends on the run's settings)
export const stepIx = (steps, id) => Math.max(0, steps.findIndex((s) => s.id === id));

// the hostile enemies still up (mg-npc.js) as kill markers: the host's own squad S, or the host's rows (squadNet) as a
// friend sees them. Positions are kept on D.__foes and read by the markers every frame; key: who's up (changes the
// list only when one goes down or a new one comes). { key, list, n }
let HOSTILE = null;   // (made on first use: no work at import)
export function foeMarks(D, S, rows, max = 12, label = "") {
  HOSTILE ||= new Set(Object.values(KINDS).filter((k) => k.hostile).map((k) => k.id));
  const F = D.__foes || (D.__foes = new Map()), ids = [];
  if (S && S.peds) {
    for (const p of S.peds) if (p.mgK && p.mgK.hostile && !p.mgDead && p.state !== "down" && ids.length < max) { ids.push(p.idx); F.set(p.idx, [p.pos.x, p.pos.z]); }
  } else if (Array.isArray(rows)) {
    for (const r of rows) if (Array.isArray(r) && HOSTILE.has(r[5]) && !(r[6] & 1) && ids.length < max) { ids.push(r[0]); F.set(r[0], [r[1], r[2]]); }
  }
  return { key: ids.join(","), n: ids.length, list: ids.map((i) => ({ at: () => F.get(i) || null, kind: "target", label })) };
}
