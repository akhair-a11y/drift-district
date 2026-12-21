import { homePins } from "./property-signs.js";
import { shoreCounters } from "./waterfront.js";
// GPS (stage 18.4), built on the stage 8 waypoint (waypoint.js: road routes, minimap and full-map route,
// light beacon, cleared on arrival). This file adds named places you can pick from the full map, the
// destination's name, and the turn-by-turn strip over the minimap: where the route goes next, how far
// to the next turn and to the destination. Everything stays local to each player.
import { ui } from "./ctx.js";
import { bcen, STYLE_NAME } from "./01-city-layout.js";
import { landmarkAt, siteXZ } from "./world-sites.js";
import { HELIPADS, ownCar } from "./04-vehicles.js";
import { PD, PRECINCT } from "./13-police-heli-hq.js";
import { GARAGE, STYLE } from "./17-garage-style.js";
import { GUNSHOP, GUNSHOPS } from "./gunshop.js";
import { RACE } from "./26-race-core.js";
import { mapView } from "./32-maps.js";
import { LANDMARKS } from "./city-districts.js";
import { LIFTS } from "./lifts.js";
import { actGpsPlaces } from "./activity.js";
import { NET, sectionRect } from "./road-net.js";
import { worldGpsPlaces } from "./world-gps.js";
import { WP, WP_COL, clearWaypoint, setWaypoint } from "./waypoint.js";
import { BOAT_SPOTS, DOCKS } from "./boat-docks.js";
import { YARD } from "./tank-yard.js";
import { ramps } from "./02-city-build.js";
import { DECKS } from "./decks.js";
import { WORLD } from "./world-net.js";
import { regGpsPlaces } from "./car-register.js";
import { missionByMinigame } from "./missions/catalogue.js";   // pure data (activity.js imports it too)
import { contactName, minRepOf } from "./missions/contacts.js";
import { FENCE, atFence, fencePlace, fenceSpot } from "./fence.js";
import { boards, boardsWanted, screenSpot } from "./plaza-screen.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.max(0, Math.round(m / 10) * 10) + " m");

// R82 (owner, Dec 20): the full map and the GPS search show only places where you can do something. Every named
// place gets a use: the thing you do there (USES below), or none. gpsPlaces() is the full list of named places (routes,
// checks, the world inventory); mapPlaces() is what the map pins, labels and searches: only the places with a use.
// A use comes from the game's own data wherever it can (a gun shop's buying ring, a helicopter on its pad, a boat at its
// dock, a lift that goes up, a tank bay, a registered minigame), so a place gets its marker back by itself once
// something playable is built there. check:mapuses proves every marker points at something usable.
export const USES = {
  home: "guarded property",
  car: "your car", race: "races", tune: "customize your car", clothes: "clothes and looks", guns: "weapons and ammo",
  respray: "respray: fix the car, lose the police", wrestle: "wrestling", heli: "fly a helicopter", lift: "lift to the roof",
  activity: "minigame", boat: "take a boat", tank: "take a tank", jumps: "stunt ramps",
  plates: "register a stolen car", chop: "sell a stolen car",   // 35.2 (car-register.js; signed-in players only)
  job: "start a job", fence: "sell robbery valuables", boards: "see the leaderboards",   // job map (A-signs, Dec 21)
};

/* ---------------- Job map (A-signs, Dec 21): job starts on the full map and in the GPS list ----------------
   Every job start the game registers (robbery houses, holdup stores, contract corners, export bays, truck meeting
   spots, the jewelry shop and the bank, courier / smuggling / cargo starts, labs, turf corners, rescues, hostages, the
   base raid, heist preps and finales, getaways, the side-job circles) is a place with the use "job", plus the fence.
   Icons follow the job board's groups (JobMenu.jsx: Robberies store, Heists vault, Street jobs package, Turf flag,
   Bounties / Contracts target; side jobs a briefcase), all in the jobs' gold. To keep the map clean (R82, the owner's
   clean layout) the map and the GPS list show only the jobs you can take now (the board's own status: not locked by
   reputation, not cooling down or taken by another crew; before the board has loaded, level-1 jobs), and only while
   the JOBS layer is on (the toggle at the top of the GPS panel, on by default, remembered on this browser). A job the
   GPS is routing to stays pinned either way. Guests see the same jobs a guest can take. Contacts work by phone (no
   place in the world), so each job pin carries its contact's name in the search instead. */
export const JOB_USES = new Set(["job", "fence"]);
const JOB_COL = "#ffc23d";
const JOB_LOOK = {
  Robberies: ["Jobs · Robberies", "robbery rob house holdup store jewelry bank armored truck loot", "M2 6L3 2H13L14 6ZM2 6V14H14V6M6 14V10H10V14"],
  Heists: ["Jobs · Heists", "heist prep finale vault raid rescue convoy prison base", "M2 2H14V14H2ZM8 5A3 3 0 1 1 7.99 5M8 8L10 6M4 14V15M12 14V15"],
  "Street jobs": ["Jobs · Street", "street courier smuggling cargo export getaway hostage delivery", "M8 1L14 4V12L8 15L2 12V4ZM2 4L8 7L14 4M8 7V15"],
  Turf: ["Jobs · Turf", "turf gang lab corner war", "M4 14V2M4 2H13L11 5L13 8H4M2 14H8"],
  Bounties: ["Jobs · Contracts", "bounty contract hit target", "M8 2A6 6 0 1 1 7.99 2M8 5.5A2.5 2.5 0 1 1 7.99 5.5M8 1V3M8 13V15M1 8H3M13 8H15"],
  Racing: ["Jobs · Street", "race racing driving", "M8 1L14 4V12L8 15L2 12V4ZM2 4L8 7L14 4M8 7V15"],
  "Side jobs": ["Jobs · Side jobs", "side job taxi ambulance firefighter fire vigilante service", "M2 5H14V13H2ZM6 5V3H10V5M2 9H14"],
};
JOB_LOOK.Contracts = JOB_LOOK.Bounties;
const lookOf = ([type, words, icon], color = JOB_COL) => [null, type, "job jobs " + words, color, icon];
// the job an activity start runs as: { kind, mission } (a side job has no mission), or null for a plain minigame
export function jobOfActivity(id) {
  if (typeof id !== "string") return null;
  if (id.startsWith("sj-")) return { kind: "Side jobs", mission: null };
  const m = missionByMinigame(id);
  if (!m || m.id !== id) return null;   // BOUNTY BOARD, LAST STAND, THE MERIDIAN JOB: minigames first (Activities)
  return { kind: m.tab === "Contracts" ? "Contracts" : JOB_LOOK[m.group] ? m.group : "Street jobs", mission: m };
}
// which jobs you can take now: the board's own list (missions/engine.js, loaded lazily like the board), else level 1
let engine = null, engineAsked = false;
function jobStatuses() {
  if (!engineAsked) { engineAsked = true; import("./missions/engine.js").then((m) => { engine = m.missions; placesVersion++; }).catch(() => { /* no board */ }); }
  try { return engine ? new Map(engine.missionList().map((r) => [r.id, r.status])) : null; } catch { return null; }
}
const canTake = (st, m) => !m || (st ? ["ready", "active"].includes(st.get(m.id)) : minRepOf(m) <= 1);
const LAYER_KEY = "dd-map-jobs";
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export let jobLayer = (() => { try { return store()?.getItem(LAYER_KEY) !== "0"; } catch { return true; } })();
// bumped when what the map should pin changes (the JOBS toggle, the board loading): 32-maps.js re-reads mapPlaces
export let placesVersion = 0;
export function setJobLayer(on) {
  jobLayer = !!on; placesVersion++;
  try { store()?.setItem(LAYER_KEY, jobLayer ? "1" : "0"); } catch { /* no storage */ }
  return jobLayer;
}
// places built round jump ramps you can drive (a place counts only while its ramps are really there: jumpsAt)
export const JUMP_SITES = ["stunt", "skatepark", "dirtbike"];
const near = (list, x, z, r) => list.filter((q) => Math.hypot(q.x - x, q.z - z) < r);
// drivable ramps at a place: the stunt ramps (02-city-build addRamp) and sloped decks
export function jumpsAt(x, z, r = 35) {
  return near(ramps || [], x, z, r).length + DECKS.filter((d) => d.ya !== d.yb && Math.hypot((d.x0 + d.x1) / 2 - x, (d.z0 + d.z1) / 2 - z) < r).length;
}
export const boatsAt = (x, z, r = 40) => near(BOAT_SPOTS, x, z, r).length;
// where you walk onto a dock: past its middle on the side away from its boats (the shore end), so the GPS routes there
function dockFoot(D, bs) {
  if (!bs.length) return [D.x, D.z];
  const bx = bs.reduce((a, b) => a + b.x, 0) / bs.length, bz = bs.reduce((a, b) => a + b.z, 0) / bs.length;
  const dx = D.x - bx, dz = D.z - bz, L = Math.hypot(dx, dz) || 1, k = D.d / 2 + 3;
  return [D.x + (dx / L) * k, D.z + (dz / L) * k];
}
// the use of a named world site (new map): a boat waiting there, the tank yard's bays, or a stunt park's ramps
function siteUse(S) {
  const r = Math.max(S.w || 20, S.d || 20) / 2 + 10;
  if (boatsAt(S.x, S.z, r)) return "boat";
  if (S.id === "tankyard" && YARD && YARD.bays && YARD.bays.length) return "tank";
  if (JUMP_SITES.includes(S.id) && jumpsAt(S.x, S.z) >= 3) return "jumps";
  return "";
}

// the named places (same spots the full map labels), grouped for the list; x/z are read when you pick one
export function gpsPlaces() {
  const out = [
    { id: "mycar", name: "MY CAR", group: "You", use: "car", at: () => (ownCar && !ownCar.wreck ? [ownCar.pos.x, ownCar.pos.z] : null) },
    { id: "racehq", name: "RACE HQ", group: "Places", use: "race", at: () => [RACE.ring.x, RACE.ring.z] },
    { id: "ayan", name: "AYAN AUTOS", group: "Places", use: "tune", at: () => [GARAGE.x, GARAGE.z] },
    { id: "blonde", name: STYLE_NAME, group: "Places", use: "clothes", at: () => [STYLE.x, STYLE.z] },
    { id: "guns", name: "3INCH PUNISHER", group: "Places", use: "guns", at: () => (GUNSHOP ? [GUNSHOP.x, GUNSHOP.z0 - 2] : null) },
    { id: "guns2", name: "3INCH PUNISHER (LAKESHORE)", group: "Places", use: GUNSHOPS[1] ? "guns" : "", at: () => (GUNSHOPS[1] ? [GUNSHOPS[1].x, GUNSHOPS[1].z0 - 2] : null) },
    { id: "respray", name: "RESPRAY", group: "Places", use: "respray", at: () => siteXZ("respray") },
    { id: "arena", name: "DD ARENA", group: "Places", use: "wrestle", at: () => siteXZ("arena") },
    // the police stations are solid buildings (police come out of them, there's nothing to do there): no use
    { id: "pd", name: "POLICE HQ", group: "Places", at: () => [PD.x, PD.z] },
    { id: "precinct", name: "PRECINCT", group: "Places", at: () => [PRECINCT.x, PRECINCT.z] },
    { id: "helipads", name: "HELIPADS", group: "Places", use: HELIPADS && HELIPADS[0] && HELIPADS[0].v ? "heli" : "", at: () => [HELIPADS[0].x, (HELIPADS[0].z + HELIPADS[1].z) / 2] },
  ];
  (HELIPADS || []).slice(2).forEach((p, k) => out.push({ id: "heliport" + k, name: HELIPADS.length > 3 ? "HELIPORT " + (k + 1) : "HELIPORT", group: "Places", use: p.v ? "heli" : "", at: () => [p.x, p.z] }));
  // the street door of each rooftop lift (stage 19.2) and the parking garage (19.1)
  (LIFTS || []).forEach((l, k) => {
    if (!l.to || !(l.to.y > l.y + 2)) return;
    const nm = l.name === "garage" ? "PARKING GARAGE" : (l.name || "rooftop").toUpperCase() + " ROOF";
    out.push({ id: "lift" + k, name: nm, group: "Rooftops", use: "lift", at: () => [l.x, l.z] });
  });
  // minigames (stage 22) and job starts (the job map above)
  const st = jobStatuses();
  for (const p of actGpsPlaces()) {
    const j = jobOfActivity(p.id.slice(4)), m = j && j.mission;
    if (!j) { out.push({ ...p, use: "activity" }); continue; }
    out.push({ ...p, name: m ? m.name.toUpperCase() : p.name, group: "Jobs", use: "job", job: j.kind, open: canTake(st, m),
      contact: m ? contactName(m.contact) : "", look: lookOf(JOB_LOOK[j.kind]) });
  }
  // the fence (37.3): where a robbery crew sells the valuables; it's a job place too
  if (fencePlace()) out.push({ id: "fence", name: FENCE.name + " (FENCE)", group: "Jobs", use: "fence", open: true,
    look: lookOf(["Jobs · Robberies", "fence pawn sell valuables robbery", "M11 4H7A2 2 0 0 0 7 8H9A2 2 0 0 1 9 12H5M8 2V14"], FENCE.col),
    at: () => { const f = fenceSpot(); return f ? [f.x, f.z] : null; } });
  // 40.1: the plaza's leaderboard screen, while it has something to show (signed in, or in the shared world)
  let lb = null;
  try { lb = screenSpot(); } catch { lb = null; }
  if (lb) out.push({ id: "boards", name: "LEADERBOARDS", group: "Places", use: boardsWanted() && boards.data ? "boards" : "",
    look: [null, "Leaderboards", "leaderboard top players ranking crown weekly", "#c9b6ff", "M2 14V9H5V14M6.5 14V4H9.5V14M11 14V7H14V14M1 14H15"],
    at: () => [lb.x, lb.z] });
  out.push(...regGpsPlaces());   // 35.2: Clean Plates shops and the chop shop (signed in only)
  // the boats' docks (stage 28.2): one place per dock with a boat waiting at it
  for (const D of DOCKS) {
    const bs = near(BOAT_SPOTS, D.x, D.z, Math.max(D.w, D.d) + 10);
    out.push({ id: "dock:" + D.id, name: D.name, group: "Places", use: bs.length ? "boat" : "", at: () => dockFoot(D, bs) });
  }
  // the waterfront's food and shop counters: street people queue there, the player can't use them (no use)
  for (const stop of shoreCounters) out.push({
    id: "shore:" + stop.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name: stop.name, group: "Places", at: () => [stop.x, stop.z],
  });
  // the map makeover's named areas (stage 27): the spot a section names (a lookout, a beach), else its middle
  for (const S of NET.sections || []) {
    const r = sectionRect(S);
    out.push({ id: "sec:" + S.id, name: S.name, group: "City", at: () => S.gps || [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2] });
  }
  for (const key in LANDMARKS) {
    const lm = LANDMARKS[key];
    if (!lm.label) continue;
    const [i, j] = key.split(",").map(Number);
    out.push({ id: "lm" + key, name: lm.label, group: "City", at: () => { const L = landmarkAt(key); return [L.x, L.z]; } });
  }
  const byId = new Map((WORLD && WORLD.sites || []).map((S) => [S.id, S]));
  for (const p of worldGpsPlaces(out.map((p) => p.name.toUpperCase()))) {   // the new map's other named places (stage 27)
    const S = p.id.startsWith("site:") && byId.get(p.id.slice(5));
    out.push({ ...p, use: S ? siteUse(S) : "" });
  }
  out.push(...homePins());
  return out.map(describePlace);
}
// what the full map pins, labels and searches: the places where you can do something
// (job starts: only the ones you can take now, while the JOBS layer is on, or the one the GPS is routing to)
export function mapPlaces() {
  return gpsPlaces().filter((p) => p.use && (!JOB_USES.has(p.use) || (jobLayer && p.open) || (WP.on && WP.placeId === p.id)));
}
// how many job places the JOBS layer would add now (the GPS panel's toggle shows it)
export const jobCount = () => gpsPlaces().filter((p) => JOB_USES.has(p.use) && p.open).length;

// set the GPS to a named place (centres the full map on it too). Returns false if it can't be reached now.
export function gpsTo(id) {
  const p = gpsPlaces().find((q) => q.id === id);
  const xz = p && p.at();
  if (!xz) return false;
  setWaypoint(xz[0], xz[1]);
  WP.name = p.name; WP.placeId = id;
  if (mapView) { mapView.cx = xz[0]; mapView.cz = xz[1]; }
  return true;
}
export function gpsClear() { clearWaypoint(); WP.name = ""; WP.placeId = ""; }

// the next turn along the route: { dist (m from you), dir: -1 left / 1 right / 0 none before the end }
export function nextTurn(route, x, z, h = null) {   // h: the way you face, if known
  if (!route || route.length < 2) return { dist: 0, dir: 0 };
  // from where you are: if you're already past the route's first point (it trails the car a little), count from
  // your place along the first leg, so the distance to the turn only ever shrinks as you drive toward it
  const n = route.length, L01 = Math.hypot(route[1][0] - route[0][0], route[1][1] - route[0][1]);
  const t0 = L01 > 1e-6 ? ((x - route[0][0]) * (route[1][0] - route[0][0]) + (z - route[0][1]) * (route[1][1] - route[0][1])) / (L01 * L01) : 0;
  const cum = [t0 > 0 ? -Math.min(1, t0) * L01 : Math.hypot(route[0][0] - x, route[0][1] - z)];
  for (let k = 1; k < n; k++) cum.push(cum[k - 1] + Math.hypot(route[k][0] - route[k - 1][0], route[k][1] - route[k - 1][1]));
  // the point L metres along the route from its start (clamped to the ends)
  const at = (L) => {
    if (L <= cum[0]) return route[0];
    for (let k = 1; k < n; k++) if (cum[k] >= L) { const t = (L - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]); return [route[k - 1][0] + (route[k][0] - route[k - 1][0]) * t, route[k - 1][1] + (route[k][1] - route[k - 1][1]) * t]; }
    return route[n - 1];
  };
  // a corner is a turn when the way in (over the last WIN m) and the way out (the next WIN m) differ by 35 degrees or
  // more: a junction corner drawn as a few short bends (stage 27's curved roads) is one turn, a long sweep is none
  const WIN = 10;
  for (let k = 1; k + 1 < n; k++) {
    const [bx, bz] = route[k];
    // the short step from where you stand onto the road isn't a turn (but a corner just ahead of you while you drive
    // along the route's first leg is)
    if (k === 1 && cum[1] - cum[0] < 10 && !(h !== null && L01 > 0.5 && ((route[1][0] - route[0][0]) * Math.sin(h) + (route[1][1] - route[0][1]) * Math.cos(h)) / L01 > 0.7)) continue;
    const [ax, az] = at(Math.max(cum[0], cum[k] - WIN)), [cx, cz] = at(cum[k] + WIN);
    const ux = bx - ax, uz = bz - az, vx = cx - bx, vz = cz - bz;
    const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
    if (lu < 0.5 || lv < 0.5) continue;
    const cross = (-vx * uz + vz * ux) / (lu * lv), dot = (ux * vx + uz * vz) / (lu * lv);   // >0: v turns to the right of u
    if (dot < Math.cos((35 * Math.PI) / 180)) return { dist: cum[k], dir: cross > 0 ? 1 : -1, back: dot < -0.7 };
  }
  return { dist: cum[n - 1], dir: 0 };
}

// turn arrows (24x24): ahead, left, right, turn back, arrived
const ARROW = {
  0: "M12 3l6 7h-4v11h-4V10H6z",
  "-1": "M10 4l-7 6 7 6v-4h5a2 2 0 0 1 2 2v7h4v-7a6 6 0 0 0-6-6h-5z",
  1: "M14 4l7 6-7 6v-4H9a2 2 0 0 0-2 2v7H3v-7a6 6 0 0 1 6-6h5z",
  back: "M8 3L3 8l5 5V10h7a3 3 0 0 1 0 6h-3v4h3a7 7 0 0 0 0-14H8z",
};
// per frame from the HUD step: fill the GPS strip over the minimap (gpsRef). fhead = the way the view faces.
let last = "";
export function stepGps(fpos, fhead) {
  const el = ui.gpsRef && ui.gpsRef.current;
  if (!el) return;
  const on = WP.on && WP.route && WP.route.length > 0 && ui.cfgRef.current.minimap !== false;
  if (!on) { if (el.style.display !== "none") { el.style.display = "none"; last = ""; } return; }
  const t = nextTurn(WP.route, fpos.x, fpos.z, fhead), total = WP.left;
  const name = WP.name || "WAYPOINT";
  let icon, line;
  if (WP.direct) {
    // a straight line (helicopter, outside the city, or very close): an arrow that points at the spot
    const dx = WP.x - fpos.x, dz = WP.z - fpos.z;
    const rel = Math.atan2(dx, dz) - fhead;   // 0 = ahead
    icon = `<svg width="22" height="22" viewBox="0 0 24 24" style="transform:rotate(${(-rel * 180 / Math.PI).toFixed(0)}deg)"><path d="${ARROW[0]}" fill="#fff"/></svg>`;
    line = "Head for it";
  } else if (t.dir === 0 || t.dist >= total - 12) {
    icon = `<svg width="22" height="22" viewBox="0 0 24 24"><path d="${ARROW[0]}" fill="#fff"/></svg>`;
    line = "Straight on to the end";
  } else {
    icon = `<svg width="22" height="22" viewBox="0 0 24 24"><path d="${t.back ? ARROW.back : ARROW[t.dir]}" fill="#fff"/></svg>`;
    line = `${t.back ? "Turn back" : t.dir < 0 ? "Left" : "Right"} in ${fmtDist(t.dist)}`;
  }
  const html = `<div style="width:28px;height:28px;border-radius:8px;background:${WP_COL};display:flex;align-items:center;justify-content:center;flex-shrink:0">${icon}</div>` +
    `<div style="min-width:0;flex:1"><div style="font-size:11px;font-weight:800;letter-spacing:.3px;color:#fff">${esc(line)}</div>` +
    `<div style="font-size:9px;font-weight:700;letter-spacing:1px;color:rgba(255,255,255,0.62);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(name)} · ${fmtDist(total)}</div></div>`;
  if (html !== last) { last = html; el.innerHTML = html; }
  if (el.style.display !== "flex") el.style.display = "flex";
  el.dataset.line = line; el.dataset.name = name; el.dataset.left = String(Math.round(total));
}

// One set of line icons for the map and the GPS results (16 x 16).
const types = [
  [/^home:/, "Homes", "guarded house villa mansion property", "#84edb3", "M1 8L8 2L15 8M3 7V14H6V10H10V14H13V7"],
  [/heliport|helipad/i, "Aviation", "helicopter aircraft flying landing", "#ffd38a", "M4 2V14M12 2V14M4 8H12"],
  [/punisher/i, "Weapons", "gun shop weapons ammo rifle pistol", "#ff9475", "M8 1V5M8 11V15M1 8H5M11 8H15M8 3A5 5 0 1 1 7.99 3"],
  [/police hq|precinct/i, "Police", "cops station law enforcement", "#83beff", "M8 1L14 4V8Q14 12 8 15Q2 12 2 8V4Z"],
  [/parking/i, "Parking", "garage park car", "#95bcff", "M5 14V2H9A4 4 0 0 1 9 10H5"],
  [/race|rush|slalom|rally|circuit|sprint/i, "Racing", "race drift driving cars track", "#ffce64", "M3 15V2L8 1L13 3V10L8 8L3 9M8 2V8"],
  [/respray/i, "Auto services", "car paint color colour spray", "#ed98ff", "M5 14V7H12V14ZM7 4H10V7M4 2H2M4 5H1"],
  [/ayan|auto mall|my car/i, "Auto services", "car garage repair upgrade tuning shop vehicles", "#63e6cc", "M2 13V8L4 4H12L14 8V13ZM2 8H14M5 11H6M10 11H11"],
  [/gas|fuel/i, "Auto services", "petrol gas station fuel", "#63e6cc", "M2 14V2H9V14M1 14H10M2 7H9M9 9H11V12H14V5L12 3"],
  [/jeans|mall|store|shop/i, "Shopping", "clothes outfit style fashion clothing shop", "#f5aaff", "M2 14L3 5H13L14 14ZM6 6V4A2 2 0 0 1 10 4V6"],
  [/^act:|arena|stadium|courts/i, "Activities", "game match multiplayer event challenge", "#b4ed8b", "M2 5Q8 2 14 5L15 13L10 10H6L1 13ZM4 7H7M5.5 5.5V8.5M10 7H11"],
  [/cafe|diner|taco|noodle/i, "Food", "coffee food restaurant eat dining waterfront", "#ffb67a", "M2 2V6Q2 8 4 8T6 6V2M4 2V14M12 2Q9 5 9 9H12V14M12 9V2"],
  [/pier|lake|shore|marina|beach|dock|harbor|port|landing|palmera|westwater/i, "Waterfront", "boats boat swimming water coast dock", "#75ddff", "M1 12Q4 9 8 12T15 12M3 8L8 6L13 8L12 10M8 6V2"],
  [/roof|lift/i, "Rooftops", "elevator lift roof view", "#d7ccff", "M3 7L8 2L13 7M8 2V12M2 14H14"],
  [/.*/, "Landmarks", "city destination", "#e4ebfa", "M8 15Q2 9 2 7A6 6 0 0 1 14 7Q14 10 8 15ZM8 5A2 2 0 1 1 7.99 5"],
];
function describePlace(p) {
  const [, type, words, color, icon] = p.look || types.find(([test]) => test.test(p.id + " " + p.name));
  const { look, ...q } = p;
  return { ...q, use: p.use || "", type, color, icon, search: [p.name, type, words, p.group, p.id, USES[p.use] || "", p.contact || ""].join(" ").toLowerCase() };
}
export function filterPlaces(places, query = "", type = "") {
  const terms = query.toLowerCase().trim().split(/\s+/);
  return places.filter(p => (!type || type === p.type) && terms.every(t => p.search.includes(t)));
}
