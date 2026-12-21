// Online plan 34.3 gate: inside a home (bed, wardrobe, laptop, vault hook, garage door).
// Checks:
//  1. HOME_ACTION_DEFS covers bed, wardrobe, laptop, vault, garage, exit.
//  2. Owner vs visitor permissions (visitor cannot open vault, set spawn, or run laptop security/sell;
//     owner can; visitor can exit; visitor can open wardrobe only when explicitly allowed).
//  3. Motel refuses vault and returns null for buildHomeGarage.
//  4. Garage interiors build on interior-kit.js for apartment (2), house (4), villa (6), mansion (10)
//     with valid geometry, pieces inside room bounds, and distinct bay positions.
//  5. SSR-renders LaptopMenu.jsx via Vite for safe apartment, guarded house, and motel; verifies
//     zero neon/italics/outside brands and Escape-key close wiring.
// Exit code 1 on any failure.   npm run check:homeactions
import { readFileSync } from "node:fs";

// Minimal canvas/document stub so interior-kit.js can build merged BufferGeometries in plain Node.
if (typeof globalThis.document === "undefined") {
  const noop = () => {};
  const ctx2d = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    fillRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    stroke: noop,
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }),
    putImageData: noop,
  };
  globalThis.document = {
    createElement: (tag) => (tag === "canvas" ? { width: 0, height: 0, getContext: () => ctx2d } : {}),
  };
}

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const check = (cond, good, bad) => (cond ? ok(good) : fail(bad));

const HA = await import("../src/game/home-actions.js");
const { HOME_ACTION_DEFS, createHomeActions, buildHomeGarage } = HA;

/* 1. Action definitions */
const wantActions = ["bed", "wardrobe", "laptop", "vault", "garage", "exit"];
const missing = wantActions.filter((id) => !HOME_ACTION_DEFS[id]);
check(missing.length === 0, `HOME_ACTION_DEFS defines all 6 actions (${wantActions.join(", ")})`, `missing actions: ${missing.join(", ")}`);

/* 2. Owner vs visitor permissions */
const calls = [];
const api = {
  setSpawn: async (req) => { calls.push(["setSpawn", req]); return { ok: true, action: "setSpawn" }; },
  saveLook: async (req) => { calls.push(["saveLook", req]); return { ok: true, action: "saveLook" }; },
  openVault: async (req) => { calls.push(["openVault", req]); return { ok: true, action: "openVault" }; },
  openGarage: async (req) => { calls.push(["openGarage", req]); return { ok: true, action: "openGarage" }; },
  openLaptop: async (req) => { calls.push(["openLaptop", req]); return { ok: true, action: "openLaptop" }; },
  exitHome: async (req) => { calls.push(["exitHome", req]); return { ok: true, action: "exitHome" }; },
};

const apt = createHomeActions({
  playerId: "owner-1",
  home: { id: "apt-1", tier: "apartment", ownerId: "owner-1", allowedVisitors: ["vis-1"] },
  api,
});

check(apt.canInteract("vault", "owner-1") === true, "owner can open vault on apartment", "owner blocked from vault");
check(apt.canInteract("vault", "vis-1") === false, "visitor cannot open owner's vault", "visitor allowed to open vault");
check(apt.canInteract("bed", "owner-1") === true, "owner can set spawn at bed", "owner blocked from bed");
check(apt.canInteract("bed", "vis-1") === false, "visitor cannot set spawn at owner's bed", "visitor allowed to set spawn");
check(apt.canInteract("laptop", "owner-1", "security") === true, "owner can access laptop security", "owner blocked from laptop security");
check(apt.canInteract("laptop", "owner-1", "sell") === true, "owner can access laptop sell", "owner blocked from laptop sell");
check(apt.canInteract("laptop", "vis-1", "security") === false, "visitor cannot access laptop security", "visitor allowed laptop security");
check(apt.canInteract("laptop", "vis-1", "sell") === false, "visitor cannot access laptop sell", "visitor allowed laptop sell");
check(apt.canInteract("exit", "vis-1") === true, "visitor can exit home", "visitor blocked from exit");
check(apt.canInteract("wardrobe", "vis-1") === false, "visitor cannot use wardrobe when disallowed", "visitor allowed wardrobe without permission");

const aptShared = createHomeActions({
  playerId: "owner-1",
  home: { id: "apt-2", tier: "apartment", ownerId: "owner-1", allowedVisitors: ["vis-1"], allowVisitorWardrobe: true },
  api,
});
check(aptShared.canInteract("wardrobe", "vis-1") === true, "allowed visitor can view wardrobe when enabled", "allowed visitor blocked from wardrobe");
check(aptShared.canInteract("wardrobe", "stranger") === false, "unlisted stranger cannot use wardrobe even when visitor flag is on", "stranger allowed wardrobe");

const rVisVault = await apt.runAction("vault", "vis-1");
const rVisBed = await apt.runAction("bed", "vis-1");
const rVisSec = await apt.runAction("laptop", "vis-1", { subAction: "security" });
const rVisSell = await apt.runAction("laptop", "vis-1", { subAction: "sell" });
check(
  rVisVault.ok === false && rVisVault.error === "Owner only." &&
  rVisBed.ok === false && rVisBed.error === "Owner only." &&
  rVisSec.ok === false && rVisSec.error === "Owner only." &&
  rVisSell.ok === false && rVisSell.error === "Owner only." &&
  calls.length === 0,
  "unauthorized visitor runAction calls refused with 'Owner only.' and never hit server API",
  `unexpected visitor dispatch: ${JSON.stringify({ rVisVault, rVisBed, rVisSec, rVisSell, calls })}`
);

for (const act of wantActions) {
  const res = await apt.runAction(act, "owner-1", { note: act });
  if (!res.ok) fail(`owner runAction(${act}) failed: ${JSON.stringify(res)}`);
}
check(calls.length === 6, "owner runAction dispatches all 6 actions cleanly to server API callbacks", `expected 6 dispatches, got ${calls.length}`);

/* 3. Motel refuses vault and has no private garage */
const motel = createHomeActions({
  playerId: "owner-1",
  home: { id: "motel-1", tier: "motel", ownerId: "owner-1" },
  api,
});
const rMotelVault = await motel.runAction("vault", "owner-1");
check(motel.canInteract("vault", "owner-1") === false && rMotelVault.ok === false, "motel refuses vault even for owner", `motel vault result: ${JSON.stringify(rMotelVault)}`);
check(buildHomeGarage("motel") === null, "buildHomeGarage('motel') returns null (1 street spot)", "motel unexpectedly built a garage interior");

/* 4. Per-tier garage interiors on interior-kit.js */
const expectedBays = { apartment: 2, house: 4, villa: 6, mansion: 10 };
for (const [tier, want] of Object.entries(expectedBays)) {
  const g = buildHomeGarage(tier, { origin: { x: 20, y: 0, z: -10 } });
  if (!g) { fail(`buildHomeGarage('${tier}') returned null`); continue; }
  check(g.bays === want && g.bayPositions.length === want, `${tier} garage builds with ${want} bays`, `${tier} garage got ${g.bays} bays`);

  const b = g.bounds;
  let outOfBounds = 0;
  for (const p of g.room.pieces) {
    if (p.x0 < b.x0 - 0.05 || p.x1 > b.x1 + 0.05 || p.z0 < b.z0 - 0.05 || p.z1 > b.z1 + 0.05 || p.y0 < -0.05 || p.y1 > b.H + 0.05) {
      outOfBounds++;
    }
  }
  check(outOfBounds === 0, `${tier} garage: all ${g.room.pieces.length} pieces inside room bounds`, `${tier} garage: ${outOfBounds} piece(s) out of bounds`);

  let badGeo = 0;
  for (const mesh of g.room.meshes) {
    const pos = mesh.geometry.attributes.position.array;
    if (pos.length % 9 !== 0) badGeo++;
    for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) { badGeo++; break; }
  }
  check(badGeo === 0 && g.room.meshes.length > 0 && g.room.meshes.length <= 20,
    `${tier} garage: valid geometry (${g.room.meshes.length} meshes, ${Math.round(g.room.tris)} tris)`,
    `${tier} garage geometry invalid (badGeo=${badGeo}, meshes=${g.room.meshes.length})`);
}

/* 5. SSR render check for LaptopMenu.jsx via Vite */
try {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const { LaptopMenu } = await vite.ssrLoadModule("/src/ui/LaptopMenu.jsx");

    const render = (props) => renderToString(React.createElement(LaptopMenu, props));

    const aptOverview = render({
      home: { id: "apt-1", name: "Bayview Apt 2", tier: "apartment", ownerId: "p1", ownerName: "Driver" },
      playerId: "p1",
      cars: [{ id: "c1", name: "Coupe S", status: "Stored" }],
      initialTab: "overview",
      onAction() {},
      onClose() {},
    });
    const aptSec = render({
      home: { id: "apt-1", tier: "apartment", ownerId: "p1" },
      playerId: "p1",
      initialTab: "security",
      onAction() {},
      onClose() {},
    });
    const aptGarage = render({
      home: { id: "apt-1", tier: "apartment", ownerId: "p1" },
      playerId: "p1",
      cars: [{ id: "c1", name: "Coupe S", status: "Stored" }],
      initialTab: "garage",
      onAction() {},
      onClose() {},
    });
    const houseSec = render({
      home: { id: "h-1", name: "Ridge House", tier: "house", ownerId: "p1", securityLevel: 1 },
      playerId: "p1",
      initialTab: "security",
      onAction() {},
      onClose() {},
    });
    const houseJobs = render({
      home: { id: "h-1", tier: "house", ownerId: "p1" },
      playerId: "p1",
      initialTab: "jobs",
      onAction() {},
      onClose() {},
    });
    const houseGarage = render({
      home: { id: "h-1", tier: "house", ownerId: "p1", garageUsed: 2, garageSlots: 4 },
      playerId: "p1",
      initialTab: "garage",
      onAction() {},
      onClose() {},
    });

    check(
      aptOverview.includes("Overview") && aptOverview.includes("Jobs") && aptOverview.includes("Garage") && aptOverview.includes("Security"),
      "LaptopMenu renders all 4 tabs (Overview, Jobs, Garage, Security)",
      "LaptopMenu missing one or more tabs"
    );
    check(aptSec.includes("Safe home — no raids"), "safe apartment Security tab shows 'Safe home — no raids'", "safe apartment missing 'Safe home — no raids'");
    check(aptGarage.includes("1/2"), "safe apartment Garage tab displays slot count 1/2", "apartment garage slot count missing");
    check(
      !houseSec.includes("Safe home — no raids") && houseSec.includes("Level 2") && houseSec.includes("Level 3"),
      "guarded house Security tab shows security tiers (Level 2 Patrol, Level 3 Fortress)",
      "guarded house security tab incorrect"
    );
    check(houseJobs.includes("Stage 37"), "LaptopMenu Jobs tab shows Stage 37 placeholder", "Jobs placeholder missing");
    check(houseGarage.includes("2/4"), "guarded house Garage tab displays slot count 2/4", "guarded house garage slot count missing");
  } finally {
    await vite.close();
  }
} catch (e) {
  fail("SSR render failed: " + (e.stack || e.message));
}

/* 6. Design language & brand checks */
const NEON = [/#ff4fd8/i, /#7a5cff/i, /#ff7be6/i, /255,\s*79,\s*216/, /122,\s*92,\s*255/, /WebkitBackgroundClip/, /fontStyle:\s*"italic"/, /0 0 \d+px #[0-9a-f]{3,6}/i];
const BRANDS = /chatgpt|openai|anthropic|claude|codex|gemini|google|gta|rockstar|apple|windows|macos/i;

for (const rel of ["src/ui/LaptopMenu.jsx", "src/game/home-actions.js"]) {
  const src = readFileSync(new URL("../" + rel, import.meta.url), "utf8");
  const badNeon = NEON.filter((re) => re.test(src));
  check(badNeon.length === 0, `${rel}: zero neon, gradient text, italics or coloured glows`, `${rel}: neon/style violation ${badNeon.join(", ")}`);
  check(!BRANDS.test(src), `${rel}: zero outside brands`, `${rel}: outside brand matched`);
}

const laptopSrc = readFileSync(new URL("../src/ui/LaptopMenu.jsx", import.meta.url), "utf8");
check(/e\.key === "Escape"/.test(laptopSrc) && /onClose/.test(laptopSrc), "LaptopMenu handles Escape to close cleanly", "LaptopMenu missing Escape handler");

console.log(fails ? `\n${fails} home-actions check(s) failed` : "\nall home-actions checks passed");
process.exit(fails ? 1 : 0);
