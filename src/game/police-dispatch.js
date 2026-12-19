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
