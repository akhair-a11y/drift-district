// Reinforcements from patrol sectors near Sunset Heights and the docks.
// Rank dry roads by approach angle. Never materialise in view, in a queue or near another player.
import { net } from "./00-scene.js";
import { vehicles } from "./04-vehicles.js";
import { inView, traffic } from "./07-traffic.js";
import { NET, nearestRoad, pointAt, routeBetween } from "./road-net.js";
import { wetStep } from "./road-surface.js";
import { NEWMAP } from "./map-mode.js";

const posts = [{x:-310,z:230}, {x:212,z:-374}];
export function interceptRoad(pos, vel, units, armor = false) {
  if (!NEWMAP || !NET.built || wetStep(pos.x,pos.z)) return null;
  const speed = Math.hypot(vel.x,vel.z);
  const lead = speed > 7 ? Math.atan2(vel.x,vel.z) : 0;
  const choices = [];
  for (let i=-2;i<14;i++) {
    const angle = lead + i*2.4;
    const radius = armor ? 160 : 135;
    const anchor = i < 0 ? posts[i+2] : {x:pos.x+radius*Math.sin(angle),z:pos.z+radius*Math.cos(angle)};
    const q = nearestRoad(anchor.x,anchor.z,45, id=>NET.edges[id].noTraffic || NET.edges[id].cls==="walk");
    if (!q) continue;
    const e = NET.edges[q.e], a = pointAt(e,q.s);
    const dx = a.x-pos.x, dz = a.z-pos.z, distance = Math.hypot(dx,dz);
    if (distance < 105 || distance > 245 || inView(a.x,a.z,245) || wetStep(a.x,a.z)) continue;
    let angleCost = 0;
    for (const v of units) {
      const x = v.pos.x-pos.x, z = v.pos.z-pos.z;
      angleCost = Math.max(angleCost,(x*dx+z*dz)/(Math.max(1,Math.hypot(x,z))*distance));
    }
    const ahead = speed > 7 ? (vel.x*dx+vel.z*dz)/(speed*distance) : 0;
    const reverse = e.oneway ? e.oneway < 0 : a.tx*dx+a.tz*dz > 0;
    const h = Math.atan2(a.tx,a.tz) + (reverse ? Math.PI : 0);
    const lateral = armor ? 0 : 1.65;
    const x = a.x-lateral*Math.cos(h), z = a.z+lateral*Math.sin(h);
    if (wetStep(x,z) || vehicles.some(v=>Math.hypot(v.pos.x-x,v.pos.z-z)<10) ||
        traffic.some(t=>t.mode!=="off" && Math.hypot(t.pos.x-x,t.pos.z-z)<12)) continue;
    let occupied = false;
    for (const p of net.peers.values()) if (Math.hypot(p.x-x,p.z-z)<85) { occupied = true; break; }
    if (!occupied) choices.push({x,z,h,score:angleCost*160-ahead*55+Math.abs(distance-radius)*0.3-(i<0 ? 22 : 0)});
  }
  choices.sort((a,b)=>a.score-b.score);
  for (const spot of choices.slice(0,3)) {
    const route = routeBetween(spot.x,spot.z,pos.x,pos.z,Math.sin(spot.h),Math.cos(spot.h));
    if (route && route.pts.length>1 && route.cost<390) return spot;
  }
  return null;
}

// First response to a remote call (no station within 450 m): when the drive from the bay is long, the call goes to a
// unit already out on patrol on that same route, a set road distance from you (PATROL.reach), so a far corner of the
// city waits about as long as the rest of town instead of 45 s. It starts out of your sight and well away from you,
// on its lane, heading your way; with no such spot on the route (all in view, wet or taken) the bay sends it.
export const PATROL = { reach: 600, minGap: 150, view: 245, speed: 10, stats: { patrol: 0, bay: 0 } };
export function patrolStart(pos, bay) {
  if (!NEWMAP || !NET.built || !bay) return null;
  const h0 = bay.h ?? Math.PI;
  const r = routeBetween(bay.x, bay.z, pos.x, pos.z, Math.sin(h0), Math.cos(h0));
  if (!r || r.pts.length < 3) return null;
  const P = r.pts, cum = [0];
  for (let k = 0; k + 1 < P.length; k++) cum.push(cum[k] + Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]));
  const L = cum[cum.length - 1];
  if (L <= PATROL.reach + 60) return null;   // the bay is near enough by road
  // try spots from `reach` back towards the station, every 15 m
  let k = P.length - 2;
  for (let back = PATROL.reach; back < Math.min(L - 40, PATROL.reach + 250); back += 15) {
    const s = L - back;
    while (k > 0 && cum[k] > s) k--;
    const sx = P[k + 1][0] - P[k][0], sz = P[k + 1][1] - P[k][1], sl = Math.hypot(sx, sz);
    if (sl < 1e-3) continue;
    const f = (s - cum[k]) / sl, px = P[k][0] + sx * f, pz = P[k][1] + sz * f;
    // not in a bend or a junction: the route keeps its heading 10 m either side
    const turn = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
    const h = Math.atan2(sx, sz), at = (d) => { let j = k; while (j > 0 && cum[j] > s + d) j--; while (j < P.length - 2 && cum[j + 1] < s + d) j++; return Math.atan2(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]); };
    if (turn(at(-10), h) > 0.3 || turn(at(10), h) > 0.3) continue;
    const q = nearestRoad(px, pz, 3, id => NET.edges[id].noTraffic || NET.edges[id].cls === "walk");
    if (!q) continue;
    const x = px - 1.65 * Math.cos(h), z = pz + 1.65 * Math.sin(h);   // its own lane (as interceptRoad)
    if (Math.hypot(x - pos.x, z - pos.z) < PATROL.minGap || inView(x, z, PATROL.view) || wetStep(x, z) || wetStep(px, pz)) continue;
    if (vehicles.some(v => Math.hypot(v.pos.x - x, v.pos.z - z) < 10) ||
        traffic.some(t => t.mode !== "off" && Math.hypot(t.pos.x - x, t.pos.z - z) < 12)) continue;
    let occupied = false;
    for (const p of net.peers.values()) if (Math.hypot(p.x - x, p.z - z) < 85) { occupied = true; break; }
    if (occupied) continue;
    return { x, z, h, patrol: true };
  }
  return null;
}
