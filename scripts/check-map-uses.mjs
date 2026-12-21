// check:mapuses (R82, owner Dec 20): the full map and the GPS search show only places where you can do something.
// Headless, real game code. For every place the map pins and the GPS lists (gps.js mapPlaces), this check finds the
// thing you do there in the game itself, on its own, not from the place's name or its use field:
//   race      the Race HQ start ring            tune     Ayan Autos (the garage and its slots)
//   clothes   the clothes store                 guns     a gun shop with its buying ring
//   respray   the respray garage                wrestle  the wrestling arena
//   heli      a flyable helicopter on its pad   lift     a lift that goes up to a roof
//   activity  a registered minigame start       boat     a drivable boat waiting there
//   tank      the tank yard's bays              jumps    drivable jump ramps (at least 3)
//   plates    a Clean Plates registration ring  chop     the chop shop's ring (35.2, signed-in players only)
//   job       a registered job start (a mission's activity, or a side-job circle)   fence  the robbery fence's spot
//   home      a guarded home's door (34.4)      boards   the plaza's leaderboard screen (40.1, signed in / online)
// It also proves the places with nothing to do (police stations, food counters, landmarks, plain buildings, lake
// shores) are kept off the map and out of the search, that the map and the GPS panel read mapPlaces, and it prints
// the list of places kept and left off.   npm run check:mapuses
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const GPS = await import("../src/game/gps.js");
const ACT = await import("../src/game/activity.js");
const GS = await import("../src/game/gunshop.js");
const LF = await import("../src/game/lifts.js");
const BT = await import("../src/game/boat.js");
const TY = await import("../src/game/tank-yard.js");
const WR = await import("../src/game/38-wrestling.js");
const RC = await import("../src/game/26-race-core.js");
const GA = await import("../src/game/17-garage-style.js");
const CB = await import("../src/game/02-city-build.js");
const DK = await import("../src/game/decks.js");
const RG = await import("../src/game/car-register.js");   // 35.2 shops (signed-in players' map only)
const FN = await import("../src/game/fence.js");
const PDATA = await import("../src/game/property-data.js");
const PZ = await import("../src/game/plaza-screen.js");
const V = m["04"], PH = m["13"];
const { NEWMAP } = await import("../src/game/map-mode.js");
// the job starts register a moment after boot (minigames.js loads the mission files): wait for them (job map)
ACT.actGpsPlaces();
for (let t = 0; NEWMAP && t < 100 && !ACT.ACT_DEFS.some((q) => q.id === "dock-consignment"); t++) await new Promise((r) => setTimeout(r, 100));

let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const d = (a, x, z) => Math.hypot(a[0] - x, a[1] - z);

// each use, checked against the game's own systems at the place's spot
const VERIFY = {
  car: () => !!V.ownCar,
  race: (xz) => RC.RACE && d(xz, RC.RACE.ring.x, RC.RACE.ring.z) < 3,
  tune: (xz) => GA.GARAGE && GA.GARAGE.slots && GA.GARAGE.slots.length > 0 && d(xz, GA.GARAGE.x, GA.GARAGE.z) < 3,
  clothes: (xz) => GA.STYLE && d(xz, GA.STYLE.x, GA.STYLE.z) < 3,
  guns: (xz) => GS.GUNSHOPS.some((g) => Number.isFinite(g.rx) && d(xz, g.rx, g.rz) < 15),
  respray: (xz) => PH.RESPRAY && d(xz, PH.RESPRAY.x, PH.RESPRAY.z) < 5,
  wrestle: (xz) => WR.arena && d(xz, WR.arena.cx, WR.arena.cz) < 30,
  heli: (xz) => V.HELIPADS.some((p) => p.v && p.v.isHeli && d(xz, p.x, p.z) < 15),
  lift: (xz) => LF.LIFTS.some((l) => l.to && l.to.y > l.y + 2 && d(xz, l.x, l.z) < 2),
  activity: (xz, p) => ACT.ACT_DEFS.some((q) => "act:" + q.id === p.id) && ACT.actGpsPlaces().some((q) => q.id === p.id),
  boat: (xz) => BT.BOATS.some((v) => v.isBoat && d(xz, v.pos.x, v.pos.z) < 60),
  tank: (xz) => TY.YARD && TY.YARD.bays.length > 0 && TY.YARD.bays.every((b) => d(xz, b.x, b.z) < 40),
  plates: (xz) => RG.SHOPS.some((q) => q.kind === "plates" && d(xz, q.x, q.z) < 3 && RG.shopAt(q.x, q.z) === q),
  chop: (xz) => RG.SHOPS.some((q) => q.kind === "chop" && d(xz, q.x, q.z) < 3 && RG.shopAt(q.x, q.z) === q),
  job: (xz, p) => ACT.ACT_DEFS.some((q) => "act:" + q.id === p.id) && ACT.actGpsPlaces().some((q) => q.id === p.id && d(xz, ...q.at()) < 1)
    && !!GPS.jobOfActivity(p.id.slice(4)),
  fence: (xz) => FN.atFence(xz[0], xz[1]),
  home: (xz, p) => { const dr = PDATA.doorOf(p.id.slice(5)); return !!dr && PDATA.isGuarded(PDATA.PROPERTY[p.id.slice(5)]) && d(xz, dr.x, dr.z) < 3; },
  boards: (xz) => PZ.boardsWanted() && !!PZ.boards.data && d(xz, PZ.screenSpot().x, PZ.screenSpot().z) < 3,
  jumps: (xz) => CB.ramps.filter((r) => d(xz, r.x, r.z) < 35).length
    + DK.DECKS.filter((q) => q.ya !== q.yb && d(xz, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2) < 35).length >= 3,
};

const all = GPS.gpsPlaces(), shown = GPS.mapPlaces();
if (shown.length < (NEWMAP ? 40 : 20)) fail(`only ${shown.length} places on the map`);
for (const p of shown) {
  const xz = p.at();
  if (!VERIFY[p.use]) { fail(`${p.name} has an unknown use "${p.use}"`); continue; }
  if (!xz) { if (p.id !== "mycar") fail(`${p.name} has no spot`); continue; }
  if (!VERIFY[p.use](xz, p)) fail(`${p.name} (${p.use}): nothing to ${GPS.USES[p.use]} there in the game`);
}
ok(`${shown.length} map places, each with something to do there, checked in the game`);

// the places with nothing to do stay off the map and out of the search
const offIds = new Set(all.filter((p) => !p.use).map((p) => p.id));
for (const id of ["pd", "precinct", "lake:mirror", "site:stadium", "site:amphi", "site:spire", "site:bank", "site:casino", "site:precinct"])
  if (all.some((p) => p.id === id) && !offIds.has(id)) fail(`${id} is still on the map`);
for (const p of all) if ((p.id.startsWith("shore:") || p.id.startsWith("lm") || p.id.startsWith("lake:")) && p.use) fail(`${p.name} is on the map with nothing to do`);
if (shown.some((p) => !p.use)) fail("a place with no use is on the map");
for (const [query, want, not] of [["police", null, "pd"], ["boat", NEWMAP ? "dock:lakemarina" : null, null], ["helicopter", "helipads", null], ["ammo", "guns", null], ["tacos", null, "shore:beach-taco-stop"]]) {
  const r = GPS.filterPlaces(shown, query);
  if (want && !r.some((p) => p.id === want)) fail(`searching "${query}" doesn't find ${want}`);
  if (not && r.some((p) => p.id === not)) fail(`searching "${query}" still finds ${not}`);
}
// every minigame, helicopter, gun shop, lift and boat dock the game has is on the map (nothing playable left off)
for (const p of all) if (!p.use && (p.id.startsWith("act:") || p.id.startsWith("heliport") || p.id === "guns" || (p.id === "guns2" && GS.GUNSHOPS[1]) || p.id.startsWith("lift"))) fail(`${p.name} is playable but off the map`);
for (const v of BT.BOATS) if (!shown.some((p) => p.use === "boat" && d(p.at(), v.pos.x, v.pos.z) < 60)) fail(`a boat at ${v.pos.x.toFixed(0)}, ${v.pos.z.toFixed(0)} has no map place`);
ok(`${offIds.size} places left off the map and the search; every minigame, helicopter, gun shop, lift and boat is on it`);

// the full map's pins and the GPS panel read mapPlaces
const maps = readFileSync(new URL("../src/game/32-maps.js", import.meta.url), "utf8"), panel = readFileSync(new URL("../src/ui/GpsPanel.jsx", import.meta.url), "utf8");
if (!/mapPlaces = mapOpen \? playablePlaces\(\)/.test(maps)) fail("the full map doesn't pin mapPlaces");
if (!/open \? mapPlaces\(\)/.test(panel) || /gpsPlaces/.test(panel)) fail("the GPS panel doesn't list mapPlaces");
const { layoutPins } = await import("../src/game/32-maps.js");
const pins = layoutPins(shown.filter((p) => p.id !== "mycar"), (x) => 2400 + x * 2, (z) => 2400 + z * 2, 4800, 4800, 5);
for (const a of pins) if (!a.p.use) fail(`pin ${a.p.name} has no use`);
ok(`the full map pins (${pins.length} at full zoom) and the GPS panel use the playable list`);

console.log("KEPT " + shown.map((p) => `${p.name} (${p.use})`).join("; "));
console.log("OFF  " + all.filter((p) => !p.use).map((p) => p.name).join("; "));
if (bad) { console.log(`\ncheck:mapuses FAILED (${bad})`); process.exit(1); }
console.log("\ncheck:mapuses passed");
process.exit(0);
