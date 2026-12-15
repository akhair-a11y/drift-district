# Weapons (R15, B-weapons)

## What the player has
- No weapon wheel. Q / mouse wheel go through what you carry; 1 fists, 2-5 the four places, 6 bat; TAB swaps back.
- Four places on the body (`src/game/holsters.js`): right thigh holster, left thigh holster (one-handed guns),
  shoulder sling and across the back (long guns). Taking a gun you weren't carrying puts it in a place; the least used
  gun of its kind is stowed (still owned, comes back when you pick it).
- Gun models: CC0 Quaternius + Kenney (`src/game/gun-models.js`, `src/game/models/guns.js`, sources in
  `assets/models/guns/`, credits in `assets/models/CREDITS-weapons.md`, packing in `tools/guns/`). `buildWeapon`
  (18-combat-core.js) returns these, so the store, pickups and friends all get them.

## How it works
- `syncLoadout` keeps the places; `updateCarry` builds and fits the guns, sheaths, thigh bands and slings to the body
  every time the look changes (measured from the real body vertices, BASE skinned bodies included).
- Swaps (`startSwap` / `swapPose`): the gun hand goes to the place, the gun turns to meet it, and it appears / goes at
  the exact pose. The left holster uses a hand-to-hand pass in front of the chest. Fire waits until the new gun is in hand.
- Seated in a vehicle the carried guns are hidden; lying prone the holsters turn to the top of the thigh.
- Online: the snapshot's `cr` (weapon numbers in `SLOTS` order) draws a friend's carried guns (31-online-sync.js).

## Checks
`npm run check:holsters` (loadout, fit on every body/outfit standing/walking/running, swap seams, running swaps, car,
online). Also check:shoot, check:hands, check:stance, check:rig, check:bail, check:dive touch this code.
