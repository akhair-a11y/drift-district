// Cinder Yard only. Two half-metre grids share a footprint: a bridge has both a
// lane underneath and a walkable deck. No graph or path work during city play.
import { ARENA_BOXES, DM, arenaBuilt } from "./dm-arena.js";
import { pedGround } from "./08-peds.js";

const W = DM.hx * 4, H = DM.hz * 4, N = W * H;
const left = DM.cx - DM.hx, back = DM.cz - DM.hz;
const index = (x, z) => Math.floor((z - back) * 2) * W + Math.floor((x - left) * 2);
let graph;
export function yardNav() {
  if (graph) return graph;
  const base = arenaBuilt().y;
  const nodes = new Array(N * 2);
  const solid = new Uint8Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = left + (i % W) / 2 + 0.25, z = back + Math.floor(i / W) / 2 + 0.25;
    nodes[i] = { i, x, z, y: pedGround(x, z), links: [] };
    if (i % W === 0 || i % W === W - 1 || i < W || i >= N - W) solid[i] = 1;
  }
  // Expand barriers by the rival's radius. Only step tops and low, vaultable
  // obstacles can raise the lower layer. Never link a deck edge to the floor.
  for (const b of ARENA_BOXES) {
    const deck = ["block", "tower", "bridge", "roof"].includes(b.kind);
    for (let r = Math.max(0, Math.floor((b.z0 + DM.hz - 0.35) * 2)); r < H && r / 2 < b.z1 + DM.hz + 0.35; r++) {
      for (let c = Math.max(0, Math.floor((b.x0 + DM.hx - 0.35) * 2)); c < W && c / 2 < b.x1 + DM.hx + 0.35; c++) {
        const i = r * W + c, n = nodes[i];
        const gap = Math.max(b.x0 + DM.cx - n.x, n.x - DM.cx - b.x1, b.z0 + DM.cz - n.z, n.z - DM.cz - b.z1);
        if (gap > 0.32) continue;
        if (deck && gap <= 0) nodes[i + N] = { i: i + N, x: n.x, z: n.z, y: base + b.h, links: [] };
        if (b.kind === "parapet") solid[i + N] = 1;
        if (b.kind === "step" || b.kind === "low") {
          if (gap <= (b.kind === "low" ? 0.32 : 0)) {
            n.y = Math.max(n.y, base + b.h);
            n.kind = b.kind;
          }
        } else if (b.y0 < 1.85) solid[i] = 1;
      }
    }
  }
  for (let i = 0; i < nodes.length; i++) if (solid[i] && nodes[i]?.kind !== "step") nodes[i] = undefined;
  for (const n of nodes) if (n) {
    for (const offset of [1, W]) for (const layer of [0, N]) {
      const m = nodes[n.i % N + offset + layer];
      if (!m || (m.i >= N) !== (n.i >= N) && (m.kind || n.kind) !== "step") continue;
      const dy = Math.abs(n.y - m.y);
      if (dy > (m.kind === "low" || n.kind === "low" ? 1.01 : 0.36)) continue;
      n.links.push(m); m.links.push(n);
    }
  }
  // Reuse the BFS workspace. Only decisions that change the destination need a search.
  const queue = new Int32Array(2 * N), prev = new Int32Array(2 * N);
  function nearest({ x, y = base, z }) {
    let best, dist = Infinity;
    const i = index(x, z);
    for (let r = 0; r <= 8; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        for (const layer of [0, N]) {
          const n = nodes[i + dz * W + dx + layer];
          if (!n || !n.links.length) continue;
          const d = (x - n.x) ** 2 + (z - n.z) ** 2 + (y - n.y) ** 2;
          if (d < dist) { best = n; dist = d; }
        }
      }
      if (dist < (r * 0.5) ** 2) break;
    }
    return best;
  }
  function route(from, goal) {
    const start = nearest(from), end = nearest(goal);
    if (!start || !end) return [];
    prev.fill(-1);
    prev[start.i] = start.i;
    let head = 0, tail = 1;
    queue[0] = start.i;
    while (head < tail && prev[end.i] < 0) {
      const at = nodes[queue[head++]];
      for (const m of at.links) if (prev[m.i] < 0) {
        prev[m.i] = at.i;
        queue[tail++] = m.i;
      }
    }
    if (prev[end.i] < 0) return [];
    const path = [];
    for (let i = end.i; i !== start.i; i = prev[i]) path.push(nodes[i]);
    return path.reverse();
  }
  return graph = { nearest, route, nodes };
}
