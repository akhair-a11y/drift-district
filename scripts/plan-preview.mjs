// Stage 27 redevelopment: dumps the master layout (world-plan.js through world-layout.js) as JSON for the top-down
// preview drawing (scripts/plan-preview.py). Usage: node scripts/plan-preview.mjs [out.json]
import { writeFileSync } from "node:fs";
import { layoutWorld } from "../src/game/world-layout.js";
const t0 = Date.now();
const L = layoutWorld();
const { plan } = L;
const r1 = (v) => Math.round(v * 10) / 10;
const H = [], CELL = 4, { x0, x1, z0, z1 } = plan.BOUNDS, X0 = -480, X1 = 480, Z0 = -480, Z1 = 480;
for (let z = Z0; z < Z1; z += CELL) { const row = []; for (let x = X0; x < X1; x += CELL) row.push(r1(L.ground(x + CELL / 2, z + CELL / 2))); H.push(row); }
const out = {
  bounds: plan.BOUNDS, view: [X0, X1, Z0, Z1], cell: CELL, height: H,
  land: plan.LAND, shore: plan.SHORE, lakes: plan.LAKES, districts: plan.DISTRICTS.map((D) => ({ id: D.id, name: D.name, kind: D.kind, poly: D.poly })),
  classes: plan.ROAD_CLASS,
  edges: L.edges.map((e) => ({ name: e.name, cls: e.cls, w: e.w, walk: e.walk, bulb: e.bulb || 0, pts: e.pts.map(([x, z]) => [r1(x), r1(z)]), y: e.y.map(r1), s: e.s.map(r1), tunnel: e.tunnel ? [e.tunnel.from, e.tunnel.to] : null, grade: +e.maxGrade.toFixed(3) })),
  nodes: L.nodes.map((n) => ({ id: n.id, x: n.x, z: n.z, y: r1(n.y), deg: n.edges.length })),
  sites: L.sites, heliports: plan.HELIPORTS,
  parcels: L.parcels.map((p) => ({ x: r1(p.x), z: r1(p.z), w: r1(p.w), d: r1(p.d), ang: +p.ang.toFixed(3), kind: p.kind, h: r1(p.h) })),
  blocks: L.blocks.map((b) => ({ kind: b.kind, h: r1(b.h), poly: b.poly })),
  trees: L.trees.map((t) => [r1(t.x), r1(t.z), t.kind[0]]), roundabouts: L.roundabouts,
  stats: L.stats,
};
const file = process.argv[2] || "/tmp/plan.json";
writeFileSync(file, JSON.stringify(out));
console.log(JSON.stringify({ ...L.stats, ms: Date.now() - t0 }, null, 1));
