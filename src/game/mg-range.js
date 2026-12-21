// Two side-by-side firing lanes on the east side of the original gun shop.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, lastCollider } from "./01-city-layout.js";
import { player, session } from "./05-player.js";
import { pl, WI, set_camYaw } from "./18-combat-core.js";
import { actCur, dismountNow, registerActivity } from "./activity.js";
import { definePlace } from "./activity-places.js";
import { act as grenade } from "./grenades.js";
import { knifeOut } from "./knife.js";
import { NEWMAP } from "./map-mode.js";
import { SITES } from "./world-plan.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

const site = SITES.find(p=>p.id==="gunshop");
const X = site.x+11, Z = site.z-8;
const lanes = [-2.5,2.5], distances = [6,11,16];
const boards = [[],[]];
const GOAL = 150;
const OFF = 0x525f66, ON = 0xff7029;
const charcoal = 0x26323c, amber = 0xffba38, white = 0xe8efed;
export function buildRange() {
  if (!NEWMAP) return;
  const parts = [];
  function box(x,y,z,w,h,d,color,solid=false) {
    const matrix = new THREE.Matrix4().makeScale(w,h,d).setPosition(X+x,y,Z+z);
    parts.push({matrix,color});
    if (solid) addCollider(X+x-w/2,X+x+w/2,Z+z-d/2,Z+z+d/2,y+h/2,Math.max(0,y-h/2));
  }
  box(0,1.9,18.5,10.4,3.8,.45,charcoal,true);
  for (const x of [-5,0,5]) {
    box(x,1.6,9.45,.22,3.2,18,charcoal,true);
    box(x,3.24,9.45,.25,.08,18,amber);
  }
  for (let i=0;i<2;i++) {
    const lane=lanes[i];
    box(lane,.04,0,4.6,.08,3.6,charcoal);
    box(lane,.09,1.45,4.5,.02,.17,amber);
    box(lane,.09,-1.45,4.5,.02,.17,amber);
    box(lane,.38,1.7,4.75,.76,.18,charcoal,true);
    for (let j=0;j<3;j++) {
      const z=distances[j], x=lane+[-1.44,1.44,0][j];
      box(x,.48,z,.14,.96,.14,charcoal);
      box(x,1.56,z,1.08,1.36,.11,white,true);
      const face = new THREE.Mesh(new THREE.CircleGeometry(.49,32),new THREE.MeshBasicMaterial({color:OFF}));
      face.position.set(X+x,1.56,Z+z-.063);
      face.rotation.y=Math.PI;
      scene.add(face);
      boards[i][j]={face,collider:lastCollider};
      box(x,1.56,z-.08,.26,.26,.025,charcoal);
    }
  }
  const structure = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),parts.length);
  parts.forEach(({matrix,color},i)=>{structure.setMatrixAt(i,matrix);structure.setColorAt(i,new THREE.Color(color));});
  structure.receiveShadow=true;
  scene.add(structure);
}
function light(d,index) {
  d.index=index;
  boards[d.lane].forEach(({face},j)=>face.material.color.setHex(j===index ? ON : OFF));
}
function stats(d) {
  return d.hits+"/"+d.shots+" hits · "+(d.shots ? Math.round(100*d.hits/d.shots) : 0)+"%";
}
function inLane(d) {
  return session.mode==="foot" && Math.abs(player.pos.x-X-lanes[d.lane])<2.4 &&
    Math.abs(player.pos.z-Z)<1.65 && player.pos.y<2;
}
function practiceShot(ctx,h) {
  const d=ctx.data;
  if (!inLane(d) || ctx.left<=0) return false;
  d.shots++;
  const target=boards[d.lane][d.index];
  if (h.obj!==target.collider) return false;
  const center=target.face.position;
  const radius=Math.hypot(center.x-h.point.x,center.y-h.point.y);
  if (radius>.49) return false;
  d.hits++;
  d.points+=radius<.17 ? 15 : 10;
  light(d,(d.index+1)%3);
  ctx.setScore(d.points);
  return true;
}
function reset(ctx) {
  if (ctx.data.lane!=null) light(ctx.data,-1);
  pl.reloadT=0;
}
// 40.6: the tracker's steps: the first hit on the lit board (marked), the points goal (solo or the team's), then
// keep scoring until the clock runs out
function rangeSteps(ctx) {
  const goal = (ctx && ctx.data && ctx.data.goal) || GOAL;
  return [{ id:"hit",text:"Hit the lit target (aim for orange)",kind:"kill" },{ id:"goal",text:`Score ${goal} points${ctx && !ctx.solo ? " as a team" : ""}`,kind:"kill",count:goal },
    { id:"more",text:"Keep scoring until time runs out",kind:"kill" }];
}
function rangeObj(ctx,total) {
  const T=objRun(ctx,"range"), d=ctx.data;
  if (!T.on) return;
  T.step(total>=d.goal ? 2 : d.hits || total ? 1 : 0);
  if (total<d.goal) T.progress(total,d.goal);
  const b=d.index>=0 && boards[d.lane] && boards[d.lane][d.index];
  T.marks(b ? "b"+d.index : "",()=>b ? [{at:[b.face.position.x,b.face.position.z],kind:"target",label:distances[d.index]+" M"}] : []);
}
export function registerRange() {
  if (!NEWMAP) return;
  const id="range", name="SHOOTING RANGE", col="#ffb550";
  definePlace({id,name,col,at:()=>[X,Z-3.3],r:3.3});
  registerActivity({
    id,name,col,needs:"foot",min:1,max:2,duration:45,scoreLabel:"POINTS",lowWins:false,
    noPvp:true,teamScore:true,trackDepartures:true,practiceShot,noEquipment:true,
    noPolice:ctx=>!ctx.done && (actCur()?.phase==="count" || inLane(ctx.data)),
    canStart:()=>grenade.ph!=="none" || knifeOut() ? "PUT AWAY THE BELT ITEM FIRST" : "",
    objectives:rangeSteps,
    blurb:"Beat the clock alone or hit a shared score with a friend.",
    rules:["Stay between the yellow lines. Aim for orange.","10 points per hit, 15 for the centre. Reload with R.","45 seconds · 150 solo or 300 as a team."],
    setup(ctx) {
      const d=ctx.data;
      Object.assign(d,{lane:ctx.slot,hits:0,shots:0,points:0,goal:GOAL*ctx.members.length});
      dismountNow(X+lanes[d.lane],Z,0);
      set_camYaw(0);
      Object.assign(pl.inv.pistol,{owned:true,mag:12,res:180});
      pl.wi=WI.pistol;
      pl.reloadT=0; pl.lock=null; pl.atk=null;
    },
    stepCount(dt,ctx) {
      if (!inLane(ctx.data)) dismountNow(X+lanes[ctx.slot],Z,0);
    },
    onGo(ctx) { light(ctx.data,0); },
    step(dt,ctx) {
      const d=ctx.data;
      if (!inLane(d)) { reset(ctx); ctx.lose("LEFT LANE"); return; }
      const total=ctx.peers().reduce((s,p)=>s+p.score,d.points);
      rangeObj(ctx,total);   // 40.6
      ctx.hud(stats(d)+" · "+distances[d.index]+" m · "+(ctx.solo ? "Goal " : "Team ")+total+"/"+d.goal);
      if (ctx.left<=0) ctx.finish(d.points);
    },
    result:(ctx,rows)=>ctx.done===1 && rows.reduce((sum,r)=>sum+r.score,0)>=ctx.data.goal,
    resultSummary:(ctx,rows)=>stats(ctx.data)+" · 45 s · "+rows.reduce((sum,r)=>sum+r.score,0)+"/"+ctx.data.goal+" points",
    winText:"TARGET BEATEN",finishText:"TIME UP",onEnd:reset,cleanup:reset,
  });
}
