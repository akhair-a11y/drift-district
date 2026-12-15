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

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.max(0, Math.round(m / 10) * 10) + " m");

// the named places (same spots the full map labels), grouped for the list; x/z are read when you pick one
export function gpsPlaces() {
  const out = [
    { id: "mycar", name: "MY CAR", group: "You", at: () => (ownCar && !ownCar.wreck ? [ownCar.pos.x, ownCar.pos.z] : null) },
    { id: "racehq", name: "RACE HQ", group: "Places", at: () => [RACE.ring.x, RACE.ring.z] },
    { id: "ayan", name: "AYAN AUTOS", group: "Places", at: () => [GARAGE.x, GARAGE.z] },
    { id: "blonde", name: STYLE_NAME, group: "Places", at: () => [STYLE.x, STYLE.z] },
    { id: "guns", name: "3INCH PUNISHER", group: "Places", at: () => (GUNSHOP ? [GUNSHOP.x, GUNSHOP.z0 - 2] : null) },
    { id: "guns2", name: "3INCH PUNISHER (LAKESHORE)", group: "Places", at: () => (GUNSHOPS[1] ? [GUNSHOPS[1].x, GUNSHOPS[1].z0 - 2] : null) },
    { id: "respray", name: "RESPRAY", group: "Places", at: () => siteXZ("respray") },
    { id: "arena", name: "DD ARENA", group: "Places", at: () => siteXZ("arena") },
    { id: "pd", name: "POLICE HQ", group: "Places", at: () => [PD.x, PD.z] },
    { id: "precinct", name: "PRECINCT", group: "Places", at: () => [PRECINCT.x, PRECINCT.z] },
    { id: "helipads", name: "HELIPADS", group: "Places", at: () => [HELIPADS[0].x, (HELIPADS[0].z + HELIPADS[1].z) / 2] },
  ];
  (HELIPADS || []).slice(2).forEach((p, k) => out.push({ id: "heliport" + k, name: HELIPADS.length > 3 ? "HELIPORT " + (k + 1) : "HELIPORT", group: "Places", at: () => [p.x, p.z] }));
  // the street door of each rooftop lift (stage 19.2) and the parking garage (19.1)
  (LIFTS || []).forEach((l, k) => {
    if (!l.to || !(l.to.y > l.y + 2)) return;
    const nm = l.name === "garage" ? "PARKING GARAGE" : (l.name || "rooftop").toUpperCase() + " ROOF";
    out.push({ id: "lift" + k, name: nm, group: "Rooftops", at: () => [l.x, l.z] });
  });
  out.push(...actGpsPlaces());   // minigames (stage 22)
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
  out.push(...worldGpsPlaces(out.map((p) => p.name.toUpperCase())));   // the new map's other named places (stage 27)
  return out;
}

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
  const html = `<div style="width:34px;height:34px;border-radius:10px;background:${WP_COL};display:flex;align-items:center;justify-content:center;flex-shrink:0">${icon}</div>` +
    `<div style="min-width:0;flex:1"><div style="font-size:12.5px;font-weight:800;letter-spacing:.3px;color:#fff">${esc(line)}</div>` +
    `<div style="font-size:10px;font-weight:700;letter-spacing:1.4px;color:rgba(255,255,255,0.62);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(name)} · ${fmtDist(total)}</div></div>`;
  if (html !== last) { last = html; el.innerHTML = html; }
  if (el.style.display !== "flex") el.style.display = "flex";
  el.dataset.line = line; el.dataset.name = name; el.dataset.left = String(Math.round(total));
}
