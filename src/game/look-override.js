// Stage 24: a look an activity puts on you for a while (the police outfit in Police vs Robbers), without touching
// your saved look. effLook(base) returns base, or base with the override on top; the same object every frame while
// nothing changes, so the "did my look change" checks (21-graphics, 23-online) still work by identity.
let ov = null, memoBase = null, memoOv = null, memo = null;
export function setLookOverride(o) { ov = o || null; }
export const lookOverride = () => ov;
export function effLook(base) {
  if (!ov || !base) return base;
  if (base !== memoBase || ov !== memoOv) { memoBase = base; memoOv = ov; memo = { ...base, ...ov }; }
  return memo;
}
