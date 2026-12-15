// R25 gate (Sir, Dec 15): every friend online is always on the minimap. Near ones as a dot where they are, far
// ones pinned to the rim in their direction (with name and distance), at every zoom and heading, in the real
// HUD frame loop. Also: hidden fugitives (Manhunt) and friends with no state yet aren't drawn.
import { bootGame } from "./headless.mjs";
import { MM_PX } from "../src/ui/hudTheme.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const { peerMarks, drawPeerMarks } = await import("../src/game/minimap-peers.js");

/* 1. the maths, against the map's own transform (translate C, rotate fhead, scale zoom, point (fpos - p) * MS) */
{
  const C = MM_PX / 2, MS = 0.9, R = C - 15;
  let worst = 0, dirErr = 0, nearMoved = 0, n = 0;
  for (const fhead of [0, 0.7, 1.9, -2.6, Math.PI]) for (const zoom of [0.8, 1.35, 1.7]) {
    const fpos = { x: 40, z: -25 };
    const peers = [];
    for (let k = 0; k < 16; k++) {
      const a = k * 0.39, d = k % 2 ? 15 + k * 3 : 400 + k * 900;   // half near, half far (up to ~14 km)
      peers.push({ id: "p" + k, name: "F" + k, st: { m: "f" }, x: fpos.x + Math.cos(a) * d, z: fpos.z + Math.sin(a) * d });
    }
    const marks = peerMarks(peers, fpos, fhead, MS, zoom, C, null);
    if (marks.length !== peers.length) fail(`${marks.length} of ${peers.length} friends marked`);
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i], p = peers[i];
      const mx = (fpos.x - p.x) * MS * zoom, my = (fpos.z - p.z) * MS * zoom;
      const sx = mx * Math.cos(fhead) - my * Math.sin(fhead), sy = mx * Math.sin(fhead) + my * Math.cos(fhead);
      const r = Math.hypot(m.x - C, m.y - C);
      worst = Math.max(worst, r);
      const want = Math.atan2(sy, sx), got = Math.atan2(m.y - C, m.x - C);
      dirErr = Math.max(dirErr, Math.abs(Math.atan2(Math.sin(want - got), Math.cos(want - got))));
      if (Math.hypot(sx, sy) <= R && (Math.abs(m.x - (C + sx)) > 1e-6 || Math.abs(m.y - (C + sy)) > 1e-6 || m.edge)) nearMoved++;
      if (Math.hypot(sx, sy) > R && (!m.edge || Math.abs(r - R) > 1e-6)) fail(`far friend not on the rim (r ${r.toFixed(1)})`);
      n++;
    }
  }
  if (worst > R + 1e-6) fail(`a friend mark is outside the minimap circle (r ${worst.toFixed(1)} > ${R})`);
  else if (dirErr > 1e-6) fail(`a rim marker points the wrong way (${dirErr.toFixed(4)} rad off)`);
  else if (nearMoved) fail(`${nearMoved} near friends not drawn where they are`);
  else ok(`${n} friends at 15 m to 14 km, 5 headings, 3 zooms: all inside the ${MM_PX} px minimap, near ones in place, far ones on the rim pointing their way`);
  const hid = peerMarks([{ id: "a", st: { m: "f" }, x: 0, z: 0 }, { id: "b", st: null, x: 1, z: 1 }, { id: "c", st: { m: "f" }, x: 2, z: 2 }], { x: 0, z: 0 }, 0, 1, 1, C, (id) => id === "c");
  if (hid.length !== 1) fail(`hidden fugitive or a friend with no state was drawn (${hid.length})`);
  else ok("a hidden fugitive and a friend with no state yet aren't drawn");
  const drv = peerMarks([{ id: "d", name: "Driver", st: { m: "d" }, x: 0, z: 0, veh: { pos: { x: -30, z: 0 } } }], { x: 0, z: 0 }, 0, 1, 1, C, null)[0];
  if (!drv || Math.abs(drv.x - (C + 30)) > 1e-6) fail("a driving friend isn't drawn at their car");
  else ok("a driving friend is drawn at their car");
}

/* 2. in the real HUD: a friend next to you and one far across the city both show, with names */
{
  const m = await bootGame();
  const { ui } = await import("../src/game/ctx.js");
  const { net } = await import("../src/game/00-scene.js");
  const ON = m["23"], S = m["35"];
  const texts = [];
  const ctx2d = new Proxy({}, { get: (o, k) => (k === "fillText" ? (s, x, y) => texts.push({ s: String(s), x, y }) : k === "measureText" ? (s) => ({ width: String(s).length * 6 }) : k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
  ui.minimapRef = { current: { width: MM_PX, height: MM_PX, getContext: () => ctx2d } };
  ui.cfgRef.current = { ...ui.cfgRef.current, minimap: true };
  ON.addPeer("near", "Sam"); ON.addPeer("far", "Kai");
  const me = m["05"].player.pos;
  const a = net.peers.get("near"), b = net.peers.get("far");
  a.st = { m: "f", p: [me.x + 8, 0, me.z + 5] }; a.x = me.x + 8; a.z = me.z + 5;
  b.st = { m: "f", p: [me.x - 2600, 0, me.z + 1900] }; b.x = me.x - 2600; b.z = me.z + 1900;
  let t = 0;
  try {
    for (let i = 0; i < 20; i++) {
      texts.length = 0; t += 1 / 60; S.step(1 / 60, t);
      // keep the friends where we put them (the network code would move them otherwise)
      a.x = me.x + 8; a.z = me.z + 5; b.x = me.x - 2600; b.z = me.z + 1900;
    }
  } catch (e) { fail("HUD frame threw: " + (e.stack || e.message)); }
  const sam = texts.find((x) => x.s === "Sam"), kai = texts.find((x) => /^Kai · [\d.]+ k?m$/.test(x.s));
  const inside = (x) => x && x.x >= 0 && x.x <= MM_PX && x.y >= 0 && x.y <= MM_PX;
  if (!sam) fail(`the friend next to you has no name on the minimap (${texts.map((x) => x.s).join(" | ")})`);
  else if (!kai) fail(`the friend 3 km away isn't on the minimap rim (${texts.map((x) => x.s).join(" | ")})`);
  else if (!inside(sam) || !inside(kai)) fail("a friend's label is outside the minimap");
  else ok(`in game: "${sam.s}" next to you, "${kai.s}" pinned to the rim`);
}

if (fails) { console.log(`\n${fails} minimap friend check(s) failed`); process.exit(1); }
console.log("\nall minimap friend checks passed");
process.exit(0);
