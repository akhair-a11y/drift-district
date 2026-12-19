// Ayan Autos garage, Style Studio (character looks, no PvP), free camera, cheats (iamgod, buzzer)
import * as THREE from "three";
import { ui } from "./ctx.js";
import { scene } from "./00-scene.js";
import { addCollider, addRoofOf, addTree, bcen, STYLE_NAME } from "./01-city-layout.js";
import { site } from "./world-sites.js";
import { car, ownCar, setNeon, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { repairVehicle, simNow } from "./10-damage-explosions.js";
import { law } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { mouse, set_unlockQuiet } from "./18-combat-core.js";
import { buildAyanInterior, buildBlondeInterior } from "./interiors.js";
import { groundDecal } from "./ground-order.js";
import { buildGunShop } from "./gunshop.js";
import { buildRange } from "./mg-range.js";
import { buildCasino } from "./mg-casino.js";
import { buildBank } from "./bank.js";
import { buildTankYard } from "./tank-yard.js";
import * as CS from "./car-style.js";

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
    // stage 15.3 (car-style.js): finish, tint, spoiler, handling, and the colour lists the menu shows
    finish: v.mods.finish | 0, tint: v.mods.tint | 0, spoiler: v.mods.spoiler | 0, handling: v.mods.handling | 0,
    canSpoiler: CS.canSpoiler(v), rims: RIMS, neons: NEONS, finishes: CS.FINISHES, tints: CS.TINTS, spoilers: CS.SPOILERS,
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
  PAINTS = [0x17c3b2, 0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e, 0x2c8a5a, 0x6a2a8a, 0xd8641e, 0x8fa6b8, 0xff4fd8, 0x7cff3a];
  // stage 27: the garage stands at its place in world-sites.js; (ox, oz) is how far that is from where it was built
  // (0, 0 on the old map, so nothing moves there)
  const gc = site("garage"), ox = gc.x + 23, oz = gc.z + 115;
  GARAGE = { x: -18 + ox, z: -115 + oz, slots: [[-35 + ox, -126 + oz], [-35 + ox, -119 + oz], [-35 + ox, -112 + oz], [-35 + ox, -105 + oz]] };
  {
    const gx0 = -29 + ox, gx1 = -9 + ox, gz0 = -125 + oz, gz1 = -105 + oz, H = 4.8;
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
    addRoofOf(roof);
    // floor, wall cladding, ceiling lights, screens and furniture: interiors.js
    buildAyanInterior(scene, addCollider, { x0: gx0, x1: gx1, z0: gz0, z1: gz1, H, t: 0.25, rx: GARAGE.x, rz: GARAGE.z, paints: PAINTS });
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
      groundDecal(new THREE.MeshBasicMaterial({ color: 0x2ee6d0, transparent: true, opacity: 0.8 }), 0.06));
    ring.position.set(GARAGE.x, 0.06, GARAGE.z);
    scene.add(ring);
    GARAGE.ring = ring;
    // storage bays with painted lines
    const lineMat = groundDecal(new THREE.MeshBasicMaterial({ color: 0xe9e2cf, transparent: true, opacity: 0.7 }), 0.04);
    for (let k = 0; k <= 4; k++) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.15).rotateX(-Math.PI / 2), lineMat);
      l.position.set(-35 + ox, 0.04, -129.5 + oz + k * 7);
      scene.add(l);
    }
  }
  garage = { cd: 0, inRing: false };
  /* ---- STYLE STUDIO: walk in, stand on the ring, change your look (no PvP inside) ---- */
  STYLE = { x: site("style").x, z: site("style").z + 2 };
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
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.35, D + 0.6), accent); roof.position.set(X, H + 0.17, Z); roof.castShadow = true; scene.add(roof); addRoofOf(roof);
    // floor, wall finishes, halo lights, styling stations, clothes rails, shelves and mannequins: interiors.js
    const railX = W / 2 - 1.1, rails = [-1, 1].map((sx) => ({ x: X + sx * railX, z0: Z - (D - 4) / 2, z1: Z + (D - 4) / 2 }));
    buildBlondeInterior(scene, addCollider, { x0: X - W / 2, x1: X + W / 2, z0: Z - D / 2, z1: Z + D / 2, H, t: 0.2, rx: X, rz: Z - 1, door, rails });
    // the changing spot
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 40).rotateX(-Math.PI / 2), groundDecal(new THREE.MeshBasicMaterial({ color: 0xe7a8ff, transparent: true, opacity: 0.85 }), 0.05));
    ring.position.set(X, 0.05, Z - 1); scene.add(ring); STYLE.ring = ring; STYLE.rz = Z - 1;
    // sign over the doorway
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 192;
    const g = cv.getContext("2d"); g.fillStyle = "#1a0f22"; g.fillRect(0, 0, 1024, 192);
    g.font = "italic 900 78px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "#e7a8ff"; g.shadowBlur = 26; g.fillStyle = "#fbe8ff"; g.fillText(STYLE_NAME, 512, 100, 960);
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
  buildGunShop();   // P7: the "3INCH PUNISHER" gun shop (gunshop.js)
  // R17 (Sir): a second, identical store where the new map places one (Lakeshore Drive); the old map has none
  let second = true;
  try { site("gunshop2"); } catch (e) { second = false; }
  if (second) buildGunShop("gunshop2");
  buildBank();      // stage 24.2: MERIDIAN TRUST, the bank (bank.js)
  buildCasino();
  buildRange();
  buildTankYard();  // stage 25.2: the TANK YARD at the docks (tank-yard.js)
  RIMS = CS.RIMS;     // stage 15.3: more rim and neon colours (car-style.js)
  NEONS = CS.NEONS;
  CS.loadCar(ownCar);   // your car as you left it (saved in the browser)
  const done = () => { CS.saveCar(car); ui.setGarageUI(garageState()); };
  ui.garageApi.current = {
    paint(c) { car.col = c; car.baseCol.setHex(c); car.paint.color.copy(car.baseCol).multiplyScalar(0.45 + 0.55 * car.health / 100); done(); },
    rim(c) { CS.setRim(car, c); done(); },
    neon(c) { setNeon(car, c); done(); },
    finish(f) { CS.setFinish(car, f); done(); },
    tint(l) { CS.setTint(car, l); done(); },
    spoiler(k) { CS.setSpoiler(car, k); done(); },
    engine(l) { car.mods.engine = l; CS.applyStyleMods(car); done(); },
    brakes(l) { car.mods.brakes = l; CS.applyStyleMods(car); done(); },
    handling(l) { CS.setHandling(car, l); done(); },
    nitro(on) { car.mods.nitro = on; car.nitroFuel = 1; done(); },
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
