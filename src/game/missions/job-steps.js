// Online plan 40.6: the job files' side of the objective tracker (objectives.js). activity.js begins the tracker for
// every run with the activity's `objectives` (the steps, their targets, the markers); each job then works out which
// of its steps is current from its own state every frame (the host's shared state, so a crew sees the same steps) and
// calls these. They move the tracker only when something changed, and only while the tracker shows this run (a table
// or another tracker in between: nothing happens, and it picks up again after).
import { actCur, actObjectives } from "../activity.js";
import { objActive, objBegin, objMarkers, objProgress, objState, objStep, objTimer } from "../objectives.js";

// is the tracker showing this run (activity.js begins it as "a:<activity id>:<run id>")
export function jobTracked(ctx) {
  const c = actCur();
  return !!(c && c.ctx && (c.ctx === ctx || c.ctx.data === ctx.data) && objActive("a:" + c.def.id + ":" + c.sid));
}
// step k is the current one (earlier ones tick); have / need: its progress ("2/4"), or leave them out
export function jobStep(ctx, k, have, need) {
  const D = ctx.data;
  if (!jobTracked(ctx)) { D.objK = undefined; D.objMk = undefined; D.objT = 0; return false; }
  if (D.objK !== k) { D.objK = k; objStep(k); }
  if (have != null) objProgress(null, have, need);
  return true;
}
// the markers over targets, pickups and drop-offs: `make()` builds the list ([{ at, kind, label }], `at` may be a
// function for a moving one); rebuilt only when `key` changes (what's there, not where it is)
export function jobMarks(ctx, key, make) {
  const D = ctx.data;
  if (!jobTracked(ctx) || D.objMk === key) return;
  D.objMk = key;
  objMarkers(make() || []);
}
// the job's own countdown on the tracker in place of the run's time limit (a function returning seconds left)
export function jobTimer(ctx, left) {
  const D = ctx.data;
  if (D.objT || !jobTracked(ctx)) return;
  D.objT = 1;
  objTimer(left);
}
// crew-mg: the run's own step list changed mid-run (a sea job's partner gone: the one left does both roles' steps):
// the tracker shows the activity's list again from now (the same tracker id, no title card); false: not tracked
export function jobRetrack(ctx) {
  const c = actCur();
  if (!jobTracked(ctx)) return false;
  const o = actObjectives(c.def, c.ctx), was = objState();
  try {
    objBegin({ id: "a:" + c.def.id + ":" + c.sid, title: o.title, subtitle: o.subtitle || was.subtitle, steps: o.steps, markers: o.markers, job: was.job, src: was.src || "activity",
      defaults: o.defaults, card: false, timer: Number.isFinite(c.ctx.left) ? () => (actCur() === c && c.phase === "run" ? c.ctx.left : null) : null });
  } catch (e) { console.error(e); return false; }
  const D = ctx.data;
  D.objK = undefined; D.objMk = undefined; D.objT = 0;
  return true;
}
// small helpers for step targets
export const xz = (p) => (p ? [p.x, p.z] : null);
// a point inside one of the insides built high above a lot (robbery, holdup, lab, jewelry and bank, rescues): [x, z,
// the room's floor]. The tracker draws the light column and the markers on that floor while you're up there (the
// ground under it otherwise); the maps use x and z.
export const xzy = (p, y) => (!p ? null : Array.isArray(p) ? [p[0], p[1], y] : [p.x, p.z, y]);
