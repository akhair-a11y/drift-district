// Finds faces that z-fight: two triangles facing the same way, in the same plane (within tol metres), overlapping
// by more than minArea m2. The GPU can't tell which is in front, so the wall flickers and streaks.
// Only axis-aligned faces are compared (every city wall, roof and floor is). Same-coloured ground at the very same
// height is skipped (both draw the same pixels). Used by check-city.mjs.
export function findOverlaps(meshes, { tol = 0.004, minArea = 0.01, skip = ["paint"], only = null } = {}) {
  const buckets = new Map();
  for (const mesh of meshes) {
    const L = mesh.userData.layer;
    if (skip.includes(L)) continue;
    const g = mesh.geometry, P = g.attributes.position.array, I = g.index.array, C = g.attributes.color ? g.attributes.color.array : null;
    for (let i = 0; i < I.length; i += 3) {
      const p = [I[i], I[i + 1], I[i + 2]].map((k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]]);
      const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2], vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
      if (len < 1e-6) continue;
      const n = [nx / len, ny / len, nz / len];
      const ax = Math.abs(n[0]) > 0.999 ? 0 : Math.abs(n[1]) > 0.999 ? 1 : Math.abs(n[2]) > 0.999 ? 2 : -1;
      if (ax < 0 || (only && !only(ax))) continue;
      const sgn = n[ax] > 0 ? 1 : -1, off = (p[0][ax] + p[1][ax] + p[2][ax]) / 3;
      const [a, b] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
      const t = p.map((q) => [q[a], q[b]]);
      const key = `${ax},${sgn},${Math.floor(off / tol)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ t, off, ax, sgn, layer: L, pt: p[0], col: C ? `${C[I[i] * 3].toFixed(3)},${C[I[i] * 3 + 1].toFixed(3)},${C[I[i] * 3 + 2].toFixed(3)}` : "", x0: Math.min(t[0][0], t[1][0], t[2][0]), x1: Math.max(t[0][0], t[1][0], t[2][0]), y0: Math.min(t[0][1], t[1][1], t[2][1]), y1: Math.max(t[0][1], t[1][1], t[2][1]) });
    }
  }
  const hits = [];
  for (const [key, own] of buckets) {
    const [ax, sg, q] = key.split(",").map(Number);
    const next = buckets.get(`${ax},${sg},${q + 1}`) || [];
    const list = own.map((e) => ({ e, own: true })).concat(next.map((e) => ({ e, own: false }))).sort((u, v) => u.e.x0 - v.e.x0);
    for (let i = 0; i < list.length; i++) {
      const A = list[i].e;
      for (let j = i + 1; j < list.length && list[j].e.x0 < A.x1; j++) {
        if (!list[i].own && !list[j].own) continue;   // both in the next bucket: counted there
        const B = list[j].e;
        if (Math.abs(A.off - B.off) > tol || A.y1 <= B.y0 || B.y1 <= A.y0) continue;
        if (A.layer === "ground" && B.layer === "ground" && A.col === B.col && Math.abs(A.off - B.off) < 1e-4) continue;   // same untextured ground at the same height: looks the same either way
        const ar = overlapArea(A.t, B.t);
        if (ar > minArea) hits.push({ A, B, area: ar, gap: Math.abs(A.off - B.off) });
      }
    }
  }
  return hits;
}
function area2(p) { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2; }
function clip(poly, A, B) {
  const out = [], side = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]);
  for (let i = 0; i < poly.length; i++) {
    const P1 = poly[i], P2 = poly[(i + 1) % poly.length], s1 = side(P1), s2 = side(P2);
    if (s1 >= 0) out.push(P1);
    if ((s1 >= 0) !== (s2 >= 0)) { const k = s1 / (s1 - s2); out.push([P1[0] + (P2[0] - P1[0]) * k, P1[1] + (P2[1] - P1[1]) * k]); }
  }
  return out;
}
function overlapArea(t1, t2) {
  const ccw = (t) => (area2(t) < 0 ? [t[0], t[2], t[1]] : t);
  let poly = ccw(t1); const c = ccw(t2);
  for (let i = 0; i < 3 && poly.length; i++) poly = clip(poly, c[i], c[(i + 1) % 3]);
  return poly.length > 2 ? Math.abs(area2(poly)) : 0;
}
export const describe = (h) => `${h.A.layer}/${h.B.layer} faces ${"xyz"[h.A.ax]}${h.A.sgn > 0 ? "+" : "-"} at ${h.A.pt.map((v) => v.toFixed(1)).join(", ")} (${h.area.toFixed(2)} m2, ${(h.gap * 100).toFixed(1)} cm apart)`;
