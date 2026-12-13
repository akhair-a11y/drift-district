// Ayan Autos garage, Style Studio (character looks, no PvP), free camera, cheats (iamgod, buzzer)
import * as THREE from "three";
import { ui } from "./ctx.js";
import { scene } from "./00-scene.js";
import { addCollider, addTree, bcen } from "./01-city-layout.js";
import { applyMods, car, ownCar, setNeon, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { repairVehicle, simNow } from "./10-damage-explosions.js";
import { law } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { mouse, set_unlockQuiet } from "./18-combat-core.js";

// state owned by this file
export let GARAGE, garage, STYLE, inStyle, nearStyleRing, styleOpen, PAINTS, RIMS;
export let NEONS;

export function openStyle() {
  if (document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); }
  styleOpen = true; player.vel.set(0, 0, 0);
  for (const k in keys) keys[k] = false;
  mouse.l = mouse.r = false;
  ui.setStyleUI(true);
}
export function closeStyle() { if (!styleOpen) return; styleOpen = false; ui.setStyleUI(false); }
export function garageState() {
  const v = car;
  return {
    open: session.mode === "garage", name: v.name || "Car", health: Math.round(v.wreck ? 0 : v.health),
    paint: v.col, rim: v.mods.rim ?? RIMS[0], neon: v.mods.neon ?? null,
    engine: v.mods.engine, brakes: v.mods.brakes, nitro: v.mods.nitro,
    stored: vehicles.filter((o) => o.stored).length, isStored: !!v.stored, own: v === ownCar,
  };
}
export function openGarage() {
  if (document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); }
  session.mode = "garage";
  car.vel.set(0, 0, 0);
  garage.cd = 1;
  ui.setGarageUI(garageState());
}
export function closeGarage() {
  if (session.mode !== "garage") return;
  session.mode = "drive";
  garage.inRing = true;      // must roll out of the ring before it opens again
  ui.setGarageUI(null);
}
export function updateGarage(dt) {
  garage.cd -= dt;
  GARAGE.ring.material.opacity = 0.5 + 0.3 * Math.sin(simNow * 3);
  if (session.mode !== "drive" || car.wreck) return;
  const inside = Math.hypot(car.pos.x - GARAGE.x, car.pos.z - GARAGE.z) < 3.3;
  if (!inside) { garage.inRing = false; return; }
  if (garage.inRing || garage.cd > 0 || car.vel.length() > 4) return;
  if (law.stars > 0) { if (garage.cd <= -2) { flash("LOSE THE COPS FIRST", "#ff6b5c", 1.4); garage.cd = 2; } return; }
  openGarage();
}

export function init() {
  /* =====================================================================
     AYAN AUTOS — drive in to repaint, change rims, add neon, tune the
     engine/brakes, fit nitro, repair, or store the car.
     ===================================================================== */
  GARAGE = { x: -18, z: -115, slots: [[-35, -126], [-35, -119], [-35, -112], [-35, -105]] };
  {
    const gx0 = -29, gx1 = -9, gz0 = -125, gz1 = -105, H = 4.8;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2a2633, roughness: 0.8 });
    const wall = (x, z, w, d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wallMat);
      m.position.set(x, H / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, H);
    };
    wall(gx0, (gz0 + gz1) / 2, 0.5, gz1 - gz0);            // back
    wall((gx0 + gx1) / 2, gz0, gx1 - gx0, 0.5);            // sides
    wall((gx0 + gx1) / 2, gz1, gx1 - gx0, 0.5);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(gx1 - gx0 + 0.6, 0.35, gz1 - gz0 + 0.6), wallMat);
    roof.position.set((gx0 + gx1) / 2, H + 0.17, (gz0 + gz1) / 2);
    roof.castShadow = true;
    scene.add(roof);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(gx1 - gx0, gz1 - gz0).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x3a3742, roughness: 0.35, metalness: 0.3 }));
    floor.position.set((gx0 + gx1) / 2, 0.03, (gz0 + gz1) / 2);
    floor.receiveShadow = true;
    scene.add(floor);
    // neon trim + ceiling light strips
    const neonA = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3fd2).multiplyScalar(2.2) });
    const neonB = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2ee6d0).multiplyScalar(2.2) });
    const strip = (mat, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); scene.add(m); };
    strip(neonA, gx0 + 0.3, 3.6, (gz0 + gz1) / 2, 0.05, 0.08, gz1 - gz0 - 1);
    strip(neonB, (gx0 + gx1) / 2, 3.6, gz0 + 0.3, gx1 - gx0 - 1, 0.08, 0.05);
    strip(neonB, (gx0 + gx1) / 2, 3.6, gz1 - 0.3, gx1 - gx0 - 1, 0.08, 0.05);
    const lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff4e0).multiplyScalar(1.8) });
    for (const z of [-121, -115, -109]) strip(lightMat, -19, H - 0.05, z, 14, 0.06, 0.4);
    // sign over the door
    const cv = document.createElement("canvas");
    cv.width = 1024; cv.height = 192;
    const g = cv.getContext("2d");
    g.fillStyle = "#120f1a"; g.fillRect(0, 0, 1024, 192);
    g.font = "italic 900 112px 'Segoe UI', Arial, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "#ff3fd2"; g.shadowBlur = 28;
    g.fillStyle = "#ffd8f6"; g.fillText("AYAN AUTOS", 512, 100);
    const tx = new THREE.CanvasTexture(cv);
    tx.encoding = THREE.sRGBEncoding;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), new THREE.MeshBasicMaterial({ map: tx }));
    sign.position.set(gx1 + 0.35, H + 1.6, (gz0 + gz1) / 2);
    sign.rotation.y = Math.PI / 2;
    scene.add(sign);
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.5, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x2ee6d0, transparent: true, opacity: 0.8 }));
    ring.position.set(GARAGE.x, 0.06, GARAGE.z);
    scene.add(ring);
    GARAGE.ring = ring;
    // storage bays with painted lines
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xe9e2cf, transparent: true, opacity: 0.7 });
    for (let k = 0; k <= 4; k++) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.15).rotateX(-Math.PI / 2), lineMat);
      l.position.set(-35, 0.04, -129.5 + k * 7);
      scene.add(l);
    }
  }
  garage = { cd: 0, inRing: false };
  /* ---- STYLE STUDIO: walk in, stand on the ring, change your look (no PvP inside) ---- */
  STYLE = { x: bcen(6), z: bcen(3) + 2 };
  {
    const X = STYLE.x, Z = STYLE.z, W = 18, D = 13, H = 5, door = 4.4;
    STYLE.x0 = X - W / 2; STYLE.x1 = X + W / 2; STYLE.z0 = Z - D / 2; STYLE.z1 = Z + D / 2;
    const wallM = new THREE.MeshStandardMaterial({ color: 0xf1e9f4, roughness: 0.6 });
    const accent = new THREE.MeshStandardMaterial({ color: 0x5a2a7a, roughness: 0.5, metalness: 0.2 });
    const wall = (x, z, w, d, mat = wallM) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), mat); m.position.set(x, H / 2, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, H); };
    wall(X, Z - D / 2, W, 0.4);                                   // back
    wall(X - W / 2, Z, 0.4, D); wall(X + W / 2, Z, 0.4, D);       // sides
    const seg = (W - door) / 2;                                    // front, with the doorway facing Ayan Autos
    wall(X - W / 2 + seg / 2, Z + D / 2, seg, 0.4, accent); wall(X + W / 2 - seg / 2, Z + D / 2, seg, 0.4, accent);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(door + 0.2, 1.1, 0.45), accent); lintel.position.set(X, H - 0.55, Z + D / 2); scene.add(lintel);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.35, D + 0.6), accent); roof.position.set(X, H + 0.17, Z); roof.castShadow = true; scene.add(roof);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, D - 0.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd9cfc2, roughness: 0.3, metalness: 0.1 }));
    floor.position.set(X, 0.035, Z); floor.receiveShadow = true; scene.add(floor);
    // mirrors, clothes rails, a bench, soft ceiling lights
    const mirror = new THREE.MeshStandardMaterial({ color: 0xcfe0ee, metalness: 1, roughness: 0.04, envMapIntensity: 1.5 });
    for (const sx of [-4.5, 0, 4.5]) { const m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3, 0.06), mirror); m.position.set(X + sx, 1.9, Z - D / 2 + 0.25); scene.add(m); }
    const railM = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 0.9, roughness: 0.25 });
    const cloth = [0xc23b3b, 0x2f5fa8, 0xe8e2d6, 0x2e2f36, 0x3d7a4f, 0xd9a03a, 0x7a4fa8, 0xff4fd8];
    for (const sx of [-1, 1]) {
      const rx = X + sx * (W / 2 - 1.1);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, D - 4, 8).rotateX(Math.PI / 2), railM); bar.position.set(rx, 1.75, Z); scene.add(bar);
      for (let k = 0; k < 9; k++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.12), new THREE.MeshStandardMaterial({ color: cloth[(k + (sx > 0 ? 3 : 0)) % cloth.length], roughness: 0.9 })); c.position.set(rx, 1.25, Z - (D - 5) / 2 + k * ((D - 5) / 8)); scene.add(c); }
      addCollider(rx - 0.35, rx + 0.35, Z - (D - 4) / 2, Z + (D - 4) / 2, 2);
    }
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2e6).multiplyScalar(1.7) });
    for (const sz of [-3, 0, 3]) { const l = new THREE.Mesh(new THREE.BoxGeometry(6, 0.06, 0.5), lamp); l.position.set(X, H - 0.05, Z + sz); scene.add(l); }
    // the changing spot
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe7a8ff, transparent: true, opacity: 0.85 }));
    ring.position.set(X, 0.05, Z - 1); scene.add(ring); STYLE.ring = ring; STYLE.rz = Z - 1;
    // sign over the doorway
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 192;
    const g = cv.getContext("2d"); g.fillStyle = "#1a0f22"; g.fillRect(0, 0, 1024, 192);
    g.font = "italic 900 104px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "#e7a8ff"; g.shadowBlur = 26; g.fillStyle = "#fbe8ff"; g.fillText("STYLE STUDIO", 512, 100);
    const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), new THREE.MeshBasicMaterial({ map: tx }));
    sign.position.set(X, H + 1.3, Z + D / 2 + 0.3); scene.add(sign);
    // a little plaza with trees around it
    for (const [ox, oz] of [[-13, 10], [13, 10], [-13, -10], [13, -10]]) addTree(X + ox, Z + oz, 1.1);
  }
  inStyle = (x, z) => x > STYLE.x0 && x < STYLE.x1 && z > STYLE.z0 && z < STYLE.z1;
  nearStyleRing = () => session.mode === "foot" && !player.air && Math.hypot(player.pos.x - STYLE.x, player.pos.z - STYLE.rz) < 1.8;
  styleOpen = false;
  ui.styleApi.current = { close: closeStyle };
  PAINTS = [0x17c3b2, 0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e, 0x2c8a5a, 0x6a2a8a, 0xd8641e, 0x8fa6b8, 0xff4fd8, 0x7cff3a];
  RIMS = [0xb9bdc6, 0x1a1a1e, 0xd4a537, 0x2ee6d0, 0xc81e1e];
  NEONS = [null, 0xff3fd2, 0x2ee6d0, 0x3a7bff, 0x7cff3a, 0xffb020];
  ui.garageApi.current = {
    paint(c) { car.col = c; car.baseCol.setHex(c); car.paint.color.copy(car.baseCol).multiplyScalar(0.45 + 0.55 * car.health / 100); ui.setGarageUI(garageState()); },
    rim(c) { car.mods.rim = c; car.hubMat.color.setHex(c); car.hubMat.emissive.setHex(c === 0x2ee6d0 ? 0x0e5a52 : 0x000000); ui.setGarageUI(garageState()); },
    neon(c) { setNeon(car, c); ui.setGarageUI(garageState()); },
    engine(l) { car.mods.engine = l; applyMods(car); ui.setGarageUI(garageState()); },
    brakes(l) { car.mods.brakes = l; applyMods(car); ui.setGarageUI(garageState()); },
    nitro(on) { car.mods.nitro = on; car.nitroFuel = 1; ui.setGarageUI(garageState()); },
    repair() { repairVehicle(car); ui.setGarageUI(garageState()); },
    store() {
      if (car.stored || car === ownCar) return;
      const used = vehicles.filter((o) => o.stored).map((o) => o.slot);
      const slot = [0, 1, 2, 3].find((s) => !used.includes(s));
      if (slot === undefined) { flash("GARAGE FULL", "#ff6b5c", 1.4); return; }
      const v = car;
      v.stored = true; v.owned = true; v.slot = slot;
      closeGarage();
      // park it in its bay and put you on foot by the door
      scene.attach(player.rig.g);
      player.attached = false; player.seat = 0; player.lean = 0; player.reach = 0;
      player.seq = { phase: "idle", t: 0 };
      session.mode = "foot";
      const [sx, sz] = GARAGE.slots[slot];
      v.pos.set(sx, 0, sz); v.heading = 0; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false;
      v.group.position.copy(v.pos); v.group.rotation.y = 0;
      player.pos.set(-7, 0, -115); player.heading = Math.PI / 2;
      if (ui.fadeRef.current) {
        ui.fadeRef.current.style.transition = "none"; ui.fadeRef.current.style.opacity = "1";
        requestAnimationFrame(() => { if (ui.fadeRef.current) { ui.fadeRef.current.style.transition = "opacity 0.9s"; ui.fadeRef.current.style.opacity = "0"; } });
      }
      flash("STORED IN BAY " + (slot + 1), "#2ee6d0", 1.6);
    },
    close: () => closeGarage(),
  };
}
