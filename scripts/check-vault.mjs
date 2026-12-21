// Online plan 34.5 gate: vault room (3D interior kit), pure server-style move contract, and VaultScreen UI.
// Exit code 1 on any failure.   npm run check:vault
import { readFileSync } from "node:fs";
import {
  CARRY_WEAPON_LIMIT, DEFAULT_RAID_CUT, VAULT_TIERS,
  applyVaultMoveStub, buildVaultRoom, computeRaidLimit, getVaultSpec,
} from "../src/game/vault-room.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);

/* ---------- 1. tier specs & 3D room builder ---------- */
if (buildVaultRoom("motel") !== null || getVaultSpec("motel") !== null) {
  fail("motel must not have a vault room");
} else {
  ok("motel has no vault room");
}

const expectCaps = { apartment: 20000, house: 250000, villa: 1000000, mansion: null };
const expectLockers = { apartment: 4, house: 6, villa: 8, mansion: 12 };
const expectGuarded = { apartment: false, house: true, villa: true, mansion: true };

for (const tier of ["apartment", "house", "villa", "mansion"]) {
  const built = buildVaultRoom(tier, { origin: { x: 12, y: 0, z: -8 }, ownerId: "u1" });
  if (!built) { fail(`${tier}: buildVaultRoom returned null`); continue; }
  const { spec, interactions, isClear, room } = built;
  if (spec.vaultCap !== expectCaps[tier] || spec.lockerSlots !== expectLockers[tier] || spec.guarded !== expectGuarded[tier]) {
    fail(`${tier}: spec mismatch ${JSON.stringify(spec)}`);
  }
  const ids = interactions.map((i) => i.id);
  for (const need of ["vault-door", "vault-safe", "vault-locker"]) {
    if (!ids.includes(need)) fail(`${tier}: missing interaction ${need}`);
  }
  if (!isClear(12, -8)) fail(`${tier}: room centre is blocked`);
  for (const pt of interactions) {
    if (!isClear(pt.x, pt.z, 0.25)) fail(`${tier}: interaction ${pt.id} stands in a collider`);
  }
  const doorPieces = room.pieces.filter((p) => p.tag.startsWith("vault-door"));
  const safePieces = room.pieces.filter((p) => p.tag === "safe");
  const lockerPieces = room.pieces.filter((p) => p.tag === "locker-back");
  if (!doorPieces.length || !safePieces.length || !lockerPieces.length) {
    fail(`${tier}: missing 3D door/safe/locker geometry`);
  }
}
ok("all 4 vault tiers build cleanly with clear door/safe/locker paths and PLAN caps");

/* ---------- 2. raid limit math ---------- */
if (computeRaidLimit(20000, getVaultSpec("apartment")) !== 0) fail("safe apartment must have 0 raid limit");
if (computeRaidLimit(250000, getVaultSpec("house")) !== Math.floor(250000 * DEFAULT_RAID_CUT)) fail("house raid limit wrong");
if (computeRaidLimit(1000000, getVaultSpec("villa")) !== 100000) fail("villa raid limit wrong");
if (computeRaidLimit(500000, getVaultSpec("mansion")) !== 50000) fail("mansion raid limit wrong");
if (computeRaidLimit(-500, getVaultSpec("house")) !== 0) fail("negative cash must give 0 raid limit");
ok("raid limit is 0 on safe homes and 10% on guarded homes");

/* ---------- 3. server-style move contract ---------- */
const baseApt = () => ({
  tier: "apartment",
  guarded: false,
  carryLimit: CARRY_WEAPON_LIMIT,
  stored: {
    cash: 15000,
    weapons: [{ id: "w1", name: "Carbine", ammo: 60 }],
    armour: [{ id: "a1", name: "Kevlar Vest", count: 1 }],
    gear: [{ id: "g1", name: "Lockpick", count: 2 }],
    loot: [{ id: "l1", name: "Gold Watch", count: 3, value: 1200 }],
  },
  onYou: {
    cash: 12000,
    weapons: [
      { id: "w2", name: "Sidearm", ammo: 24, locked: true },
      { id: "w3", name: "Pump Shotgun", ammo: 12 },
      { id: "wc", name: "Heavy Launcher", ammo: 99, cheat: true },
    ],
    armour: [],
    gear: [],
    loot: [],
  },
});

{
  let r = applyVaultMoveStub(baseApt(), { kind: "cash", dir: "in", amount: 1000 });
  if (!r.ok || r.state.stored.cash !== 16000 || r.state.onYou.cash !== 11000) fail("put in $1,000 failed");
  r = applyVaultMoveStub(r.state, { kind: "cash", dir: "in", amount: 10000 });
  if (r.ok) fail("put in $10,000 exceeded apartment $20,000 cap");
  r = applyVaultMoveStub(r.state, { kind: "cash", dir: "in", amount: "all" });
  if (!r.ok || r.state.stored.cash !== 20000 || r.state.onYou.cash !== 7000) fail("put in all didn't respect cap");
  r = applyVaultMoveStub(r.state, { kind: "cash", dir: "out", amount: 10000 });
  if (!r.ok || r.state.stored.cash !== 10000 || r.state.onYou.cash !== 17000) fail("take out $10,000 failed");
  r = applyVaultMoveStub(r.state, { kind: "cash", dir: "out", amount: "all" });
  if (!r.ok || r.state.stored.cash !== 0 || r.state.onYou.cash !== 27000) fail("take out all failed");

  // faked/invalid console moves refused
  for (const bad of [
    { kind: "cash", dir: "out", amount: -500 },
    { kind: "cash", dir: "in", amount: 0 },
    { kind: "cash", dir: "out", amount: NaN },
    { kind: "cash", dir: "out", amount: Infinity },
    { kind: "cash", dir: "out", amount: 12.5 },
    { kind: "cash", dir: "out", amount: "999999" },
    { kind: "cash", dir: "steal", amount: 100 },
    { kind: "diamonds", dir: "out", amount: 1 },
  ]) {
    const res = applyVaultMoveStub(baseApt(), bad);
    if (res.ok) fail(`bad move accepted: ${JSON.stringify(bad)}`);
  }

  // weapon locking, cheat refusal, slot caps
  if (applyVaultMoveStub(baseApt(), { kind: "weapon", dir: "in", itemId: "w2" }).ok) fail("locked weapon in hand was stored");
  if (applyVaultMoveStub(baseApt(), { kind: "weapon", dir: "in", itemId: "wc" }).ok) fail("cheat weapon was stored");
  const movedW = applyVaultMoveStub(baseApt(), { kind: "weapon", dir: "in", itemId: "w3" });
  if (!movedW.ok || movedW.state.stored.weapons.length !== 2) fail("unlocked weapon couldn't be stored");

  const fullApt = baseApt();
  fullApt.stored.weapons = [1, 2, 3, 4].map((n) => ({ id: "sw" + n, name: "Rifle " + n, ammo: 30 }));
  if (applyVaultMoveStub(fullApt, { kind: "weapon", dir: "in", itemId: "w3" }).ok) fail("full apartment locker accepted a 5th weapon");

  const fullCarry = baseApt();
  fullCarry.onYou.weapons = [1, 2, 3, 4, 5, 6].map((n) => ({ id: "cw" + n, name: "Gun " + n, ammo: 10 }));
  if (applyVaultMoveStub(fullCarry, { kind: "weapon", dir: "out", itemId: "w1" }).ok) fail("full carry limit accepted a 7th weapon");

  // mansion has no cash cap
  const mansion = { ...baseApt(), tier: "mansion", guarded: true };
  mansion.stored.cash = 5000000;
  mansion.onYou.cash = 500000;
  const mRes = applyVaultMoveStub(mansion, { kind: "cash", dir: "in", amount: "all" });
  if (!mRes.ok || mRes.state.stored.cash !== 5500000) fail("mansion unlimited vault rejected deposit");

  // loot out/in
  const lOut = applyVaultMoveStub(baseApt(), { kind: "loot", dir: "out", itemId: "l1" });
  if (!lOut.ok || lOut.state.stored.loot.length !== 0 || lOut.state.onYou.loot.length !== 1) fail("loot take out failed");

  ok("move contract enforces caps, locks, cheat refusal, slot limits and rejects faked amounts");
}

/* ---------- 4. VaultScreen SSR & design-language hygiene ---------- */
{
  const src = readFileSync(new URL("../src/ui/VaultScreen.jsx", import.meta.url), "utf8");
  for (const banned of [/Beretta/i, /Serum/i, /Safebox/i, /Robux/i, /Fortify/i, /\bVests\b/, /localStorage/, /#ff4fd8/i, /#7a5cff/i, /fontStyle:\s*"italic"/]) {
    if (banned.test(src)) fail(`VaultScreen.jsx contains forbidden pattern: ${banned}`);
  }
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: false, logLevel: "silent", appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const { VaultScreen } = await vite.ssrLoadModule("/src/ui/VaultScreen.jsx");

    const guardedState = { ...baseApt(), tier: "house", guarded: true };
    guardedState.stored.cash = 200000;
    const gHtml = renderToString(React.createElement(VaultScreen, {
      vault: guardedState,
      onMove: async () => ({ ok: true }),
      onClose: () => {},
    }));
    for (const need of [
      "Vault", "Stored", "On you", "Take out", "Put in", "$1,000", "$10,000", "All",
      'data-raid-limit="20000"', "Weapons", "Armour", "Gear", "Loot", "Gold Watch",
      'data-locked="1"', "In hand", "Cheat item",
    ]) {
      if (!gHtml.includes(need)) fail(`guarded VaultScreen missing: ${need}`);
    }
    if (!gHtml.includes("1/6")) fail("guarded VaultScreen missing locker count 1/6");

    const safeHtml = renderToString(React.createElement(VaultScreen, {
      vault: baseApt(),
      onMove: async () => ({ ok: true }),
      onClose: () => {},
    }));
    if (safeHtml.includes("data-raid-limit") || safeHtml.includes("Raid limit")) {
      fail("safe apartment VaultScreen must not show Raid limit");
    }
    if (!safeHtml.includes("$20,000")) fail("safe apartment VaultScreen missing $20,000 cap");
    if (VAULT_TIERS.mansion.vaultCap !== null) fail("mansion cap must be null (no limit)");

    ok("VaultScreen renders Stored/On you, collapsible sections, locks, and raid limit only on guarded homes");
  } finally {
    await vite.close();
  }
}

console.log(fails ? `\n${fails} vault check(s) failed` : "\nall vault checks passed");
process.exit(fails ? 1 : 0);
