# Coral Key resort island (online plan 41.3 stub)

Standalone module in [coral-key.js](../../src/game/isles/coral-key.js) with headless gate
[check-coralkey.mjs](../../scripts/check-coralkey.mjs) (`npm run check:coralkey`).
Does **not** modify `world-plan.js`, `water.js`, `map-edge.js`, or `property-data.js`.

## What's built
- `CORAL_KEY_SPEC`: 180 m diameter (`radius: 90`), default placement ~450 m south of the south beach
  (`{ x: 20, z: 772 }` relative to `shoreRefZ: 322`), `lodDist: 300`, five POIs all inside bounds:
  - `dock` (Coral Key Landing, north shore facing mainland, with ladder interaction)
  - `beachBar` (Driftwood Beach Bar)
  - `resort` (Coral Key Resort main building + pool)
  - `helipad` (Coral Key Helipad, raised concrete pad with H markings + beacons)
  - `guardedVilla` (Coral Key Villa walled compound, `boatOrHeliOnly: true`, entry door + For Sale sign)
- `CORAL_KEY_PROPERTY_ENTRY`: ready-to-insert `property-data.js` entry (`id: "coral-key-villa"`,
  `kind: "guarded"`, `tier: "villa"`, `price: 750000`, `garageSlots: 6`, `lockerSlots: 8`,
  `vaultCap: 1000000`, `includedGuards: 6`, `dailyIncomeRate: 0.01`, `canBeRaided: true`,
  `boatOrHeliOnly: true`).
- `buildCoralKey(scene, { center, seaY = 0, lodDist = 300 })`:
  - Returns `{ spec, propertyEntry, nearGroup, farGroup, colliders, interactions, security, lod, heistActive, updateLod, dispose }`.
  - Starts in `"far"` LOD (4-mesh silhouette). `updateLod(x, z, { heistActive })` swaps to `"near"` at `<= lodDist` (300 m).
  - Spawns zero security NPCs when idle (`security: []`).

## Integrating after 41.1 and 34.1 land
1. **Place the island (after 41.1 expands the south sea):**
   ```js
   import { SEA_Y } from "./world-plan.js";
   import { buildCoralKey, CORAL_KEY_SPEC } from "./isles/coral-key.js";

   const coralKey = buildCoralKey(scene, {
     center: CORAL_KEY_SPEC.defaultCenter, // adjust if 41.1 shifts the south sea centre
     seaY: SEA_Y,
     lodDist: CORAL_KEY_SPEC.lodDist,
   });
   // Each frame/tick:
   coralKey.updateLod(player.pos.x, player.pos.z, { heistActive: isCoralKeyHeistActive() });
   ```
   Register `coralKey.colliders` with world collision / walkable decks and `coralKey.interactions` with the interaction / boat-ladder / helipad systems.
   Add a matching island mound to the sea heightfield if boats or swimmers should ground naturally on the shore instead of stopping on the collider box.

2. **Add the villa to `src/game/property-data.js` (after 34.1 lands):**
   ```js
   import { CORAL_KEY_PROPERTY_ENTRY } from "./isles/coral-key.js";
   // Include CORAL_KEY_PROPERTY_ENTRY in the properties array (update doorPos if center moved).
   ```
   (Or use `coralKey.propertyEntry`, which already shifts `doorPos` by the placed `center` and `seaY`.)

3. **Security (41.6):** attach patrol/heist guards only when a heist or villa raid is active; keep `security` empty when idle.
