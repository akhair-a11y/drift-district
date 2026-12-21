# Stage 34: Homes (4 parts)

Goal (PLAN.md, "Houses and properties"): the starter motel, 6 private apartments and 11 one-owner guarded houses
(6 houses, 3 villas, 2 mansions), buyable now and raidable from stage 39. Runs in parallel with stage 35. Folds in
the home half of co-op item R74. Stage gate: `check:homes`.

## 34.1 Property catalogue, places and buy/sell
- Depends on: 33.1.
- Files: `src/game/property-data.js` (every property: id, kind, tier, price, garage and locker slots, vault cap, door
  position), `worker/property.js`, `worker/db.js` (tables `properties`, `owned_properties`), `scripts/check-homes.mjs`.
  Door and sign positions on the map: ask the city lane owner on the board before touching world files.
- Build: buy at list price (Bank first), sell back, motel free for everyone. A player holds at most 2 guarded houses;
  a guarded house has one owner (first come first served) whose name shows on the map and door.
- Checks: `check:homes` (server part: buy, sell, second buyer of an owned guarded house refused, 3rd guarded house
  refused, not enough money refused).

## 34.2 Private interior copies
- Depends on: 34.1. Beside: 34.3.
- Files: `src/game/home-interior.js` (one template per tier on `interior-kit.js` / `interiors.js`, furniture swaps),
  `scripts/check-homes.mjs`.
- Build: the door of a safe home takes you into your own copy; ten owners of one apartment each see only their own.
  The owner can invite friends in. Inside, PvP is off and police can't follow.
- Checks: two players own the same apartment and each sees only their own interior; PvP off and police blocked inside.

## 34.3 Inside a home: bed, wardrobe, laptop, vault, garage door
- Depends on: 34.2, 33.3 (vault API).
- Files: `src/game/home-actions.js`, `src/ui/LaptopMenu.jsx`, the garage interior (one per tier, same kit).
- Build: bed (set spawn point and save), wardrobe (saved look), laptop (jobs placeholder for 37, garage list for 35,
  security for 39), vault (per-tier cap, owner only), door to the garage.
- Checks: spawn at home after a long absence (with 32.3); vault cap; only the owner opens the vault.

## 34.4 Guarded house purchase rules and signs
- Depends on: 34.1. Beside: 34.2.
- Files: `src/game/property-signs.js` (For sale signs, owner name on the door and map pin via `gps.js` map uses),
  `scripts/check-homes.mjs`.
- Build: For sale sign buys at list price; the map shows owned houses with the owner's name; property lines stored
  for stage 39's guards and raids.
- Checks: `check:homes` stage gate (all of the above).
