// Stage 29.5. All markings use the city's road paint, and all island details
// stay inside the verge, away from the driving lanes.
import { addCollider, lastCollider } from "./01-city-layout.js";
import { NET, pointAt } from "./road-net.js";
import { terrainAt } from "./terrain.js";
import { cbox, cyl, frameAt, noFrame, setChunkAt } from "./city-kit.js";
import { DENSE_ON } from "./dense-plan.js";

export const streets = { crossings: [], gardens: [] };

export function finishStreets(paint, quad, rings) {
  streets.crossings.length = streets.gardens.length = 0;
  if (!DENSE_ON) return;
  // The routing graph contains the entrances only. Island centres are in
  // the layout, never destinations or turns on the road network.
  for (const {x,z,r} of rings) garden({x,z,r:r-5}, terrainAt(x,z));
  for (const n of NET.nodes) {
    if (n.ring || n.island || n.arms.length < 3) continue;
    for (const arm of n.arms) {
      const e = NET.edges[arm.e], half = e.w / 2;
      if (!["st","av"].includes(e.cls) || !e.walk || e.bridge || e.tunnel || e.oneway) continue;
      // Same inset as tryCross. Skip short arms and steep or uneven ground.
      const offset = half + 5.5;
      if (e.len < offset * 2 + 7) continue;
      const p = pointAt(e, arm.end ? e.len - offset : offset);
      const y = terrainAt(p.x,p.z);
      if (Math.abs(y - (n.y || 0)) > 0.24) continue;
      const at = (u,v) => {
        const x = p.x + u*p.tx - v*p.tz, z = p.z + u*p.tz + v*p.tx;
        return [x, terrainAt(x,z) + 0.06, z];
      };
      const band = [];
      // Leave the centre line clear even where a cross street is narrow.
      for (let v = 0.6; v + 0.43 < half - 0.45; v += 0.86) for (const side of [-1,1]) {
        const l = v*side - 0.21, r = v*side + 0.21;
        quad(band, at(-1,l), at(-1,r), at(1,r), at(1,l));
      }
      if (!band.length || band.some((v,i) => i%3 === 1 && Math.abs(v-y-0.06)>0.055)) continue;
      paint.push(...band);
      streets.crossings.push({ e:e.id, x:p.x, z:p.z, y });
    }
  }
}

function garden({x,z,r}, y) {
  setChunkAt(x,z);
  const colors = r > 9 ? [0xff9654,0xf3dc93] : x < -100 ? [0xff78a2,0xffb486] : [0x94bdea,0xe9e2fa];
  // Three curved beds with gaps for people walking to the centre.
  const radius = r*0.68, width = Math.min(1.1, radius*0.24);
  for (let i=0; i<3; i++) for (let j=-2; j<=2; j++) {
    const a = (i+0.5)*Math.PI*2/3 + j*0.29;
    const u = x + Math.cos(a)*radius, v = z + Math.sin(a)*radius;
    frameAt(u,v,a+Math.PI/2);
    const base = terrainAt(u,v);
    cbox("trim",0,base-0.12,0,radius*0.24,0.30,width,0xb6aa95);
    cbox("trim",0,base+0.18,0,radius*0.22,0.16,width*0.8,0x38623c);
    for (const k of [-1,1]) cyl("trim",k*radius*0.05,base+0.34,0,0.12,0.09,colors[(i+j+2)%2],6);
  }
  frameAt(x,z,0);
  cyl("trim",0,y,0,1.26,0.35,0x989692,12);
  // Palmera's central sculpture is a cluster of polished fins. The smaller
  // islands use shorter markers so the exits remain visible from a car.
  for (let k=-1; k<=1; k++) {
    const h = (r>9 ? 2.9 : 1.4) - Math.abs(k)*0.58;
    cbox("metal",k*0.55,y+0.35,0,0.36,h,0.58,0x496571);
    cbox("trim",k*0.55,y+0.35+h,0,0.36,0.1,0.58,colors[0]);
  }
  addCollider(x-0.75,x+0.75,z-0.45,z+0.45,y+0.45+(r>9 ? 2.9 : 1.4));
  lastCollider.city = true;
  noFrame();
  streets.gardens.push({x,z,r,radius,width});
}
