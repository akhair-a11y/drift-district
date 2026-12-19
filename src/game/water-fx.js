// R58. A single transparent batch above the water, depth tested against
// terrain, hulls and cockpit masks. No extra render targets or network data.
import * as THREE from "three";
import { camera, scene } from "./00-scene.js";

const CAP = 640, MAX_QUADS = 2048;
const events = Array.from({length:CAP},()=>({life:0}));
const impacts = Array.from({length:16},()=>({life:0}));
let next = 0, nextImpact = 0, clock = 0, until = 0, mesh, pos, tint, count;
const tau = Math.PI*2;
const clamp = x=>Math.max(0,Math.min(1,x));
const nearby = (x,z)=>camera && (camera.position.x-x)**2+(camera.position.z-z)**2 < 150**2;

// Soft, irregular foam. Keep cosmetic randomness separate from traffic and AI.
function build() {
  const size = 64, pixels = new Uint8Array(size*size*4);
  let seed = 31;
  for (let i=0;i<size*size;i++) {
    const x = (i%size+.5)/32-1, y = (Math.floor(i/size)+.5)/32-1;
    seed = (seed*16807)%2147483647;
    const grain = seed/2147483647;
    const r = Math.hypot(x,y)+.075*Math.sin(16*x+3*y)*Math.cos(14*y);
    pixels.set([255,255,255,255*clamp((1-r)*2.2)*(.43+.57*grain)],i*4);
  }
  const map = new THREE.DataTexture(pixels,size,size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const geo = new THREE.BufferGeometry();
  const uv = new Float32Array(MAX_QUADS*8), indices = new Uint16Array(MAX_QUADS*6);
  for (let i=0;i<MAX_QUADS;i++) {
    const k = 4*i;
    uv.set([0,0,1,0,1,1,0,1],i*8);
    indices.set([k,k+1,k+2,k,k+2,k+3],i*6);
  }
  pos = new THREE.BufferAttribute(new Float32Array(MAX_QUADS*12),3).setUsage(THREE.DynamicDrawUsage);
  tint = new THREE.BufferAttribute(new Float32Array(MAX_QUADS*16),4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position",pos);
  geo.setAttribute("color",tint);
  geo.setAttribute("uv",new THREE.BufferAttribute(uv,2));
  geo.setIndex(new THREE.BufferAttribute(indices,1));
  const mat = new THREE.MeshBasicMaterial({map,vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide});
  mesh = new THREE.Mesh(geo,mat);
  mesh.name = "Water spray and foam";
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  scene.add(mesh);
}

// Half-width is along the local right vector. Lift tips a sheet up
// out of the water, so the edge reads in a low chase camera too.
function patch(x,y,z,c,s,w,h,lift,alpha,white=1) {
  if (count>=MAX_QUADS || alpha<.01) return;
  const i = 4*count++, u = w*c, v = -w*s, a = h*s, b = h*c;
  pos.setXYZ(i,x-u-a,y,z-v-b);
  pos.setXYZ(i+1,x+u-a,y,z+v-b);
  pos.setXYZ(i+2,x+u+a,y+lift,z+v+b);
  pos.setXYZ(i+3,x-u+a,y+lift,z-v+b);
  for (let j=i;j<i+4;j++) tint.setXYZW(j,.08+.84*white,.58+.4*white,1,alpha);
}

export function impactFoam(x,y,z,strength,vx=0,vz=0) {
  if (!nearby(x,z)) return;
  const e = impacts[nextImpact++%impacts.length];
  e.x=x; e.y=y+.055; e.z=z; e.k=Math.min(2.3,strength);
  e.vx=vx; e.vz=vz; e.start=clock; e.life=.7+e.k*.82;
  until = Math.max(until,clock+e.life);
}
function drawImpact(e,t) {
  const fade = 1-t/e.life, k=e.k, drift=.09*(1-Math.exp(-3*t));
  const x=e.x+e.vx*drift,z=e.z+e.vz*drift;
  const radius = (.24+2.15*Math.sqrt(t))*Math.sqrt(k);
  const steps = k<.5 ? 12 : 24;
  for (let j=0;j<steps;j++) {
    const angle=tau*j/steps, s=Math.sin(angle), c=Math.cos(angle);
    const r=radius*(1+.038*Math.sin(7*angle+3*t));
    patch(x+r*s,e.y,z+r*c,c,s,5*r/steps,.08+.22*k*fade,.05*k*fade,.97*fade,.8);
    if (k<.5) continue;
    // Ballistic sheet and detached droplets. The crown falls back first.
    const up=(2.7+1.2*Math.sin(j*4.6))*Math.sqrt(k);
    const height=t*(up-4.905*t);
    if (height>0) {
      const reach=(.25+t*1.8)*k;
      patch(x+reach*s,e.y,z+reach*c,c,s,.35*k,.3*k,height,.94*fade);
      patch(x+reach*s*1.24,e.y+height*1.4,z+reach*c*1.24,c,s,.065*k,.04,.17*k,fade);
    }
  }
  patch(x,e.y,z,1,0,radius*.85,radius*.85,0,.85*fade*fade,.5);
}

// Sample distance travelled, not frames. Each sample keeps the heading at
// emission so crests spread along the actual curved route after the boat turns.
export function boatFoam(v,y) {
  const {x,z}=v.pos, T=v.bt, speed=Math.hypot(v.vel.x,v.vel.z);
  if (!T || y==null || v.wreck || speed<1 || !nearby(x,z) || Math.abs(v.pos.y-y)>1.5) {
    v.foamTrack=null;
    return;
  }
  const track=v.foamTrack || (v.foamTrack={x,z,h:v.heading,t:clock});
  const dx=x-track.x,dz=z-track.z, distance=Math.hypot(dx,dz);
  if (distance<.65 && clock-track.t<.15) return;
  if (distance<8 && clock-track.t<.45) {
    const k=clamp(speed/T.maxSpd), steps=Math.min(8,Math.max(1,Math.ceil(distance/1.05)));
    const dh=Math.atan2(Math.sin(v.heading-track.h),Math.cos(v.heading-track.h));
    const turn=Math.max(-1,Math.min(1,dh/Math.max(.03,clock-track.t)));
    const reverse = v.vel.x*Math.sin(v.heading)+v.vel.z*Math.cos(v.heading)<0;
    for (let i=1;i<=steps;i++) {
      const e=events[next++%CAP], u=i/steps, h=track.h+dh*u+(reverse ? Math.PI : 0);
      e.x=track.x+dx*u; e.z=track.z+dz*u; e.y=y+.055;
      e.s=Math.sin(h); e.c=Math.cos(h); e.turn=turn; e.k=k;
      e.length=T.L; e.beam=T.B; e.life=1.2+1.55*k;
      e.start=track.t+(clock-track.t)*u;
      until=Math.max(until,e.start+e.life);
    }
  }
  track.x=x; track.z=z; track.h=v.heading; track.t=clock;
}
function drawWake(e,t) {
  const {x,y,z,s,c,k,turn,beam,length}=e;
  const fade=1-t/e.life, alpha=fade*Math.min(1,3*k);
  const stern=length*.5+.65;
  patch(x-s*stern,y,z-c*stern,c,s,beam*(.42+.55*t),1.45,0,alpha*.88,fade*.82);
  for (let side=-1;side<=1;side+=2) {
    const outside=1-side*turn*.38, spread=beam*.46+t*(1.35+3.6*k)*outside;
    const bx=x+s*length*.22, bz=z+c*length*.22;
    const height=.16*k*fade*outside;
    patch(bx+side*c*spread,y,bz-side*s*spread,c,s,.47+.43*t,1.4,height,alpha*.89,.86);
    if (t<.44 && k>.15) {
      const reach=beam*.5+t*(1.2+3*k), rise=t*(.44-t)*19*k*outside;
      patch(bx+side*c*reach,y,bz-side*s*reach,c,s,.42,1.1,rise,alpha*.92);
    }
  }
}

export function stepWaterFx(dt) {
  clock+=dt;
  if (clock>=until) { if (mesh) mesh.visible=false; return; }
  if (!mesh || mesh.parent!==scene) build();
  count=0;
  for (const e of impacts) if (e.life && clock-e.start<e.life) drawImpact(e,clock-e.start);
  for (const e of events) if (e.life && clock-e.start<e.life) drawWake(e,clock-e.start);
  mesh.visible=count>0;
  mesh.geometry.setDrawRange(0,count*6);
  for (const attr of [pos,tint]) {
    attr.updateRange.count = count*4*attr.itemSize;
    attr.needsUpdate=true;
  }
}
