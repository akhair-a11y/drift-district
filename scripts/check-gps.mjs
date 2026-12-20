// Stage 18.4 GPS (headless, real game code), built on the stage 8 waypoint:
//  - every named place resolves to a spot inside the city and gets a road route; picking one sets the GPS with its name;
//  - the strip over the minimap shows the next turn (left / right the way you see it on screen), the place and the distance left;
//  - driving the route never re-plans it, the distance falls, arriving clears it and says "ARRIVED · <place>";
//  - clearing works, a map click gives a plain unnamed waypoint, the strip hides with the minimap off;
//  - a straight-line route (helicopter) points its arrow at the spot;
//  - the GPS stays local (nothing online mentions it); the full-map places list renders.
// Exit code 1 on any failure.   npm run check:gps
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

let t = 0, fails = 0;
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const G = await import("../src/game/gps.js");
const { WP, setWaypoint, routeLength } = await import("../src/game/waypoint.js");
const S = m["35"], L = m["01"], V = m["04"], P = m["05"], W = m["11"], LL = m["14"], C = m["18"];
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const el = () => ({ style: {}, dataset: {}, textContent: "", innerHTML: "", parentNode: { style: {} }, querySelector: () => ({ style: {} }) });
for (const k of ["starsRef", "wIconRef", "promptRef", "healthWrapRef", "nitroWrapRef", "healthRef", "nitroRef", "hpRef", "armRef", "stamRef", "speedRef", "weapRef",
  "driveRef", "gearRef", "revRef", "hpTxtRef", "armRowRef", "stamRowRef", "promptViewRef", "gpsRef", "msgRef"]) ui[k] = { current: el() };
ui.cfgRef.current = { ...ui.cfgRef.current, minimap: true };
const strip = () => ui.gpsRef.current;
const step = () => { t += 1 / 60; S.step(1 / 60, t); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; LL.clearPolice && LL.clearPolice(); };
for (let i = 0; i < 30; i++) step();
const { HALF, roadPos } = L;
const WP_ = await import("../src/game/world-plan.js"), MM = await import("../src/game/map-mode.js");
// inside the city: the old map's square (plus its edge), or the new map's bounds
const inCity = (x, z) => (MM.NEWMAP ? x > WP_.BOUNDS.x0 && x < WP_.BOUNDS.x1 && z > WP_.BOUNDS.z0 && z < WP_.BOUNDS.z1 : Math.abs(x) < HALF + 40 && Math.abs(z) < HALF + 40);
const car = V.car;
P.session.mode = "drive";
const park = (x, z, h = 0) => { car.pos.set(x, 0, z); car.vel.set(0, 0, 0); car.heading = h; car.group.position.copy(car.pos); };

/* 1. the places */
let places = [];
guard("places", () => {
  places = G.gpsPlaces();
  const ids = new Set(places.map((p) => p.id));
  if (ids.size !== places.length) fail("two places share an id");
  if (places.length < 10) fail(`only ${places.length} places`);
  let routed = 0;
  for (const p of places) {
    const xz = p.at();
    if (!p.name) fail(`place ${p.id} has no name`);
    if (!xz) { if (p.id !== "mycar") fail(`${p.name} has no spot`); continue; }
    if (p.id === "mycar") continue;   // you're sitting in it here, so it's reached at once
    if (!inCity(xz[0], xz[1])) fail(`${p.name} is outside the city (${xz.map((v) => v.toFixed(0))})`);
    park(roadPos[2] + 0.5, roadPos[2] + 20);
    if (!G.gpsTo(p.id)) { fail(`picking ${p.name} did nothing`); continue; }
    step();
    if (!WP.on || WP.name !== p.name || WP.placeId !== p.id) fail(`picking ${p.name} didn't name the GPS (${WP.name})`);
    const end = WP.route.at(-1);
    if (!end || Math.hypot(end[0] - xz[0], end[1] - xz[1]) > 0.5) fail(`the route to ${p.name} doesn't end there`);
    if (!WP.direct) routed++;
  }
  const roofs = places.filter((p) => p.group === "Rooftops");
  if (!roofs.some((p) => p.name === "PARKING GARAGE")) fail("the parking garage isn't in the GPS list");
  if (roofs.length < 3) fail(`only ${roofs.length} rooftop lifts in the GPS list`);
  ok(`${places.length} places (${places.filter((p) => p.group === "City").length} city landmarks, ${roofs.length} rooftops and the garage), ${routed} got road routes`);
  if (routed < places.length - 3) fail("most places should get road routes");
});

/* 2. turn sides the way you'd see them (the game's right is (-cos h, sin h) for forward (sin h, cos h)) */
guard("turn sides", () => {
  const right = G.nextTurn([[0, 0], [0, 50], [-50, 50]], 0, 0), left = G.nextTurn([[0, 0], [0, 50], [50, 50]], 0, 0);
  const back = G.nextTurn([[0, 0], [0, 50], [0.5, 0]], 0, 0), str = G.nextTurn([[0, 0], [0, 50], [2, 120]], 0, 0);
  if (right.dir !== 1 || Math.abs(right.dist - 50) > 0.1) fail(`north then -x should be a right turn in 50 m (${JSON.stringify(right)})`);
  if (left.dir !== -1) fail(`north then +x should be a left turn (${JSON.stringify(left)})`);
  if (!back.back) fail("a U-turn isn't called a turn back");
  if (str.dir !== 0) fail("a slight bend is called a turn");
  // cross-check with the game's own right vector for every turn on a real route
  park(roadPos[2] + 0.5, roadPos[2] + 20);
  setWaypoint(roadPos[11] + 15, roadPos[12] - 8); step();
  let checked = 0;
  const r = WP.route;
  for (let k = 1; k + 1 < r.length; k++) {
    const ux = r[k][0] - r[k - 1][0], uz = r[k][1] - r[k - 1][1], vx = r[k + 1][0] - r[k][0], vz = r[k + 1][1] - r[k][1];
    if (Math.hypot(ux, uz) < 10 || Math.hypot(vx, vz) < 1 || k + 2 >= r.length) continue;   // (a corner right after a short step, and the last step off the road, aren't turns: see nextTurn)
    const h = Math.atan2(ux, uz), side = vx * -Math.cos(h) + vz * Math.sin(h);
    if (Math.abs(side) / Math.hypot(vx, vz) < 0.6) continue;
    const t2 = G.nextTurn(r.slice(k - 1), r[k - 1][0], r[k - 1][1]);
    if (t2.dir !== Math.sign(side)) fail(`turn ${k} on a real route is called ${t2.dir} but goes ${Math.sign(side)}`);
    checked++;
  }
  ok(`turn sides right: ${checked} turns on a real route match the game's right vector`);
});

/* 3. the strip, driving the route, arrival */
guard("drive to a place", () => {
  park(roadPos[2] + 0.5, roadPos[2] + 20);
  const target = places.find((p) => p.id === "racehq") || places[1];
  G.gpsTo(target.id); step();
  const s = strip();
  if (s.style.display !== "flex") fail("the GPS strip isn't showing");
  if (s.dataset.name !== target.name) fail(`the strip names ${s.dataset.name}, not ${target.name}`);
  if (Math.abs(+s.dataset.left - WP.left) > 1) fail("the strip's distance isn't the route's");
  if (!/^(Left|Right|Turn back) in \d|^Straight on|^Head for it/.test(s.dataset.line)) fail(`odd strip line: ${s.dataset.line}`);
  if (!/<svg/.test(s.innerHTML) || !s.innerHTML.includes(target.name)) fail("the strip has no arrow or name");
  console.log(`     strip: "${s.dataset.line}" · ${s.dataset.name} · ${s.dataset.left} m`);
  const path = WP.route.map((p) => p.slice()), plans0 = WP.plans, left0 = WP.left;
  let seg = 0, f = 0, frames = 0, lines = new Set(), worstUp = 0, prevTurn = null;
  while (seg + 1 < path.length && frames < 200 * 60 && WP.on) {
    const [ax, az] = path[seg], [bx, bz] = path[seg + 1], len = Math.hypot(bx - ax, bz - az) || 1e-6;
    f += 16 / 60;
    if (f > len) { f -= len; seg++; continue; }
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    park(ax + ux * f, az + uz * f, Math.atan2(ux, uz));
    step(); frames++;
    if (WP.on) {
      lines.add(s.dataset.line.replace(/\d.*/, ""));
      // (a reading of 10 m or less that jumps up is a turn reached: the next one takes over)
      const m2 = /in ([\d.]+) (k?m)/.exec(s.dataset.line);
      if (m2) { const d = +m2[1] * (m2[2] === "km" ? 1000 : 1); if (prevTurn != null && prevTurn > 10 && d > prevTurn && d - prevTurn < 30) worstUp = Math.max(worstUp, d - prevTurn); prevTurn = d; }
    }
  }
  console.log(`     drove ${left0.toFixed(0)} m in ${(frames / 60).toFixed(1)} s: lines seen ${[...lines].join(" / ")}`);
  if (WP.plans - plans0 > 0) fail(`following the route re-planned it ${WP.plans - plans0} times`);
  if (worstUp > 12) fail(`the distance to the next turn went up by ${worstUp.toFixed(0)} m while driving toward it`);
  if (WP.on) fail("arriving didn't clear the GPS");
  const msg = ui.msgRef.current.textContent || ui.msgRef.current.innerHTML;
  if (!msg.includes("ARRIVED · " + target.name)) fail(`arrival said "${msg}"`);
  step();
  if (s.style.display !== "none") fail("the strip stayed up after arriving");
  if (!fails) ok(`drove to ${target.name}: no re-plans, turn calls ${[...lines].length} kinds, arrival named, strip gone`);
});

/* 4. clearing, map clicks, minimap off */
guard("clear", () => {
  park(roadPos[2] + 0.5, roadPos[2] + 20);
  G.gpsTo("pd"); step(); G.gpsClear(); step();
  if (WP.on || WP.name || strip().style.display !== "none") fail("clearing left the GPS on");
  G.gpsTo("pd"); setWaypoint(roadPos[6], roadPos[6] + 30); step();
  if (WP.name || WP.placeId) fail("a map click kept the old place's name");
  if (strip().dataset.name !== "WAYPOINT") fail("a map-click waypoint isn't labelled WAYPOINT");
  ui.cfgRef.current = { ...ui.cfgRef.current, minimap: false }; step();
  if (strip().style.display !== "none") fail("the strip shows with the minimap off");
  ui.cfgRef.current = { ...ui.cfgRef.current, minimap: true }; step();
  if (strip().style.display !== "flex") fail("the strip didn't come back with the minimap");
  ok("clear, map click and the minimap setting all behave");
});

/* 5. straight-line routes: the arrow points at the spot */
guard("direct", () => {
  const save = { on: WP.on, route: WP.route, direct: WP.direct, x: WP.x, z: WP.z };
  Object.assign(WP, { on: true, direct: true, x: 50, z: 0, route: [[0, 0], [50, 0]], left: 50 });
  G.stepGps({ x: 0, z: 0 }, 0);   // facing +z; +x is on your left
  const a = /rotate\((-?\d+)deg\)/.exec(strip().innerHTML);
  if (!a || +a[1] !== -90) fail(`the arrow to a spot on your left turns ${a && a[1]} degrees (want -90)`);
  G.stepGps({ x: 0, z: 0 }, Math.PI / 2);   // now facing it
  const b = /rotate\((-?\d+)deg\)/.exec(strip().innerHTML);
  if (!b || Math.abs(+b[1]) > 1) fail(`facing the spot the arrow turns ${b && b[1]} degrees`);
  Object.assign(WP, save);
  ok("a straight-line route's arrow points at the spot");
});

/* 6. cost per frame */
guard("cost", () => {
  park(roadPos[2] + 0.5, roadPos[2] + 20); G.gpsTo("arena"); step();
  const t0 = performance.now();
  for (let i = 0; i < 20000; i++) G.stepGps({ x: car.pos.x + (i % 7), z: car.pos.z }, 0);
  const us = ((performance.now() - t0) / 20000) * 1000;
  console.log(`     GPS strip: ${us.toFixed(1)} µs per frame`);
  if (us > 40) fail(`the GPS strip costs ${us.toFixed(0)} µs a frame (budget 40)`);
  G.gpsClear();
});

/* 7. local only */
guard("local", () => {
  const src = readFileSync(new URL("../src/game/gps.js", import.meta.url), "utf8");
  if (/from "\.\/(23|31)-/.test(src) || /netSend|netEvent|netDirect/.test(src)) fail("gps.js talks to the online code");
  for (const f of ["23-online.js", "31-online-sync.js"]) if (/gps|\bWP\b/i.test(readFileSync(new URL("../src/game/" + f, import.meta.url), "utf8"))) fail(`${f} mentions the GPS`);
  ok("the GPS never goes online");
});

/* 8. the full-map places list renders */
await (async () => {
  try {
    const { createServer } = await import("vite");
    const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
    try {
      const React = await import("react");
      const { renderToString } = await import("react-dom/server");
      const { GpsPanel } = await vite.ssrLoadModule("/src/ui/GpsPanel.jsx");
      const SG = await vite.ssrLoadModule("/src/game/gps.js");
      const html = renderToString((React.default || React).createElement(GpsPanel, { open: true, glassStyle: {} }));
      const n = (html.match(/data-place=/g) || []).length;
      const want = SG.mapPlaces().length;   // R82: the list shows the places with something to do; that copy of the game isn't built, so it has fewer
      if (n !== want) fail(`the map list shows ${n} places, not ${want}`);
      if (!html.includes("RACE HQ") || !html.includes("GPS")) fail("the map list is missing its title or a place");
      const shut = renderToString((React.default || React).createElement(GpsPanel, { open: false, glassStyle: {} }));
      if (shut) fail("the list renders with the map closed");
      const { default: DD } = await vite.ssrLoadModule("/src/DriftDistrict.jsx");
      const page = renderToString((React.default || React).createElement(DD));
      if (!page.includes("pick a place or click the map for GPS")) fail("the map header doesn't mention picking a place");
      if (!fails) ok(`the full map lists ${n} places; the game renders`);
    } finally { await vite.close(); }
  } catch (e) { fail(`render: ${e.stack || e.message}`); }
})();

console.log(fails ? `\n${fails} GPS check(s) failed` : "\nall GPS checks passed");
process.exit(fails ? 1 : 0);
