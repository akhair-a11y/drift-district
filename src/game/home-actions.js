// Online plan 34.3: Inside a home — action definitions, permission-checked dispatcher,
// and lightweight per-tier private garage interiors built on interior-kit.js.
// Connects 34.2 (home-interior.js action points) with 34.5 (vault-room.js / VaultScreen.jsx)
// and 33.3 (server-authoritative vault API). The browser only asks; injected server callbacks decide.
import * as THREE from "three";
import { cnv, toTex, grain, std, glow, M, makeRoom, toolCabinet, tyreGeo } from "./interior-kit.js";

export const HOME_TIER_SPECS = {
  motel: { label: "Motel Room", kind: "safe", garageSlots: 1, garageBays: 0, lockerSlots: 2, vaultCap: 0, guards: 0, raidable: false },
  apartment: { label: "Apartment", kind: "safe", garageSlots: 2, garageBays: 2, lockerSlots: 4, vaultCap: 20000, guards: 0, raidable: false },
  house: { label: "Guarded House", kind: "guarded", garageSlots: 4, garageBays: 4, lockerSlots: 6, vaultCap: 250000, guards: 4, raidable: true },
  villa: { label: "Guarded Villa", kind: "guarded", garageSlots: 6, garageBays: 6, lockerSlots: 8, vaultCap: 1000000, guards: 6, raidable: true },
  mansion: { label: "Landmark Mansion", kind: "guarded", garageSlots: 10, garageBays: 10, lockerSlots: 12, vaultCap: null, guards: 8, raidable: true },
};

export const GARAGE_BAYS = {
  motel: 0,
  apartment: 2,
  house: 4,
  villa: 6,
  mansion: 10,
};

// Action IDs align with 34.2 (home-interior.js action points) and 34.5 (vault-room.js / VaultScreen).
export const HOME_ACTION_DEFS = {
  bed: {
    id: "bed",
    label: "Bed",
    prompt: "Set spawn point",
    key: "E",
    ownerOnly: true,
    allowVisitor: false,
    apiMethod: "setSpawn",
    radius: 2.0,
    requiresVault: false,
  },
  wardrobe: {
    id: "wardrobe",
    label: "Wardrobe",
    prompt: "Open wardrobe",
    key: "E",
    ownerOnly: false,
    allowVisitor: false, // allowed for visitors only when home enables visitor wardrobe access
    visitorFlag: "allowVisitorWardrobe",
    apiMethod: "saveLook",
    radius: 2.0,
    requiresVault: false,
  },
  laptop: {
    id: "laptop",
    label: "Laptop",
    prompt: "Open laptop",
    key: "E",
    ownerOnly: false,
    allowVisitor: true,
    ownerOnlySubActions: ["security", "sell", "upgradeSecurity", "sellHome"],
    apiMethod: "openLaptop",
    radius: 1.8,
    requiresVault: false,
  },
  vault: {
    id: "vault",
    label: "Vault",
    prompt: "Open vault",
    key: "E",
    ownerOnly: true,
    allowVisitor: false,
    apiMethod: "openVault",
    radius: 2.0,
    requiresVault: true,
    refuseTiers: ["motel"],
  },
  garage: {
    id: "garage",
    label: "Garage",
    prompt: "Open garage door",
    key: "E",
    ownerOnly: false,
    allowVisitor: false,
    visitorFlag: "allowVisitorGarage",
    apiMethod: "openGarage",
    radius: 2.2,
    requiresVault: false,
  },
  exit: {
    id: "exit",
    label: "Exit",
    prompt: "Leave home",
    key: "E",
    ownerOnly: false,
    allowVisitor: true,
    apiMethod: "exitHome",
    radius: 2.2,
    requiresVault: false,
  },
};

function getSubAction(payload) {
  if (!payload || typeof payload !== "object") return null;
  return payload.subAction || payload.action || payload.tab || null;
}

function isOwnerOnlyLaptopSub(sub) {
  if (!sub) return false;
  return HOME_ACTION_DEFS.laptop.ownerOnlySubActions.includes(String(sub));
}

export function createHomeActions({ playerId = null, home = {}, api = {} } = {}) {
  const safeHome = home || {};
  const tier = safeHome.tier || "apartment";
  const ownerId = safeHome.ownerId ?? playerId;

  const isOwner = (actorId) => actorId != null && ownerId != null && actorId === ownerId;

  const isAllowedVisitor = (actorId) => {
    if (actorId == null || isOwner(actorId)) return false;
    if (Array.isArray(safeHome.allowedVisitors)) return safeHome.allowedVisitors.includes(actorId);
    if (Array.isArray(safeHome.visitors)) return safeHome.visitors.includes(actorId);
    return safeHome.allowVisitors !== false;
  };

  const visitorFlagEnabled = (flag) => {
    if (!flag) return false;
    if (safeHome[flag] === true) return true;
    if (flag === "allowVisitorWardrobe") {
      return Boolean(safeHome.visitorCanWardrobe || safeHome.permissions?.wardrobe);
    }
    if (flag === "allowVisitorGarage") {
      return Boolean(safeHome.visitorCanGarage || safeHome.permissions?.garage);
    }
    return false;
  };

  function canInteract(actionId, actorId, subAction = null) {
    const def = HOME_ACTION_DEFS[actionId];
    if (!def || actorId == null) return false;

    if (def.refuseTiers && def.refuseTiers.includes(tier)) return false;

    if (isOwner(actorId)) return true;

    // Visitors can never use owner-only actions (vault, bed spawn, laptop security/sell).
    if (def.ownerOnly) return false;

    if (actionId === "exit") return true;

    if (!isAllowedVisitor(actorId)) return false;

    if (actionId === "laptop") {
      if (isOwnerOnlyLaptopSub(subAction)) return false;
      return true;
    }

    if (def.visitorFlag) return visitorFlagEnabled(def.visitorFlag);

    return Boolean(def.allowVisitor);
  }

  async function runAction(actionId, actorId, payload = {}) {
    const def = HOME_ACTION_DEFS[actionId];
    if (!def) return { ok: false, error: `Unknown home action: ${String(actionId)}` };

    if (def.refuseTiers && def.refuseTiers.includes(tier)) {
      return { ok: false, error: "This home does not have a vault." };
    }

    const subAction = getSubAction(payload);
    if (!canInteract(actionId, actorId, subAction)) {
      return { ok: false, error: "Owner only." };
    }

    const fn = api && api[def.apiMethod];
    if (typeof fn !== "function") {
      return { ok: false, error: `Missing handler: ${def.apiMethod}` };
    }

    const req = {
      actionId,
      subAction,
      actorId,
      homeId: safeHome.id ?? null,
      ownerId,
      tier,
      isOwner: isOwner(actorId),
      ...(payload && typeof payload === "object" ? payload : {}),
    };

    if (actionId === "garage" && tier === "motel") {
      req.garage = null;
      req.streetSpot = true;
      req.bays = 0;
    }

    return await fn(req);
  }

  return {
    defs: HOME_ACTION_DEFS,
    tier,
    spec: HOME_TIER_SPECS[tier] || HOME_TIER_SPECS.apartment,
    ownerId,
    isOwner,
    canInteract,
    runAction,
    buildGarage: (opts) => buildHomeGarage(tier, opts),
  };
}

/* ---------------- per-tier private garage interiors (interior-kit.js) ---------------- */

const GARAGE_LAYOUTS = {
  apartment: { cols: 2, rows: 1, bayW: 3.6, bayL: 6.0, aisle: 3.6, padX: 1.6, H: 3.8 },
  house: { cols: 2, rows: 2, bayW: 3.7, bayL: 6.0, aisle: 5.2, padX: 1.8, H: 4.0 },
  villa: { cols: 3, rows: 2, bayW: 3.8, bayL: 6.2, aisle: 5.6, padX: 2.0, H: 4.2 },
  mansion: { cols: 5, rows: 2, bayW: 3.8, bayL: 6.4, aisle: 6.0, padX: 2.2, H: 4.6 },
};

function garageFloorMat(tier, w, d, bays) {
  const S = 512, [c, g] = cnv(S, S);
  g.fillStyle = "#2d3036";
  g.fillRect(0, 0, S, S);
  grain(g, S, S, 7, 17 + bays);
  g.strokeStyle = "rgba(255,255,255,0.06)";
  g.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    const p = (i / 4) * S;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
  }
  const t = toTex(c, { repeat: true });
  t.repeat.set(Math.max(1, Math.round(w / 6)), Math.max(1, Math.round(d / 6)));
  const m = new THREE.MeshStandardMaterial({
    map: t,
    emissiveMap: t,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.12,
    roughness: 0.36,
    metalness: 0.1,
    envMapIntensity: 0.3,
  });
  m.name = `int-home-garage-floor-${tier}`;
  return m;
}

function normalizeOrigin(origin) {
  if (Array.isArray(origin)) return { x: Number(origin[0]) || 0, y: 0, z: Number(origin[1]) || 0 };
  if (origin && typeof origin === "object") {
    return { x: Number(origin.x) || 0, y: Number(origin.y) || 0, z: Number(origin.z) || 0 };
  }
  return { x: 0, y: 0, z: 0 };
}

export function buildHomeGarage(tier, { scene = null, origin = { x: 0, y: 0, z: 0 } } = {}) {
  const layout = GARAGE_LAYOUTS[tier];
  if (!layout) return null; // motel (1 street spot) and unknown tiers have no private garage interior

  const o = normalizeOrigin(origin);
  const { cols, rows, bayW, bayL, aisle, padX, H } = layout;
  const w = cols * bayW + padX * 2;
  const d = rows === 1 ? bayL + aisle + 1.4 : bayL * 2 + aisle + 1.6;
  const hw = w / 2, hd = d / 2;
  const bounds = { x0: -hw, x1: hw, z0: -hd, z1: hd, H };
  const shift = o.x || o.z ? { dx: o.x, dz: o.z } : null;
  const room = makeRoom(`home-garage-${tier}`, bounds, shift);

  const wallMat = std(`home-garage-wall-${tier}`, { color: 0x3b3f47, roughness: 0.78 });
  const trimMat = std(`home-garage-trim-${tier}`, { color: 0x262930, roughness: 0.6 });
  const lineMat = std("home-garage-line", { color: 0xd8dad6, roughness: 0.5 });
  const ceilMat = std("home-garage-ceil", { color: 0x2c2f35, roughness: 0.86 });
  const doorMat = std("home-garage-door", { color: 0x525760, metalness: 0.35, roughness: 0.45 });
  const lightMat = glow(0xf4f3ef, 1.8);
  const floorMat = garageFloorMat(tier, w, d, cols * rows);

  // Shell: floor, ceiling, walls, base plinth trim
  room.flat(floorMat, w, d, 0, 0.02, 0, false, 0, "floor");
  room.flat(ceilMat, w, d, 0, H - 0.01, 0, true, 0, "ceiling");
  room.panel(wallMat, w, H, 0, H / 2, -hd + 0.02, 0, 0, "wall-north");
  room.panel(wallMat, w, H, 0, H / 2, hd - 0.02, Math.PI, 0, "wall-south");
  room.panel(wallMat, d, H, -hw + 0.02, H / 2, 0, Math.PI / 2, 0, "wall-west");
  room.panel(wallMat, d, H, hw - 0.02, H / 2, 0, -Math.PI / 2, 0, "wall-east");

  // Waist-height neutral trim strip on side/back walls
  room.box(trimMat, w - 0.2, 0.14, 0.06, 0, 1.1, -hd + 0.05, 0, "trim");
  room.box(trimMat, 0.06, 0.14, d - 0.2, -hw + 0.05, 1.1, 0, 0, "trim");
  room.box(trimMat, 0.06, 0.14, d - 0.2, hw - 0.05, 1.1, 0, 0, "trim");

  // Overhead neutral white light strips (no neon colors)
  const stripCols = Math.min(cols, 3);
  for (let i = 0; i < stripCols; i++) {
    const lx = stripCols === 1 ? 0 : -hw + 2.4 + (i / (stripCols - 1)) * (w - 4.8);
    room.box(lightMat, 0.28, 0.05, Math.max(2.6, d - 4.0), lx, H - 0.08, 0, 0, "ceiling-light");
  }

  // Painted bays and computed spawn transforms
  const bayPositions = [];
  const startX = -((cols - 1) * bayW) / 2;
  const rowDefs = rows === 1
    ? [{ z: -hd + bayL / 2 + 0.7, ry: 0 }]
    : [
        { z: -hd + bayL / 2 + 0.8, ry: 0 },
        { z: hd - bayL / 2 - 0.8, ry: Math.PI },
      ];

  let idx = 0;
  for (let r = 0; r < rowDefs.length; r++) {
    const row = rowDefs[r];
    for (let c = 0; c < cols; c++) {
      const bx = startX + c * bayW;
      // Bay floor side lines + wheel stop
      room.box(lineMat, 0.08, 0.01, bayL - 0.6, bx - bayW / 2 + 0.14, 0.03, row.z, 0, "bay-line");
      room.box(lineMat, 0.08, 0.01, bayL - 0.6, bx + bayW / 2 - 0.14, 0.03, row.z, 0, "bay-line");
      const stopZ = row.ry === 0 ? row.z - bayL / 2 + 0.6 : row.z + bayL / 2 - 0.6;
      room.block(M.rubber(), 2.1, 0.11, 0.22, bx, 0.02, stopZ, 0, "wheel-stop");
      bayPositions.push({
        index: idx,
        slot: idx + 1,
        x: o.x + bx,
        y: o.y,
        z: o.z + row.z,
        ry: row.ry,
      });
      idx++;
    }
  }

  // Roll-up garage door (street exit) on south wall for 1-row, west/east wall offset for 2-row
  if (rows === 1) {
    room.box(doorMat, 5.2, 2.8, 0.12, 0, 1.4, hd - 0.08, 0, "garage-door");
    room.box(M.brushed(), 5.36, 0.1, 0.16, 0, 2.84, hd - 0.08, 0, "garage-door-frame");
  } else {
    room.box(doorMat, 0.12, 2.9, 4.4, hw - 0.08, 1.45, 0, 0, "garage-door");
    room.box(M.brushed(), 0.16, 0.1, 4.56, hw - 0.08, 2.94, 0, 0, "garage-door-frame");
  }

  // Walk-in door back to the home interior
  const homeDoorLocalX = -hw + 0.08;
  const homeDoorLocalZ = rows === 1 ? hd - 1.9 : 0;
  room.box(M.gunmetal(), 0.1, 2.2, 1.1, homeDoorLocalX, 1.1, homeDoorLocalZ, 0, "home-door");
  room.box(M.chrome(), 0.14, 0.05, 0.16, homeDoorLocalX + 0.04, 1.0, homeDoorLocalZ + 0.36, 0, "home-door-handle");

  // Compact tool cabinet & spare tyres tucked inside the west/north pad (clear of bays)
  toolCabinet(room, -hw + 0.8, -hd + 0.65, 0, 1.1, 0.9, trimMat, lineMat);
  room.geo(M.rubber(), tyreGeo(0.32, 0.24, true), hw - 0.65, 0.34, -hd + 0.55, Math.PI / 2, "spare-tyre");

  const targetScene = scene || new THREE.Scene();
  room.finish(targetScene);
  if (o.y) {
    room.group.position.y = o.y;
    room.group.updateMatrix();
  }

  return {
    tier,
    bays: bayPositions.length,
    bayPositions,
    bounds: room.bounds,
    doorPoint: rows === 1
      ? { x: o.x, y: o.y, z: o.z + hd - 1.2 }
      : { x: o.x + hw - 1.2, y: o.y, z: o.z },
    homeDoorPoint: { x: o.x + homeDoorLocalX + 1.0, y: o.y, z: o.z + homeDoorLocalZ },
    room,
    group: room.group,
  };
}
