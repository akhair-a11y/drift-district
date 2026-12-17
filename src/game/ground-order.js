// Depth order for everything that lies flat on the ground (fix for the ground flicker seen from the helicopter).
// Street-level surfaces sit millimetres apart: asphalt 0.005, sidewalks 0.02, road paint 0.03, lot floors, paths,
// yards and markings 0.035 to 0.06, plus pads, rings, puddles of lamp light and floors. A depth buffer can't tell
// layers that close apart far from the camera, so each flat gets pulled toward the camera by a fixed number of
// depth steps that grows with its height (polygonOffset units, or a vertex-shader bias for the city's merged
// ground that mixes many heights). The higher layer then always wins, at any distance and any altitude.
// check:flicker scans the whole scene and fails if a flat at ground level is not ordered this way.
//   asphalt 0 < sidewalks 2 < kit ground 4+bias < paint and decals 6+bias  (bias = 4 per 5 mm above 3 cm)
export const GB_BASE = 0.03, GB_STEP = 0.005, GB_UNITS = 4, GB_TOP = 0.2;
const DEPTH_UNIT = 2 / 16777216;     // one step of a 24-bit depth buffer, in NDC
export function groundBiasUnits(y) { return y >= GB_TOP ? 0 : Math.max(0, (y - GB_BASE) / GB_STEP) * GB_UNITS; }

// vertex-shader version, for merged meshes whose faces lie at many heights (the city kit's ground and paint)
export function groundBias(mat) {
  mat.userData.groundBias = true;
  mat.onBeforeCompile = (sh) => {
    // The same paving layers occur at every elevation. Use height above the lot.
    sh.vertexShader = "attribute float lotHeight;\n" + sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
      { float gy = lotHeight;
        if (gy < ${GB_TOP.toFixed(3)}) gl_Position.z -= max(0.0, (gy - ${GB_BASE.toFixed(3)}) / ${GB_STEP.toFixed(4)}) * ${GB_UNITS.toFixed(1)} * ${DEPTH_UNIT.toExponential(6)} * gl_Position.w; }`);
  };
  mat.customProgramCacheKey = () => "groundBias";
  return mat;
}

// a flat decal, pad, line, ring or floor lying at height y (world): drawn above every ground layer below it.
// Use one material per height; returns the material.
export function groundDecal(mat, y) {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -3;
  mat.polygonOffsetUnits = -(6 + groundBiasUnits(y));
  mat.userData.groundDecalY = y;
  return mat;
}
