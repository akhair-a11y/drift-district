// Stage 28.4. Local law owns its launches. Drivers on other clients see them through the police snapshots.
import * as THREE from "three";
import { PLAY } from "./01-city-layout.js";
import { car, disposeVehicle, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { inView } from "./07-traffic.js";
import { damageVehicle } from "./10-damage-explosions.js";
import { hasLOS, law } from "./11-wanted.js";
import { addTracer, muzzleFlash, rayHit } from "./18-combat-core.js";
import { buildBoat, clearAt, fitGuard } from "./boat.js";
import { hiddenDiver } from "./cop-targets.js";
import { WATER_Y, waterAt } from "./water.js";
import { riding } from "./25-passengers.js";

const target = new THREE.Vector3(), from = new THREE.Vector3(), dir = new THREE.Vector3();
let delay = 0, serial = 0;
export function clearGuard() {
  delay = serial = 0;
  for (let i = vehicles.length - 1; i >= 0; i--) if (vehicles[i].guard) disposeVehicle(vehicles[i]);
}
function openWater(x, z) {
  if (x < PLAY.x0+6 || x > PLAY.x1-6 || z < PLAY.z0+6 || z > PLAY.z1-6) return false;
  const w = waterAt(x,z);
  return w?.kind === "sea" && w.depth > 1.2;
}
// Reject launches across a peninsula, on a dock or on the wrong side of a sea wall.
function channel(x, z, dx, dz, n) {
  for (let i=1; i<n; i++) if (!openWater(x+dx*i/n, z+dz*i/n)) return false;
  return true;
}
function dispatch() {
  const h = Math.atan2(target.x, target.z) + serial * 2.4;
  for (let i=0; i<32; i++) {
    const a = h + i*2.4, d = i < 16 ? 78 : 55;
    const dx = Math.sin(a)*d, dz = Math.cos(a)*d;
    const x = target.x - dx, z = target.z - dz;
    if (!openWater(x,z) || inView(x,z,100) || !channel(x,z,dx,dz,Math.ceil(d/4))) continue;
    if (vehicles.some(v => Math.hypot(v.pos.x-x,v.pos.z-z) < 12)) continue;
    const v = buildBoat("patrol");
    v.pos.set(x,WATER_Y,z);
    if (!clearAt(v,x,z,a)) { disposeVehicle(v); continue; }
    fitGuard(v);
    v.heading = a; v.group.position.copy(v.pos); v.group.rotation.y = a;
    v.guard = { course: a, think: 0, idle: 0, shot: 3, side: serial++ % 2 ? 1 : -1,
      input: { f: true, b: false, steer: 0 } };
    v.sirenOn = true;
    return true;
  }
  return false;
}
// Short fan of safe headings. Limit terrain probes to five decisions per second per launch.
function steer(v, g, distance, leave) {
  const dx = target.x-v.pos.x, dz = target.z-v.pos.z;
  const speed = v.vel.length();
  const braking = speed*speed / (2*v.bt.acc) + speed*0.3;
  const desired = Math.atan2(dx,dz) + (leave ? Math.PI : distance < 23 ? g.side*1.7 : g.side*0.18);
  const ahead = 7 + v.vel.length()*0.65;
  g.input.f = false;
  for (const offset of [0,0.48,-0.48,1,-1,1.65,-1.65,Math.PI]) {
    const h = desired + g.side*offset, x = Math.sin(h)*ahead, z = Math.cos(h)*ahead;
    if (!openWater(v.pos.x+x,v.pos.z+z) || !channel(v.pos.x,v.pos.z,x,z,4) ||
        !clearAt(v,v.pos.x+x,v.pos.z+z,h)) continue;
    g.course = h;
    g.input.f = leave || distance > 19 + braking || speed < 3;
    break;
  }
}
// Fire controlled shots at the hull only. Swimming and submerged players cannot be shot through water.
function engage(v, g, dt, d) {
  g.shot -= dt;
  if (g.shot > 0 || law.stars < 3 || d > 43 || d < 8 || session.mode !== "drive" || !car.isBoat || car.wreck) return;
  g.shot = 1.7;
  from.copy(v.pos); from.y += 1.68;
  dir.copy(car.pos).sub(from); dir.y += 0.55;
  dir.x += (Math.random()-0.5)*2; dir.z += (Math.random()-0.5)*2;
  dir.normalize();
  const hit = rayHit(from,dir,55,v,v);
  muzzleFlash(from,false); addTracer(from,hit.point);
  if (hit.obj === car) damageVehicle(car,law.stars-1,hit.point.x,hit.point.z);
}
export function updateGuard(dt) {
  if (!law.stars) { if (delay || serial) clearGuard(); return 0; }
  const afloat = session.mode === "drive" ? car.isBoat || car.floatOn : player.swim || riding?.veh?.isBoat;
  target.copy(session.mode === "drive" ? car.pos : player.pos);
  const wet = afloat && openWater(target.x,target.z);
  const active = wet && !hiddenDiver();
  let count = 0, seen = false;
  for (let i = vehicles.length-1; i>=0; i--) {
    const v = vehicles[i], g = v.guard;
    if (!g) continue;
    const d = v.pos.distanceTo(target);
    g.idle = active ? 0 : g.idle + dt;
    if (d > 210 || g.idle > 12 || (v.wreck && v.burnT > 12)) { disposeVehicle(v); continue; }
    count++;
    if (v.wreck || v.health <= 0) continue;
    v.sirenOn = !!active;
    g.think -= dt;
    if (g.think <= 0) {
      g.think = 0.2;
      steer(v,g,d,!active);
      g.los = d < 88 && hasLOS(v.pos,target) && channel(v.pos.x,v.pos.z,target.x-v.pos.x,target.z-v.pos.z,Math.ceil(d/4));
    }
    const turn = g.course-v.heading;
    g.input.steer = THREE.MathUtils.clamp(2*Math.atan2(Math.sin(turn),Math.cos(turn)),-1,1);
    g.input.b = !g.input.f && v.vel.length() > 5 && Math.cos(turn) > 0;
    if (active && g.los) { seen = true; engage(v,g,dt,d); }
  }
  delay = Math.max(0,delay-dt);
  if (active && !delay && count < (law.stars >= 4 ? 2 : 1)) {
    delay = dispatch() ? 6 : 1.5;
  }
  return (wet ? 1 : 0) | (seen ? 2 : 0);
}
