// Shared far-LOD helper for Stage 41 islands and offshore sites.
// Swaps cheaply between a lightweight far silhouette (`farGroup`) and detailed
// geometry (`nearGroup`) at `ISLE_LOD_DIST`, while keeping guards/boats/divers
// unspawned (`active: false`) until a player is within range OR a heist is active.

export const ISLE_LOD_DIST = 300;

export function distXZ(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

export function countGroupStats(group) {
  let meshes = 0;
  let tris = 0;
  if (!group || typeof group.traverse !== "function") return { meshes, tris };
  group.traverse((obj) => {
    if (!obj || !obj.isMesh || !obj.geometry) return;
    meshes += 1;
    const g = obj.geometry;
    if (g.index && typeof g.index.count === "number") {
      tris += g.index.count / 3;
    } else if (g.attributes && g.attributes.position) {
      tris += g.attributes.position.count / 3;
    }
  });
  return { meshes, tris: Math.round(tris) };
}

export function createIsleLod({
  center,
  lodDist = ISLE_LOD_DIST,
  nearGroup = null,
  farGroup = null,
  onActivate = null,
  onDeactivate = null,
} = {}) {
  const cx = center ? Number(center.x) || 0 : 0;
  const cz = center ? Number(center.z) || 0 : 0;
  const distLimit = Math.max(1, Number(lodDist) || ISLE_LOD_DIST);
  const distSqLimit = distLimit * distLimit;

  let mode = "far";
  let active = false;
  let disposed = false;

  // Start unloaded/far so nothing spawns and only the simple silhouette renders.
  if (nearGroup) nearGroup.visible = false;
  if (farGroup) farGroup.visible = true;

  function update(x, z, opts = {}) {
    if (disposed) return mode;
    const heistActive = Boolean(opts && opts.heistActive);
    const dx = (Number(x) || 0) - cx;
    const dz = (Number(z) || 0) - cz;
    const distSq = dx * dx + dz * dz;
    const near = distSq <= distSqLimit;

    if (nearGroup) nearGroup.visible = near;
    if (farGroup) farGroup.visible = !near;
    mode = near ? "near" : "far";

    const shouldBeActive = near || heistActive;
    if (shouldBeActive && !active) {
      active = true;
      if (typeof onActivate === "function") {
        onActivate({
          reason: near ? "proximity" : "heist",
          distance: Math.sqrt(distSq),
          mode,
        });
      }
    } else if (!shouldBeActive && active) {
      active = false;
      if (typeof onDeactivate === "function") {
        onDeactivate({
          distance: Math.sqrt(distSq),
          mode,
        });
      }
    }

    return mode;
  }

  function distanceTo(x, z) {
    return distXZ(Number(x) || 0, Number(z) || 0, cx, cz);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (active) {
      active = false;
      if (typeof onDeactivate === "function") {
        onDeactivate({ reason: "dispose", distance: Infinity, mode: "far" });
      }
    }
    if (nearGroup) nearGroup.visible = false;
    if (farGroup) farGroup.visible = false;
  }

  return {
    center: { x: cx, z: cz },
    lodDist: distLimit,
    nearGroup,
    farGroup,
    get mode() { return mode; },
    get active() { return active; },
    update,
    distanceTo,
    dispose,
  };
}
