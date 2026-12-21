// Stage 21. Temporary offshore competition decks. Only the entrants sample their
// surface, so ordinary cars, boats and other rooms never hit invisible barriers.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { attachHeadlights, buildFromTraffic, car, disposeVehicle, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { TTYPES } from "./07-traffic.js";
import { dismountNow, registerActivity, seatNow } from "./activity.js";
import { definePlace } from "./activity-places.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

const Y = 11, Z = 420, EDGE = 26, START = -200, FINISH = 200;
const colors = [0xff5532, 0x18baff, 0xffca25, 0x71e495];
const white = 0xfff9e7, orange = 0xff6331, black = 0x172333;

// One batch for the deck, markings, pylons and light gantry.
function buildTrack(drag) {
  const parts = [], lights = [], mat = new THREE.Matrix4();
  function box(x, y, z, w, h, d, color) {
    parts.push([mat.makeScale(w, h, d).setPosition(x, Y+y, Z+z).clone(), color]);
    return parts.length-1;
  }
  const half = drag ? 224 : EDGE, width = drag ? 9 : EDGE;
  box(0,-.6,0,2*half,1.2,2*width,0x384359);
  for (const side of [-1,1]) {
    for (let x=-half+4; x<half; x+=8) box(x,-8,side*(width-2),1,14,1,black);
    if (drag) {
      for (const z of [side*9,side*.22]) {
        box(0,.48,z,448,.96,.42,black);
        for (let x=-220; x<224; x+=8) box(x,.99,z,6,.06,.44,x%16===4 ? white : orange);
      }
      box(START+14,3,side*8, .45,6,.45,black);
      box(FINISH,3,side*8,.45,6,.45,black);
      box(START+2.3,.02,side*4.5,.3,.04,8,white);
      for (let i=0;i<3;i++) lights.push(box(START+13.6,5,side*4.5+i-1,.36,.75,.75,black));
      for (let i=0;i<10;i++) for (let j=0;j<2;j++)
        box(FINISH+j*.8,.02,side*(.4+i*.8),.8,.04,.8,(i+j)%2 ? white : black);
    } else {
      for (let i=-25;i<=25;i+=2) {
        const stripe = (i+25)%4 ? orange : white;
        box(i,.02,side*25.5,2,.04,1,stripe);
        if (Math.abs(i)<25) box(side*25.5,.02,i,1,.04,2,stripe);
      }
      for (const r of [5,22]) {
        box(0,.02,side*r,2*r,.04,.18,orange);
        box(side*r,.02,0,.18,.04,2*r,orange);
      }
      box(side*15,.02,0,.25,.04,4,white);
      box(0,.02,side*15,4,.04,.25,white);
    }
  }
  if (drag) {
    box(START+14,5,0,.5,1.4,17,black);
    box(FINISH,5.8,0,.6,.5,17,white);
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), parts.length);
  parts.forEach(([m,c],i)=>{ mesh.setMatrixAt(i,m); mesh.setColorAt(i,new THREE.Color(c)); });
  mesh.receiveShadow = true;
  scene.add(mesh);
  let phase = -1;
  return {
    signal(left) {
      const next = left <= 0 ? 4 : Math.max(0,4-Math.ceil(left));
      if (!drag || phase===next) return;
      phase = next;
      lights.forEach((i,k)=>mesh.setColorAt(i,new THREE.Color(next===4 ? 0x51ff75 : k%3<next ? 0xff9417 : 0x384359)));
      mesh.instanceColor.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); },
  };
}

function platform(v) {
  if (v.out || Math.max(Math.abs(v.pos.x),Math.abs(v.pos.z-Z)) > EDGE) {
    v.out = true;
    return 3;
  }
  return Y;
}
function lane(v) {
  const reach = Math.abs(Math.cos(v.heading))*v.halfL + Math.abs(Math.sin(v.heading))*v.halfW;
  const z = Z + v.lane*4.6;
  const limit = 4.15-reach;
  if (Math.abs(v.pos.z-z)>limit) {
    v.pos.z = z+Math.sign(v.pos.z-z)*limit;
    v.vel.z = 0;
  }
  if (v.pos.x < START-19) { v.pos.x = START-19; v.vel.x = 0; }
  return Y;
}
function spawn(ctx, drag, slot) {
  const type = TTYPES.find(t=>t.name===(drag ? "super" : "suv"));
  const v = buildFromTraffic(type,colors[slot]);
  const a = 2*Math.PI*slot/ctx.members.length;
  v.lane = slot ? 1 : -1;
  v.heading = v.lastH = drag ? Math.PI/2 : a;
  v.pos.set(drag ? START : -18*Math.sin(a),Y,Z+(drag ? v.lane*4.6 : -18*Math.cos(a)));
  v.group.position.copy(v.pos);
  v.group.rotation.set(0,v.heading,0);
  v.lastGH = Y;
  v.motorFloor = drag ? lane : platform;
  v.motorHold = true;
  v.mods.nitro = drag;
  if (!vehicles.includes(v)) vehicles.push(v);
  ctx.data.cars.push(v);
  return v;
}
function setup(ctx,drag) {
  const d = ctx.data;
  d.track = buildTrack(drag);
  d.cars = [];
  d.mine = spawn(ctx,drag,ctx.slot);
  seatNow(d.mine);
  if (drag && ctx.solo) {
    d.bot = spawn(ctx,true,1);
    d.bot.motorInput = { f:true, b:false, steer:0, hb:false, nitro:false };
  }
}
function stop(ctx) {
  const d = ctx.data;
  if (!d.track) return;
  d.track.dispose();
  d.track = null;
  if (car===d.mine) {
    if (session.mode==="drive") dismountNow(ctx.place.x+ctx.slot*1.1,ctx.place.z,ctx.place.h);
    set_car(ownCar);
    attachHeadlights(ownCar);
  }
  for (const v of d.cars) disposeVehicle(v);
  d.cars = [];
}
// 40.6: the tracker's steps. Sumo: push the others off (how many are off), last car on wins. Drag: the launch, the
// line (the target), then waiting for the rival
const sumoSteps = [{ id:"push",text:"Push the others off the edge",kind:"kill" },{ id:"last",text:"Be the last car on the platform",kind:"win" }];
const dragSteps = [{ id:"launch",text:"Launch on green: floor it",kind:"drive" },{ id:"line",text:"Reach the chequered line",kind:"drive",at:[FINISH,Z] },
  { id:"wait",text:"Wait for the other car" }];
function sumo(dt,ctx) {
  const v = ctx.data.mine;
  const rivals = ctx.peers().filter(p=>!p.gone && !p.done);
  { const T = objRun(ctx,"sumo"), all = Math.max(1,ctx.members.length-1); T.step(rivals.length ? 0 : 1); T.progress(all-rivals.length,all); }   // 40.6
  ctx.setScore(ctx.t);
  if (v.out || v.wreck) {
    v.vel.set(0,0,0);
    v.motorInput = { f:false, b:false, hb:true, steer:0, nitro:false };
    ctx.lose("OUT");
  } else if (!rivals.length) ctx.finish(ctx.t);
  else ctx.hud((1+rivals.length)+" on the platform · push them over the edge");
}
function sprint(dt,ctx) {
  const d = ctx.data;
  for (const v of d.cars) {
    if (v.motorHold || v.pos.x<FINISH) continue;
    v.time = ctx.t - Math.min(dt,(v.pos.x-FINISH)/Math.max(.001,v.vel.x));
    v.motorHold = true;
    v.vel.set(0,0,0);
  }
  objRun(ctx,"drag").step(d.mine.time ? 2 : d.mine.pos.x>START+15 ? 1 : 0);   // 40.6
  if (d.mine.time && (!d.bot || d.bot.time || ctx.left<=0)) ctx.finish(d.mine.time);
  else if (d.mine.time) ctx.hud("FINISHED · "+d.mine.time.toFixed(2)+" s");
  else ctx.hud(Math.ceil(FINISH-d.mine.pos.x)+" m · Shift for nitro");
}
export function registerMotorsport() {
  for (const drag of [false,true]) {
    const id = drag ? "drag" : "sumo", name = drag ? "DRAG RACE" : "CAR SUMO", col = drag ? "#56dfff" : "#ffa145";
    definePlace({ id,name,col,at:()=>drag ? [150,275] : [-230,0],r:6 });
    registerActivity({
      id,name,col,min:drag ? 1 : 2,max:drag ? 2 : 4,solo:drag,noWeapons:true,noPvp:true,
      trackDepartures:true,photoFinish:drag,
      duration:drag ? 45 : 150,lowWins:drag,
      objectives:drag ? dragSteps : sumoSteps,
      blurb:drag ? "400 m sprint against a friend or the computer." : "Last car on the platform wins.",
      rules:drag ? ["Launch on green. Hold Shift for nitro.","400 m to the chequered line. Fastest time wins."] :
        ["Push the other cars over the striped edge.","Stay on the platform to win."],
      setup:ctx=>setup(ctx,drag),
      stepCount(dt,ctx,left) { ctx.data.track.signal(left); },
      onGo(ctx) { for (const v of ctx.data.cars) v.motorHold = false; },
      step:drag ? sprint : sumo,
      aiRows(ctx) {
        const bot = ctx.data.bot;
        return bot ? [{ id:"ai:drag",name:"RIVAL (AI)",score:bot.time || 0,done:bot.time ? 1 : 2,msg:bot.time ? "" : "DNF" }] : [];
      },
      onEnd:stop,cleanup:stop,
    });
  }
}
