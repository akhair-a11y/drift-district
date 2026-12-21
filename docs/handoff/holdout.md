# R71: LAST STAND at FORT HALCYON (A-holdout)

The owner's ask (R71 in the roadmap's shared co-op PvE queue): "Survival. Defend a position against escalating waves
of armed enemies. Reuse existing survival systems."

## Where
- Open, level, dry ground in the far south-west of the redeveloped map (Lantern Point side, Dry Creek edge): the
  compound's middle is `HD.at` = (-390, 206) in `src/game/mg-holdout.js`. Picked with a headless probe: nothing
  solid within 26 m, no water, ground dead level, nearest road 30 m from the middle (16 m clear of the walls), trees
  only at 27-28 m (outside the area), more than 70 m from any other minigame place and 446 m from the Cinder Yard.
- Places (activity-places.js, defined in mg-holdout.js): `holdout` (LAST STAND, start zone at local (-6, -17),
  outside the south wall) and `holdout-endless` (LAST STAND ENDLESS, local (6, -17)). The compound is anchored on
  `holdout` less its offset, so `movePlace("holdout", ...)` moves everything. New map only (`NEWMAP`), like the
  deathmatch.
- Map: no `gps.js` edit was needed. `gpsPlaces()` already adds every registered activity with a place via
  `actGpsPlaces()` and gives it the use "activity", so both starts show on the map with a pin (checked in
  `check:holdout` part idle and by `check:mapuses`).

## How it works (`src/game/mg-holdout.js`, registered in `minigames.js` after zombies)
- Built exactly like zombie survival (`mg-zombies.js`) on `activity.js` + `mg-npc.js` (not edited).
- The compound (local, heading 0): 8 sandbag wall runs (`WALLS`, 1.05 m high, gaps in each side's middle and at the
  corners), 2 crates, 4 light poles, a radio mast with a flag on the hold point, a ring on the ground (radius
  `HD.holdR` 5 m), 4 pickups (2 health, 2 ammo). Colliders are made with `c.off = true` and switched on only while
  playing; the group is hidden when idle.
- Waves (`HD.waves` 6, 8, 10, 12, 14, 16, 18, 22; x (1 + 0.3 per extra player)); ENDLESS adds 3 per wave past 8 and
  +10% health per wave. At most `min(NPC.maxActive, HD.maxAlive=10)` alive at once. Spawns: 12 points on a 21.5 m
  ring (outside the walls), `spawnSpot` away from players.
- Kinds (mg-npc.js only): the first of each wave is a gunman; then a gun share of 0.3 + 0.08 per wave (max 0.85);
  rivals from wave 3 (0.15 per wave past 2 of the guns, max 0.6); the rest thugs. From wave 4, 20% (+10% a wave,
  max 50%) come armoured: `spawnEnemy(..., { hpMul: 1.8, look: ARMOR_LOOK })`.
- Who does what (`steer()`, host): thugs push the hold point (`mgGoal = "vip"`, the squad's `vip()` is a fake ped at
  the mast, so its flow field leads them in through the gaps) unless a player is within 8 m (then they fight);
  rivals push the point via the squad's `roam` hook (each to its own spot in the ring) until they're in, then fight
  from there; gunmen hang back and shoot. `vipHurt` is a no-op (hitting the mast does nothing).
- The HOLD (`capture()`, host): enemies in the ring and no living player in it fill `D.cap` at 1/12 per second;
  a living player in the ring drains it at 1/24 per second. Full: `D.lost`, everyone loses "POSITION LOST". HUD
  shows `HOLD [bar] NN%` (or "HOLD secure"); the ring turns orange/red and pulses, the flag drops down the mast.
- Breather (`HD.rest` 12 s): +30 health, ammo topped up, pickups back. Loadout: pistol, smg, shotgun, assault rifle
  (rifle selected). Leaving the area (32 m from the middle for 10 s) puts you out ("LEFT THE POSITION").
- Score: waves held x 500 + your kills x 100. Win: "YOU HELD THE LINE".
- Online: the host runs the enemies, the waves and the bar. `hostNet` = { w, st, t, l (left), v (won), c (bar),
  x (lost), k (kills per player), e (squadNet) }, about 300 bytes with 5-8 enemies. Members draw the enemies with
  `showHostEnemies`/`stepHostEnemies` and shoot them (cophit); their hits on members are direct "mg" messages. The
  host leaving (state older than 3.5 s) ends it for members ("HOST LEFT").

## The gate: `npm run check:holdout` (scripts/check-holdout.mjs, ~40 s locally)
Place open/dry/level and clear (also of Cinder Yard), prompts, map pins; nothing running idle; compound solid only
while playing; solo loadout, police and cheat off; flow field reaches every spawn; armed enemies come from the edges
and shoot you; 8 waves won with the right score; waves grow, more guns later, rivals from wave 3, armoured ones;
breather; enemies push the ring by themselves, a player in it stops and drains the bar, out of it the bar fills and
loses; leaving the area / wasted puts you out; ENDLESS past 8; a big wave never over the cap; host with a fake peer
(enemy hits reach the friend, their kill counts, compact state with the bar); member (drawn + shootable host enemies,
their shot hurts, kills score, HUD bar, breather, the host's loss and win, host leaving); clean-up after. Passed on
seeds 1-7.

## Where it stopped / next
- Done: everything above, on branch `a/holdout-1`. Not merged (the coordinator merges and ticks R71).
- Ideas if the owner wants more: mounted gun on the mast, a supply drop between waves, a few enemy vehicles.
