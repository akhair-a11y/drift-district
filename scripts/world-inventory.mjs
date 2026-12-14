// World inventory (diagnostic): every functional place in the current city with where it is, for the map
// redevelopment (stage 27). Prints a markdown table.   node scripts/world-inventory.mjs
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const B = m["01"];
const r1 = (v) => Math.round(v);
const rows = [];
const add = (kind, name, x, z, note = "") => rows.push({ kind, name, x: r1(x), z: r1(z), blk: `${B.blockIdx(x)},${B.blockIdx(z)}`, note });
for (const k in B.special) { const [i, j] = k.split(",").map(Number); add("special block", B.special[k], B.bcen(i), B.bcen(j)); }
const { LANDMARKS } = await import("../src/game/city-districts.js");
for (const k in LANDMARKS) { const [i, j] = k.split(",").map(Number); add("landmark", LANDMARKS[k].label, B.bcen(i), B.bcen(j)); }
const GPS = await import("../src/game/gps.js");
for (const p of GPS.gpsPlaces()) { const xz = p.at(); if (xz) add("gps place", p.name, xz[0], xz[1], p.id); }
const AP = await import("../src/game/activity-places.js");
for (const p of AP.allPlaces()) add("minigame", p.name, p.x, p.z, p.id);
const LF = await import("../src/game/lifts.js");
for (const l of LF.LIFTS) add("lift", l.name || "lift", l.x, l.z, `to y ${l.to ? r1(l.to.y) : "-"}`);
for (const p of LF.PADS) add("roof pad", "rooftop helipad", p.x, p.z, `y ${r1(p.y)}`);
const V = m["04"]; for (const p of V.HELIPADS) add("helipad", "helipad", p.x, p.z);
const P13 = m["13"]; for (const s of P13.STATIONS || []) add("police station", s.name || "station", s.x, s.z);
const RN = await import("../src/game/road-net.js");
for (const S of RN.NET.sections) { const r = RN.sectionRect(S); add("stage 27 section", S.name, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2); }
console.log("| kind | name | x | z | block | note |\n|---|---|---|---|---|---|");
for (const r of rows) console.log(`| ${r.kind} | ${r.name} | ${r.x} | ${r.z} | ${r.blk} | ${r.note} |`);
console.error(`${rows.length} rows`);
process.exit(0);
