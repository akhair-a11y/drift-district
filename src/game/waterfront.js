// Stage 29.4. Hand-placed on dry pads, outside the street, jetty and ladder footprints.
// Local +z faces the visitor. All pieces share the existing city batches and atlas.
import { addCollider, buildings, lastCollider } from "./01-city-layout.js";
import { SIGN_ID, cbox, cyl, flat, frameAt, gable, kitLift, noFrame, setChunkAt, sign, slab, toWorld, worldRect } from "./city-kit.js";
import { terrainAt } from "./terrain.js";

const cream = 0xffefd0, wood = 0xaa7548, glass = 0x254655, dark = 0x20313e;
const sites = [
  // name, centre, quarter turns, awning colour, fascia (null for a cottage)
  ["PALMERA BEACH DINER",37,284,2,0x278d8a,"DINER"],
  ["PALMERA SURF SHACK",89,280,2,0xffb638,"SURF SHACK"],
  ["BEACH TACO STOP",-81,280,2,0xe25e39,"TACO STOP"],
  ["BEACH CAFE NINE",-7,286,2,0x408d9b,"CAFE NINE"],
  ["COVE HOUSE",-55,284,2,0x6caeb4,null],
  ["SHELL HOUSE",-31,286,2,0xf3ac84,null],
  ["PALM HOUSE",11,286,2,0xaec991,null],
  ["MIRROR LAKE BAIT & TACKLE",-174,45,2,0x5b7b51,"BAIT & TACKLE"],
  ["WESTWATER LANDING CAFE",-417,10,1,0x2d8c93,"CAFE NINE"],
  ["WESTWATER CUT FISHING",-340,-93,0,0xc28748,"BAIT & TACKLE"],
  ["DOCKSIDE NOODLE BAR",319,-240,1,0xb54232,"NOODLE BAR"],
  ["MARINA OFFICE",296,65,1,0x315987,"MARINA"],
  ["HOTEL CORALINE MARINA WING",294,85,1,0x2a7377,"HOTEL CORALINE"],
];
export const shoreStops = [], shoreCounters = [];
function solid(x0,z0,x1,z1,y,h) {
  const [a,b,c,d] = worldRect(x0,z0,x1,z1);
  addCollider(a,c,b,d,y+h);
  lastCollider.city = true;
  lastCollider.shore = true;
  return lastCollider;
}
function planks(width,z0,z1) {
  const n = Math.ceil((z1-z0)/0.32);
  for (let i=0;i<n;i++) {
    const z = z0+i*(z1-z0)/n;
    flat("trim",-width,z,width,z+(z1-z0)/n-0.012,0.046,i%3===0 ? 0xbe9167 : 0xc99f76);
  }
}
function windows(y,z,side) {
  for (const x of [-2.55,0,2.55]) {
    cbox("trim",x,y,z,1.87,1.58,0.09,cream);
    cbox("metal",x,y+0.09,z+side*0.06,1.69,1.38,0.06,glass);
    cbox("trim",x,y+0.07,z+side*0.11,0.07,1.4,0.04,cream);
    cbox("trim",x,y-0.04,z+side*0.17,2.02,0.1,0.25,wood);
  }
}
function balcony(y,side) {
  cbox("trim",0,y,3.42*side,8.65,0.16,1.32,cream,{bottom:true});
  for(let i=-6;i<=6;i++) cbox("metal",i*0.68,y+0.16,4*side,0.055,0.94,0.055,dark);
  cbox("trim",0,y+1.1,4*side,8.35,0.08,0.11,wood);
}
function counter(accent,label) {
  cbox("metal",0,0.91,3.02,6.92,1.79,0.08,glass);
  cbox("trim",0,0.92,3.25,7.12,0.13,0.66,wood);
  for(let i=-3;i<=3;i++) cbox("trim",i*1.07,1.05,3.09,0.07,1.62,0.1,cream);
  for(let i=-5;i<=5;i++) {
    const x=i*0.7, col=i%2 ? cream : accent;
    slab("trim",x,2.79,2.98,x,2.42,4.51,0.695,0.07,col);
    cbox("trim",x,2.22,4.51,0.695,0.21,0.06,col);
  }
  for(const x of [-2.6,2.6]) cyl("glow",x,2.26,3.43,0.11,0.22,0xffe7a0);
  cbox("trim",0,2.81,3.08,6.54,0.88,0.16,dark);
  sign("sign",SIGN_ID[label],0,2.86,3.19,6.4,0.77);
  if(label==="BAIT & TACKLE") {
    for(let i=0;i<4;i++) {
      const x=2.35+i*0.23;
      cyl("metal",x,1.06,3.33,0.024,1.15,cream,6);
      cyl("trim",x,1.12,3.33,0.062,0.17,i%2 ? accent : 0xd04428,6);
    }
  }
}
function palm(x,z,y) {
  cyl("trim",x,-0.25,z,0.22,4.9,wood,7,true,0.12);
  for(let i=0;i<8;i++) {
    const u=Math.cos(i*Math.PI/4), w=Math.sin(i*Math.PI/4), col=i%2 ? 0x578447 : 0x397755;
    slab("trim",x,4.5,z,x+u,4.99,z+w,0.48,0.05,col);
    slab("trim",x+u,4.99,z+w,x+u*2.1,4.3-i%2*0.38,z+w*2.1,0.37,0.05,col);
  }
  solid(x-0.2,z-0.2,x+0.2,z+0.2,y,4.55);
}
export function buildWaterfront() {
  shoreStops.length = shoreCounters.length = 0;
  promenade(); overlooks();
  for (const [name,x,z,q,accent,label] of sites) {
    const angle=q*Math.PI/2, y=terrainAt(x,z);
    const hotel = label==="HOTEL CORALINE", floors=hotel ? 4 : label ? 1 : 2;
    const height = 3.8+(floors-1)*3;
    setChunkAt(x,z); frameAt(x,z,angle); kitLift(y);
    cbox("trim",0,-0.35,0,8.4,height+0.35,6,label ? 0xefe2c7 : accent);
    cbox("metal",0,0.06,0,8.5,0.28,6.07,dark);
    windows(0.87,-3.02,-1);
    planks(4.46,3,5.76);
    if (label) counter(accent,label);
    else {
      windows(0.92,3.02,1);
      cbox("trim",0,0,3.28,1.46,2.62,0.19,cream);
      cbox("trim",0,0.04,3.39,1.27,2.47,0.08,dark);
    }
    for (let f=1;f<floors;f++) for (const side of [-1,1]) {
      windows(3.8+(f-1)*3+0.71,3.02*side,side);
      balcony(3.8+(f-1)*3,side);
    }
    if (label) cbox("trim",0,height,0,8.83,0.22,6.58,accent,{bottom:true});
    else gable("trim",-4.2,-3,4.2,3,height,1.65,dark,true,0.38,"trim",cream);
    const wall=solid(-4.2,-3,4.2,3.45,y,height+0.2);
    buildings.push({x,z,w:q%2 ? 6 : 8.4,d:q%2 ? 8.4 : 6,h:height,zone:"new",kit:true});
    const [sx,sz]=toWorld(0,4.72);
    const stop={name,x:sx,z:sz,wall,face:Math.PI-angle,by:null,coffee:label==="CAFE NINE"};
    shoreStops.push(stop);
    if(label) shoreCounters.push(stop);
    if(!label || hotel || label==="SURF SHACK") palm(5.23,1.55,y);
    noFrame();
  }
}

// Short gaps in the handrail leave open crossings to the sand and the pier.
function promenade() {
  setChunkAt(-20,292); frameAt(-20,292,0);
  for(let k=0;k<200;k++) flat("trim",-40+0.4*k,-1.49,-39.614+0.4*k,1.49,0.034,[0xae8159,0xb68559,0xbd9163][k%3]);
  for(const side of [-1,1]) cbox("trim",0,0,side*1.56,80,0.064,0.14,wood);
  for(const x of [-36,-24,-13,4,17,30]) {
    for(const u of [-2,0,2]) {
      cyl("trim",x+u,0,1.56,0.096,1.02,dark);
      cyl("glow",x+u,1.02,1.56,0.104,0.1,cream);
    }
    for(const y of [0.48,0.89]) cbox("trim",x,y,1.56,4,0.09,0.09,wood);
    solid(x-2.1,1.45,x+2.1,1.67,0,1.07);
  }
  noFrame();
}

// Picnic shelters and irregular clumps of dune grass, away from ramps and walking routes.
function overlooks() {
  for (const [x,z,turn] of [[-148,45,2],[-423,28,1],[-326,-103,0]]) {
    const y=terrainAt(x,z);
    setChunkAt(x,z); frameAt(x,z,turn*Math.PI/2); kitLift(y);
    planks(2.62,-2.2,2.2);
    for (const u of [-2.24,2.24]) for(const v of [-1.86,1.86]) {
      cbox("trim",u,-0.2,v,0.17,3.04,0.17,wood);
      solid(u-0.09,v-0.09,u+0.09,v+0.09,y,2.84);
    }
    gable("trim",-2.45,-2.05,2.45,2.05,2.83,0.87,0x477773,true,0.31);
    for (const v of [-0.8,0,0.8]) {
      const h=v===0?0.81:0.43;
      for(const u of [-0.83,0.83]) cbox("metal",u,0,v,0.095,h,0.21,dark);
      cbox("trim",0,h,v,2.33,0.083,v===0?0.88:0.37,wood);
    }
    solid(-1.18,-1,1.18,1,y,0.9);
    for(const [u,v] of [[3.92,1.2],[3.66,0.26],[-4.45,-1.74],[-3.75,-2.05],[2.62,-3.86]]) {
      cyl("trim",u,-0.17,v,0.64,0.56,0x918c79,6,true,0.39);
      for(let j=0;j<7;j++){
        const a=j*2.4+u;
        const dx=Math.sin(a), dz=Math.cos(a);
        slab("trim",u+0.55*dx,-0.09,v+0.55*dz,u+0.8*dx,0.36+j*0.051,v+0.8*dz,0.13,0.025,j%2?0x699050:0x99a65c);
      }
    }
    noFrame();
  }
}
