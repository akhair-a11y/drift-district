// check:jobmap (A-signs, Dec 21): the job map. Headless, real game code (the built city, the real mission files).
//  1. every job start the game registers (robbery houses, holdups, contracts, exports, trucks, the jewelry shop and the
//     bank, courier / smuggling / cargo, labs, turf, rescues, hostages, the base raid, heist preps and finales,
//     getaways, the side-job circles) is a GPS place with the use "job", a Jobs type and its group's icon, named after
//     its mission, at the activity's own start; plain minigames stay Activities; the fence is a job place too
//  2. the map and the GPS list show only the jobs you can take now (level-1 jobs before the board loads; then the
//     board's own status: locked, cooling down or taken jobs are left off), and only while the JOBS layer is on;
//     a job the GPS routes to stays pinned; the layer is remembered on this browser
//  3. search finds jobs by contact, kind and name; the type list has the Jobs groups
//  4. the full map re-reads its pins when the layer flips (32-maps.js), and the GPS panel renders the toggle
//  5. guests see the same jobs a guest can take (no sign-in needed); the leaderboard screen is pinned only while it
//     has something to show; property lines for stage 39 (guardArea) come from the map's plots
//   npm run check:jobmap
import { readFileSync } from "node:fs";

const { bootGame } = await import("./headless.mjs");
await bootGame();
const mem = new Map();   // headless.mjs's localStorage forgets everything: a working one for the layer
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const GPS = await import("../src/game/gps.js");
const ACT = await import("../src/game/activity.js");
const CAT = await import("../src/game/missions/catalogue.js");
const FN = await import("../src/game/fence.js");
const { NEWMAP } = await import("../src/game/map-mode.js");

let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const expect = (c, msg) => (c ? ok(msg) : fail(msg));

if (!NEWMAP) { console.log("old map: no job places there (robbery plots and job spots are new-map only); nothing to check"); process.exit(0); }

// the job files register a moment after boot (minigames.js imports them); the board (missions/engine.js) loads lazily
GPS.gpsPlaces();
for (let t = 0; t < 120 && !ACT.ACT_DEFS.some((q) => q.id === "dock-consignment"); t++) await new Promise((r) => setTimeout(r, 100));
const all0 = GPS.gpsPlaces();

/* 1. every job start is a job place */
const real = CAT.allMissions().filter((m) => !m.test && m.minigame === m.id);
const acts = new Map(ACT.actGpsPlaces().map((p) => [p.id, p]));
let missing = 0;
for (const m of real) {
  const p = all0.find((q) => q.id === "act:" + m.id);
  if (!acts.has("act:" + m.id)) continue;   // a job with no start on this map (none today)
  if (!p) { missing++; fail(`${m.id} has no GPS place`); continue; }
  const a = acts.get("act:" + m.id).at(), b = p.at();
  if (p.use !== "job" || !p.type.startsWith("Jobs · ") || p.group !== "Jobs" || p.name !== m.name.toUpperCase() || Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5) { missing++; fail(`${m.id}: ${JSON.stringify({ use: p.use, type: p.type, name: p.name })}`); }
}
expect(!missing && real.length >= 45, `${real.length} jobs from the catalogue, each a job place at its start, named after its mission`);
const kindOf = (id) => all0.find((p) => p.id === "act:" + id);
const want = { "rob-linden": "Robberies", "hold-pike": "Robberies", "jewel-marina": "Robberies", "bank-branch": "Robberies", "truck-midtown": "Robberies",
  "vault-meridian": "Heists", "prep-vault-van": "Heists", "base-raid": "Heists", "prison-break": "Heists", "lab-drycreek": "Turf", "turf-neon": "Turf",
  "hit-ledger": "Contracts", "export-sedan": "Street", "courier-uptown": "Street", "smuggle-east": "Street", "cargo-towers": "Street",
  "hostage-walkup": "Street", "getaway-casino": "Street", "sj-taxi": "Side jobs", "sj-fire": "Side jobs" };
const wrong = Object.entries(want).filter(([id, k]) => !kindOf(id) || kindOf(id).type !== "Jobs · " + k);
expect(!wrong.length, "each kind of job gets its group (robberies, heists, turf, contracts, street, side jobs): " + (wrong.map(([id]) => id + "=" + (kindOf(id) || {}).type).join(", ") || "all right"));
const icons = new Map();
for (const p of all0.filter((q) => q.use === "job")) { if (icons.has(p.type) && icons.get(p.type) !== p.icon && p.type !== "Jobs · Street") fail(`${p.type} has two icons`); icons.set(p.type, p.icon); }
const used = new Set(all0.filter((q) => q.use && !GPS.JOB_USES.has(q.use)).map((q) => q.icon));
expect([...icons.values()].every((i) => !used.has(i)) && new Set(icons.values()).size >= 5, `${new Set(icons.values()).size} job icons, none shared with the other places`);
expect(["bounty", "holdout", "heist", "casino", "range"].every((id) => (kindOf(id) || {}).use === "activity"), "plain minigames (Bounty Board, Last Stand, the Meridian Job, the casino, the range) stay Activities");
const fence = all0.find((p) => p.id === "fence");
expect(!!fence && fence.use === "fence" && FN.atFence(...fence.at()), "the fence is a job place at its back door");

/* 2. what the map shows */
GPS.setJobLayer(true);
let shown = GPS.mapPlaces();
const jobsOn = shown.filter((p) => GPS.JOB_USES.has(p.use));
const { minRepOf } = await import("../src/game/missions/contacts.js");
const lvl = (p) => { const m = CAT.allMissions().find((q) => "act:" + q.id === p.id); return m ? minRepOf(m) : 1; };
expect(jobsOn.length >= 15 && jobsOn.every((p) => lvl(p) <= 1) && jobsOn.length === GPS.jobCount(), `JOBS on: ${jobsOn.length} jobs you can take now (level 1), the count the toggle shows`);
expect(!shown.some((p) => p.id === "act:rob-carver" || p.id === "act:base-raid"), "jobs locked by reputation stay off the map");
GPS.setJobLayer(false);
expect(mem.get("dd-map-jobs") === "0" && GPS.jobLayer === false, "the layer is remembered on this browser");
shown = GPS.mapPlaces();
expect(!shown.some((p) => GPS.JOB_USES.has(p.use)) && shown.some((p) => p.use === "activity") && shown.some((p) => p.use === "guns"), "JOBS off: no job pins; the other places stay");
expect(GPS.gpsTo("act:base-raid") && GPS.mapPlaces().some((p) => p.id === "act:base-raid"), "a job the GPS routes to stays pinned, even locked and with the layer off");
GPS.gpsClear();
GPS.setJobLayer(true);
// the board's own status once it has loaded: a cooling-down or taken job leaves the map, an unlocked one joins it
for (let t = 0; t < 100; t++) { GPS.gpsPlaces(); const e = await import("../src/game/missions/engine.js"); if (e.missions) break; await new Promise((r) => setTimeout(r, 50)); }
const E = await import("../src/game/missions/engine.js");
const realList = E.missions.missionList;
E.missions.missionList = (o) => realList(o).map((r) => (r.id === "rob-linden" ? { ...r, status: "cooldown" } : r.id === "rob-carver" ? { ...r, status: "ready" } : r));
shown = GPS.mapPlaces();
expect(!shown.some((p) => p.id === "act:rob-linden") && shown.some((p) => p.id === "act:rob-carver"), "after the board loads, its status decides (a job cooling down leaves, an unlocked one joins)");
E.missions.missionList = realList;
expect(GPS.mapPlaces().some((p) => p.id === "act:rob-linden"), "guests see the jobs a guest can take (no sign-in needed)");

/* 3. search */
shown = GPS.mapPlaces();
const nadia = GPS.filterPlaces(shown, "nadia voss");
expect(nadia.length >= 3 && nadia.every((p) => p.use === "job"), `searching a contact finds their jobs (${nadia.length} for Nadia Voss)`);
expect(GPS.filterPlaces(shown, "robbery").some((p) => p.id === "act:rob-linden") && GPS.filterPlaces(shown, "taxi").some((p) => p.id === "act:sj-taxi")
  && GPS.filterPlaces(shown, "", "Jobs · Turf").length >= 2 && GPS.filterPlaces(shown, "fence").some((p) => p.id === "fence"), "search by kind or name and the Jobs type filter work");

/* 4. the map and the panel */
const maps = readFileSync(new URL("../src/game/32-maps.js", import.meta.url), "utf8");
expect(/placesSeen !== placesVersion\) \{ placesSeen = placesVersion; mapPlaces = playablePlaces\(\)/.test(maps), "the full map re-reads its pins when the layer flips");
const v0 = GPS.placesVersion; GPS.setJobLayer(false); GPS.setJobLayer(true);
expect(GPS.placesVersion === v0 + 2, "each flip tells the map");
/* 5. leaderboards and property lines */
const PZ = await import("../src/game/plaza-screen.js");
const lb = () => GPS.mapPlaces().find((p) => p.id === "boards");
expect(!lb(), "an offline guest gets no leaderboard pin (nothing on the screen)");
PZ.boards.data = { boards: [] };
const { account } = await import("../src/game/account.js");
const was = { state: account.state, guest: account.guest };
Object.assign(account, { state: "signed", guest: false });
const p = lb(), sp = PZ.screenSpot();
expect(!!p && Math.hypot(p.at()[0] - sp.x, p.at()[1] - sp.z) < 0.5 && p.type === "Leaderboards", "signed in with an answer: the leaderboard screen is pinned at the plaza");
Object.assign(account, was); PZ.boards.data = null;
const PS = await import("../src/game/property-signs.js");
const PD = await import("../src/game/property-data.js");
const { RES } = await import("../src/game/dense-residential.js");
PD.resolveDoors(PD.plotsFrom(RES));
const guarded = PD.PROPERTIES.filter(PD.isGuarded);
const areas = guarded.map((h) => [h, PS.guardArea(h.id), PS.guardedLine(h.id), PD.doorOf(h.id)]);
expect(areas.every(([, a, l, dr]) => a && l && l.contains(a.center.x, a.center.z) && a.propertyRadius >= 6 && Math.hypot(dr.x - a.center.x, dr.z - a.center.z) <= a.propertyRadius + 1.5)
  && PS.guardArea("motel") === null && PS.guardArea("apt-ridge-1") === null, `${guarded.length} guarded homes have property lines and guard circles for stage 39 (none for safe homes)`);

// the panel last: its copy of the game (vite) loads the job files too
try {
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const React = await import("react");
    const { renderToString } = await import("react-dom/server");
    const { GpsPanel } = await vite.ssrLoadModule("/src/ui/GpsPanel.jsx");
    const html = renderToString((React.default || React).createElement(GpsPanel, { open: true, glassStyle: {} }));
    expect(/data-jobs-layer="on"/.test(html) && /JOBS/.test(html), "the GPS panel shows the JOBS toggle (on by default)");
  } finally { await vite.close(); }
} catch (e) { fail("panel render: " + (e.stack || e.message)); }

if (bad) { console.log(`\ncheck:jobmap FAILED (${bad})`); process.exit(1); }
console.log("\ncheck:jobmap passed");
process.exit(0);
