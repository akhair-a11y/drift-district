// One armored unit at five stars. Use road pursuit steering, and traverse the real turret before shooting.
import * as THREE from "three";
import { car, vehicles } from "./04-vehicles.js";
import { session, player } from "./05-player.js";
import { focusPos, inView } from "./07-traffic.js";
import { law, hasLOS } from "./11-wanted.js";
import { policeInput } from "./12-police.js";
import { roadY, wetStep } from "./road-surface.js";
import { TANK, aimTankAt, buildTank, clearTank, fireTank } from "./tank.js";
import { interceptRoad } from "./police-dispatch.js";
import { actBlocks } from "./activity.js";

const aim = new THREE.Vector3();
let dispatchT = 0, army = null;
export function clearArmy() {
  if (army) clearTank(army);
  army = null; dispatchT = 0;
}
export function updateArmy(dt, units, marine) {
  if (!army && law.stars < 5) { dispatchT = 0; return false; }
  if (army && !vehicles.includes(army)) army = null;
  if (law.stars < 5 || actBlocks("Police")) { clearArmy(); return false; }
  const drive = session.mode === "drive", target = drive ? car : player;
  if (army) {
    const d = army.pos.distanceTo(target.pos);
    if (army.wreck || army.health <= 0 || marine || army.ai.giveUp || d > 330) {
      army.withdraw = true;
      if (d > 330 || army.burnT > 18 || (d > 70 && !inView(army.pos.x,army.pos.z,210))) {
        clearArmy(); dispatchT = -12;
      }
      return false;
    }
    army.withdraw = false;
    if (d < 88 && hasLOS(army.pos,target.pos)) {
      aim.copy(target.pos).addScaledVector(target.vel,d/TANK.shellSpeed);
      aim.y = target.pos.y + 0.9;
      aimTankAt(army,aim);
      const t = army.turret;
      const lined = Math.cos(t.want-t.yaw) > 0.999 && Math.abs(t.wantE-t.elev)<0.025;
      if (drive && !car.isBoat && !car.isHeli && !car.wreck && d>25 && lined && !wetStep(aim.x,aim.z)) {
        if (fireTank(army,false)) t.cool = 5;
      }
      return true;
    }
    return false;
  }
  if (marine || vehicles.filter(v=>v.isTank).length>=TANK.max) return false;
  dispatchT += dt;
  if (dispatchT<5) return false;
  dispatchT = 2;
  const q = interceptRoad(focusPos,target.vel,units,true);
  if (!q) return false;
  const v = army = buildTank(0x556345);
  v.army = true; v.heading = q.h;
  v.pos.set(q.x,roadY(q.x,q.z),q.z); v.lastGH = v.pos.y;
  v.group.position.copy(v.pos); v.group.rotation.y=q.h;
  v.ai = {active:true, stuckT:0, revT:0, revSteer:1, losT:0, phase:1};
  v.turret.cool = 4;
  v.tankAI = (tank,step) => {
    if (tank.withdraw || (tank.pos.distanceTo(focusPos)<35 && hasLOS(tank.pos,focusPos))) {
      tank.vel.multiplyScalar(Math.exp(-5*step));
      return {f:false,b:false,hb:true,steer:0};
    }
    return policeInput(tank,step);
  };
  return false;
}
