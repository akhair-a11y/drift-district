// Online plan 34.5: Home vault room (3D interior behind a heavy door) and pure vault specs/move contract.
// Built on interior-kit.js (merged meshes, baked floor pools, zero extra scene lights).
// Layout follows docs/refs/online-ui/4-home-vault-door.png and 5-vault-room-lockers.png using original
// Drift District materials and calm neutral styling (docs/design-language.md).
// Every real move happens on the server (33.3 / 36.3 / worker/property.js); applyVaultMoveStub mirrors
// those checks for offline previews and check:vault until the server API is wired in.
import * as THREE from "three";
import { M, cnv, glow, grain, indoor, makeRoom, std, toTex } from "./interior-kit.js";

export const DEFAULT_RAID_CUT = 0.10; // stage 39 default: raider takes 10% of a guarded home's vault
export const CARRY_WEAPON_LIMIT = 6;  // stage 36.2: 6 carried weapon slots

// Matches PLAN.md "Houses and properties". Motel has no vault room (null).
export const VAULT_TIERS = {
  motel: null,
  apartment: {
    tier: "apartment", label: "Apartment Vault",
    w: 5.6, d: 5.0, h: 3.1,
    vaultCap: 20000, lockerSlots: 4, armorSlots: 2, gearSlots: 8, lootSlots: 60,
    guarded: false, raidCut: 0, lockerBays: 2,
  },
  house: {
    tier: "house", label: "House Vault",
    w: 6.8, d: 5.8, h: 3.2,
    vaultCap: 250000, lockerSlots: 6, armorSlots: 4, gearSlots: 16, lootSlots: 150,
    guarded: true, raidCut: DEFAULT_RAID_CUT, lockerBays: 3,
  },
  villa: {
    tier: "villa", label: "Villa Vault",
    w: 8.2, d: 6.6, h: 3.4,
    vaultCap: 1000000, lockerSlots: 8, armorSlots: 6, gearSlots: 24, lootSlots: 300,
    guarded: true, raidCut: DEFAULT_RAID_CUT, lockerBays: 4,
  },
  mansion: {
    tier: "mansion", label: "Mansion Vault",
    w: 9.8, d: 7.4, h: 3.6,
    vaultCap: null, lockerSlots: 12, armorSlots: 8, gearSlots: 40, lootSlots: 600,
    guarded: true, raidCut: DEFAULT_RAID_CUT, lockerBays: 6,
  },
};

export function getVaultSpec(tier, guardedOverride) {
  const base = VAULT_TIERS[tier];
  if (!base) return null;
  const guarded = guardedOverride !== undefined ? !!guardedOverride : base.guarded;
  return { ...base, guarded, raidCut: guarded ? (base.raidCut || DEFAULT_RAID_CUT) : 0 };
}

export function computeRaidLimit(storedCash, spec) {
  if (!spec || !spec.guarded) return 0;
  const cash = Number(storedCash);
  if (!Number.isFinite(cash) || cash <= 0) return 0;
  return Math.floor(cash * (spec.raidCut ?? DEFAULT_RAID_CUT));
}

// Pure mirror of server-side vault validation (never mutates input state).
// move: { kind: "cash"|"weapon"|"armour"|"gear"|"loot", dir: "in"|"out", amount?, itemId? }
export function applyVaultMoveStub(state, move, spec = getVaultSpec(state?.tier || "apartment", state?.guarded)) {
  if (!state || typeof state !== "object") return { ok: false, error: "Invalid vault state.", state };
  if (!spec) return { ok: false, error: "This home does not have a vault.", state };
  if (!move || typeof move !== "object") return { ok: false, error: "Invalid move request.", state };
  const dir = move.dir;
  if (dir !== "in" && dir !== "out") return { ok: false, error: "Invalid direction.", state };

  const next = {
    ...state,
    stored: {
      cash: Math.max(0, Math.floor(Number(state.stored?.cash) || 0)),
      weapons: (state.stored?.weapons || []).map((w) => ({ ...w })),
      armour: (state.stored?.armour || []).map((x) => ({ ...x })),
      gear: (state.stored?.gear || []).map((x) => ({ ...x })),
      loot: (state.stored?.loot || []).map((x) => ({ ...x })),
    },
    onYou: {
      cash: Math.max(0, Math.floor(Number(state.onYou?.cash) || 0)),
      weapons: (state.onYou?.weapons || []).map((w) => ({ ...w })),
      armour: (state.onYou?.armour || []).map((x) => ({ ...x })),
      gear: (state.onYou?.gear || []).map((x) => ({ ...x })),
      loot: (state.onYou?.loot || []).map((x) => ({ ...x })),
    },
  };

  if (move.kind === "cash") {
    const raw = move.amount;
    let amt;
    if (raw === "all") {
      amt = dir === "in" ? next.onYou.cash : next.stored.cash;
      if (dir === "in" && spec.vaultCap !== null) {
        amt = Math.min(amt, Math.max(0, spec.vaultCap - next.stored.cash));
      }
    } else {
      if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0 || Math.floor(raw) !== raw) {
        return { ok: false, error: "Amount must be a positive whole number.", state };
      }
      amt = raw;
    }
    if (amt <= 0) return { ok: false, error: dir === "in" ? "Nothing to put in." : "Nothing to take out.", state };
    if (dir === "in") {
      if (amt > next.onYou.cash) return { ok: false, error: "Not enough cash on you.", state };
      if (spec.vaultCap !== null && next.stored.cash + amt > spec.vaultCap) {
        return { ok: false, error: "That exceeds this vault's cash limit.", state };
      }
      next.onYou.cash -= amt;
      next.stored.cash += amt;
    } else {
      if (amt > next.stored.cash) return { ok: false, error: "Not enough cash in the vault.", state };
      next.stored.cash -= amt;
      next.onYou.cash += amt;
    }
    return { ok: true, state: next, moved: amt };
  }

  if (move.kind === "weapon") {
    const id = move.itemId;
    if (typeof id !== "string" || !id) return { ok: false, error: "Missing weapon id.", state };
    if (dir === "in") {
      const idx = next.onYou.weapons.findIndex((w) => w.id === id);
      if (idx < 0) return { ok: false, error: "Weapon not on you.", state };
      const w = next.onYou.weapons[idx];
      if (w.locked) return { ok: false, error: "Unequip the weapon in your hand first.", state };
      if (w.cheat) return { ok: false, error: "Cheat weapons can't be stored.", state };
      if (next.stored.weapons.length >= spec.lockerSlots) {
        return { ok: false, error: "Weapon locker is full.", state };
      }
      next.onYou.weapons.splice(idx, 1);
      next.stored.weapons.push(w);
      return { ok: true, state: next };
    }
    const idx = next.stored.weapons.findIndex((w) => w.id === id);
    if (idx < 0) return { ok: false, error: "Weapon not in locker.", state };
    const limit = state.carryLimit || CARRY_WEAPON_LIMIT;
    if (next.onYou.weapons.length >= limit) return { ok: false, error: "Carry limit reached (6 weapons).", state };
    const [w] = next.stored.weapons.splice(idx, 1);
    next.onYou.weapons.push(w);
    return { ok: true, state: next };
  }

  const slotKey = move.kind === "armour" ? "armorSlots" : move.kind === "gear" ? "gearSlots" : move.kind === "loot" ? "lootSlots" : null;
  if (!slotKey) return { ok: false, error: "Unknown vault section.", state };
  const from = dir === "in" ? next.onYou[move.kind] : next.stored[move.kind];
  const to = dir === "in" ? next.stored[move.kind] : next.onYou[move.kind];
  const idx = from.findIndex((item) => item.id === move.itemId);
  if (idx < 0) return { ok: false, error: "Item not found.", state };
  const [item] = from.splice(idx, 1);
  if (dir === "in") {
    const used = to.reduce((sum, x) => sum + (x.count || 1), 0);
    if (used + (item.count || 1) > spec[slotKey]) return { ok: false, error: "That section is full.", state };
  }
  to.push(item);
  return { ok: true, state: next };
}

/* ---------------- baked materials (cool steel & matte concrete, no neon) ---------------- */
function vaultFloorMat() {
  if (typeof document === "undefined") {
    return std("vault-floor-flat", { color: 0xb4b8c0, roughness: 0.58 });
  }
  const [c, g] = cnv(256, 256);
  g.fillStyle = "#b2b6be";
  g.fillRect(0, 0, 256, 256);
  grain(g, 256, 256, 10, 17);
  // subtle edge shadow and overhead light pool
  const gr = g.createRadialGradient(128, 128, 12, 128, 128, 148);
  gr.addColorStop(0, "rgba(255,255,255,0.16)");
  gr.addColorStop(1, "rgba(18,20,26,0.28)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(35,38,46,0.22)";
  g.lineWidth = 2;
  g.strokeRect(1, 1, 254, 254);
  return indoor(new THREE.MeshStandardMaterial({ map: toTex(c), roughness: 0.58, metalness: 0.05, envMapIntensity: 0.4 }), 0.2);
}

function perfBackMat() {
  if (typeof document === "undefined") {
    return std("vault-perf-flat", { color: 0x262930, roughness: 0.65, metalness: 0.45 });
  }
  const [c, g] = cnv(64, 64);
  g.fillStyle = "#262a31";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#101216";
  for (let y = 6; y < 64; y += 8) {
    for (let x = 6; x < 64; x += 8) {
      g.fillRect(x, y, 3, 3);
    }
  }
  return indoor(new THREE.MeshStandardMaterial({ map: toTex(c, { repeat: true }), roughness: 0.62, metalness: 0.45, envMapIntensity: 0.45 }), 0.14);
}

function addVaultDoor(room, x, y0, z, wallSide = "south") {
  const doorMat = std("vault-door-steel", { color: 0x1c222c, metalness: 0.72, roughness: 0.34 });
  const frameMat = std("vault-door-frame", { color: 0x12161d, metalness: 0.68, roughness: 0.42 });
  const ry = wallSide === "south" ? Math.PI : 0;
  const inDir = wallSide === "south" ? -1 : 1; // points into the room
  const w = 1.65, h = 2.35;

  // steel frame & leaf
  room.block(frameMat, w + 0.32, h + 0.16, 0.26, x, y0, z, ry, "vault-door-frame");
  room.block(doorMat, w, h, 0.16, x, y0 + 0.04, z + inDir * 0.06, ry, "vault-door");
  // hinges on left edge
  for (const hy of [0.5, 1.25, 1.98]) {
    room.block(M.gunmetal(), 0.14, 0.2, 0.18, x - w / 2 + 0.04, y0 + hy, z + inDir * 0.15, ry, "vault-hinge");
  }
  // locking wheel (spoke handle) on the outer face and bar latch inside
  room.torus(M.brushed(), 0.19, 0.022, x - 0.12, y0 + 1.15, z + inDir * 0.2, 0, 20, "vault-wheel");
  room.box(M.brushed(), 0.36, 0.025, 0.025, x - 0.12, y0 + 1.15, z + inDir * 0.2, ry, "vault-wheel-bar");
  room.box(M.brushed(), 0.025, 0.36, 0.025, x - 0.12, y0 + 1.15, z + inDir * 0.2, ry, "vault-wheel-bar");
  // interior locking crossbar
  room.box(M.gunmetal(), w - 0.22, 0.06, 0.04, x, y0 + 1.15, z + inDir * 0.16, ry, "vault-latch");
  // keypad with muted cool status dot
  room.box(M.matteBlack(), 0.14, 0.22, 0.05, x + 0.38, y0 + 1.24, z + inDir * 0.17, ry, "vault-keypad");
  room.box(glow(0x8ec5e8, 1.4), 0.04, 0.04, 0.02, x + 0.38, y0 + 1.3, z + inDir * 0.2, ry, "vault-keypad-led");
  // rivets along vertical frame rails
  for (let i = 0; i < 6; i++) {
    const ryPos = y0 + 0.25 + i * 0.38;
    room.box(M.gunmetal(), 0.04, 0.04, 0.04, x - w / 2 - 0.1, ryPos, z + inDir * 0.15, ry, "vault-rivet");
    room.box(M.gunmetal(), 0.04, 0.04, 0.04, x + w / 2 + 0.1, ryPos, z + inDir * 0.15, ry, "vault-rivet");
  }
}

function addSafe(room, x, y0, z, ry = 0) {
  const safeBody = std("vault-safe-body", { color: 0x3b3f46, metalness: 0.62, roughness: 0.4 });
  const safeTrim = std("vault-safe-trim", { color: 0x202329, metalness: 0.65, roughness: 0.38 });
  const w = 0.96, h = 1.62, d = 0.78;
  room.block(M.matteBlack(), w - 0.06, 0.06, d - 0.06, x, y0, z, ry, "safe-plinth");
  room.block(safeBody, w, h, d, x, y0 + 0.06, z, ry, "safe");
  room.box(safeTrim, w - 0.1, h - 0.12, 0.04, x, y0 + 0.06 + h / 2, z + d / 2, ry, "safe-door");
  // combination dial + 3-spoke handle
  room.cyl(M.chrome(), 0.055, 0.055, 0.04, x - 0.06, y0 + 1.05, z + d / 2 + 0.03, 12, "safe-dial", Math.PI / 2, 0);
  room.cyl(M.chrome(), 0.025, 0.025, 0.05, x - 0.06, y0 + 0.84, z + d / 2 + 0.03, 10, "safe-hub", Math.PI / 2, 0);
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3;
    room.put(M.chrome(), new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6),
      x - 0.06 + Math.sin(a) * 0.075, y0 + 0.84 + Math.cos(a) * 0.075, z + d / 2 + 0.05, 0, 0, -a, "safe-spoke");
  }
  return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, y1: y0 + 0.06 + h };
}

function addLockerRack(room, startX, y0, z, bays, perfMat) {
  const bayW = 0.72, h = 1.92, d = 0.54;
  const totalW = bays * bayW;
  const frame = M.satinBlack();
  // back perforated panel + top/bottom shelves
  room.block(perfMat, totalW, h - 0.08, 0.04, startX + totalW / 2, y0 + 0.04, z - d / 2 + 0.02, 0, "locker-back");
  room.block(frame, totalW + 0.04, 0.06, d, startX + totalW / 2, y0, z, 0, "locker-base");
  room.block(frame, totalW + 0.04, 0.06, d, startX + totalW / 2, y0 + h - 0.06, z, 0, "locker-top");
  for (let i = 0; i <= bays; i++) {
    const dx = startX + i * bayW;
    room.block(frame, 0.04, h, d, dx, y0, z, 0, "locker-divider");
    if (i < bays) {
      // inner weapon hanger bar & small bottom shelf lip
      room.box(M.gunmetal(), bayW - 0.08, 0.025, 0.025, dx + bayW / 2, y0 + h - 0.42, z, 0, "locker-bar");
      room.box(frame, bayW - 0.06, 0.03, d - 0.08, dx + bayW / 2, y0 + 0.24, z, 0, "locker-shelf");
    }
  }
  return { x0: startX, x1: startX + totalW, z0: z - d / 2, z1: z + d / 2, y0, y1: y0 + h };
}

// Build a vault room for a property tier at `origin` ({ x, y, z }).
// Returns null for motel (no vault room in PLAN.md).
export function buildVaultRoom(tier, { scene = null, origin = { x: 0, y: 0, z: 0 }, ownerId = "", guarded } = {}) {
  const spec = getVaultSpec(tier, guarded);
  if (!spec) return null;
  const { w, d, h } = spec;
  const ox = origin.x || 0, oy = origin.y || 0, oz = origin.z || 0;
  const hw = w / 2, hd = d / 2;
  const bounds = { x0: ox - hw, x1: ox + hw, y0: oy, y1: oy + h, z0: oz - hd, z1: oz + hd };

  const room = makeRoom(`vault-${tier}`, bounds);
  const wallMat = std("vault-wall", { color: 0x8b929d, roughness: 0.72, metalness: 0.04 });
  const ceilMat = std("vault-ceil", { color: 0xc2c6ce, roughness: 0.78 });
  const floorMat = vaultFloorMat();
  const perfMat = perfBackMat();

  // shell
  room.flat(floorMat, w, d, ox, oy, oz, false, 0, "vault-floor");
  room.flat(ceilMat, w, d, ox, oy + h, oz, true, 0, "vault-ceil");
  room.block(wallMat, w, h, 0.16, ox, oy, oz - hd - 0.08, 0, "wall-north");
  room.block(wallMat, w, h, 0.16, ox, oy, oz + hd + 0.08, 0, "wall-south");
  room.block(wallMat, 0.16, h, d, ox - hw - 0.08, oy, oz, 0, "wall-west");
  room.block(wallMat, 0.16, h, d, ox + hw + 0.08, oy, oz, 0, "wall-east");

  // overhead linear light strips (HDR glow only; zero dynamic lights)
  const strip = glow(0xf2f5fa, 1.5);
  room.box(strip, w * 0.56, 0.04, 0.22, ox, oy + h - 0.03, oz - d * 0.16, 0, "vault-light");
  room.box(strip, w * 0.56, 0.04, 0.22, ox, oy + h - 0.03, oz + d * 0.18, 0, "vault-light");

  // heavy vault door on south wall (+z)
  const doorX = ox;
  const doorZ = oz + hd;
  addVaultDoor(room, doorX, oy, doorZ, "south");

  // standing safe in north-east corner
  const safeX = ox + hw - 0.78;
  const safeZ = oz - hd + 0.52;
  const safeBox = addSafe(room, safeX, oy, safeZ, 0);

  // weapon locker rack along north wall, left of the safe
  const maxNorthBays = Math.max(1, Math.min(spec.lockerBays, Math.floor((w - 2.0) / 0.72)));
  const lockerX = ox - hw + 0.25;
  const lockerZ = oz - hd + 0.34;
  const lockerBox = addLockerRack(room, lockerX, oy, lockerZ, maxNorthBays, perfMat);

  // extra bays on mansions/villas go along the west wall
  const extraBays = spec.lockerBays - maxNorthBays;
  const colliders = [safeBox, lockerBox];
  if (extraBays > 0) {
    const westX = ox - hw + 0.38;
    const westZ = oz - 0.2;
    room.block(M.satinBlack(), 0.54, 1.92, Math.min(extraBays * 0.72, d - 2.0), westX, oy, westZ, 0, "locker-west");
    const halfD = Math.min(extraBays * 0.72, d - 2.0) / 2;
    colliders.push({ x0: westX - 0.27, x1: westX + 0.27, z0: westZ - halfD, z1: westZ + halfD, y0: oy, y1: oy + 1.92 });
  }

  const interactions = [
    { id: "vault-door", label: "Vault door", action: "Open", key: "E", x: doorX, y: oy + 1.15, z: doorZ - 0.55, r: 1.5 },
    { id: "vault-safe", label: "Safe", action: "Open", key: "E", x: safeX, y: oy + 1.0, z: safeZ + 0.65, r: 1.6 },
    {
      id: "vault-locker", label: "Weapon lockers", action: "Open", key: "E",
      x: (lockerBox.x0 + lockerBox.x1) / 2, y: oy + 1.05, z: lockerBox.z1 + 0.55, r: 1.8,
    },
  ];

  if (scene) room.finish(scene);

  return {
    room,
    spec,
    ownerId,
    origin: { x: ox, y: oy, z: oz },
    interactions,
    colliders,
    // simple walkability check: is (x, z) inside the room and clear of furniture?
    isClear(x, z, pad = 0.35) {
      if (x < bounds.x0 + pad || x > bounds.x1 - pad || z < bounds.z0 + pad || z > bounds.z1 - pad) return false;
      for (const c of colliders) {
        if (x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad) return false;
      }
      return true;
    },
    dispose() {
      if (!room.group) return;
      room.group.parent?.remove(room.group);
      for (const m of room.meshes) m.geometry?.dispose();
    },
  };
}
