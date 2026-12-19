# Ammo economy and the 3INCH PUNISHER gun shop (priority edit P7)

Owner's ask (Dec 14): "add ammo collection mechanism, maybe from some killed cops, not all of them, add a shop
called "3inch Punisher" which is a gun shop, you can buy ammo and guns with your ingame currency. also have a
bit more ammo by default." (The FEEL BLONDE rename in the same message is on hold; it is not part of this.)

| Part | State |
| --- | --- |
| More starting ammo, cop ammo drops, the gun shop with its interior and menu | built, gate `check:ammo` (restore point before it: `611dd04`) |

## What it does
- **More ammo to start**: `START_AMMO` in `18-combat-core.js` is pistol 180, SMG 300, rifle 270, shotgun 54,
  rockets 30 (was 120 / 210 / 180 / 36 / 24). A respawn still tops you up to half of it (`14-law-loop.js`).
- **Cop drops** (`gunshop.js`, `stepAmmoDrops`): an officer of yours who goes down (KO) rolls once: 4 in 10 drop
  an olive ammo box with a yellow ring. Walk over it (1.3 m) or drive over it (2.4 m): two magazines for the gun
  in your hands, or pistol rounds if that's a melee weapon or the rocket launcher. A box lasts 40 s and blinks
  for the last 5; at most 8 at once (the oldest goes). A friend's officers (`p.remote`) drop in their own game.
  No hook in the police or combat code: the roll watches `peds` for `cop && ko`.
- **The shop** (`gunshop.js`, `buildGunShop`, called at the end of `17-garage-style.js` init): Downtown block
  8,5, its north-west lot (centre about x 61.8, z -76.3), across the crossing from Race HQ. That lot was already
  empty (the city's random fill skips it), so no other building moved. Brick front, red awning, barred lit
  windows, the sign over the door and on the roof; door faces the street to the north (-z).
  Inside (`buildGunInterior`, interior-kit room "guns", ~20 meshes, ~8k triangles): slate tile floor with a red
  runner to the counter, brick walls, ceiling strip lights, a slat wall of long guns (real game gun models
  merged in) under a lit shop sign, a glass counter with handguns, ammo shelving down both sides, a range window,
  a target poster and a bench.
- **Buying**: stand on the red ring at the counter, E opens the menu (`ui/GunShopMenu.jsx`; ESC / E closes it,
  so does walking off the ring, getting wanted or getting in a car). Not while wanted ("LOSE THE COPS FIRST").
  Cash is the DD Arena wallet (`38-wrestling.js` `wallet` / `addMoney`, saved as `dd_money`). Prices
  (`GUN_PRICE`, `AMMO_BOX`): bat 150, pistol 250, revolver 600, SMG 900, shotgun 1000, rifle 1500, sniper 2200,
  rocket launcher 3500; ammo boxes 60 to 250. A gun added later shows up with a default price. A gun comes
  loaded with one box; boxes stop at a cap (8 boxes, or twice the starting ammo). The menu tags each gun
  one-handed (the driver can use it) or two-handed from the stage 14.6 split (`handed.js isOneHanded`).
  Guns bought here are saved (`dd_guns`) and come back after a reload (`restoreGuns`, on the first frame).
- On the GPS list and the full map as 3INCH PUNISHER.

## Hooks in shared files (small)
- `17-garage-style.js`: one call, `buildGunShop()`.
- `18-combat-core.js`: the `START_AMMO` numbers.
- `20-weapons.js`: `stepGunShop(dt, simNow)` after `updatePickups`.
- `33-input-handlers.js`: menu open swallows keys (ESC / E close); E on the ring opens it.
- `35b-step-people.js`: the "E — BUY GUNS AND AMMO" prompt.
- `gps.js`, `32-maps.js`: the place and its label. `DriftDistrict.jsx`: `gunUI` / `setGunUI` / `gunApi`.
- `interiors.js`: `paintedFloor`, `aoEdge`, `aoBox` are exported for the shop.
- `38-wrestling.js` (Dec 14 fix): `START_CASH` 5000 and `loadMoney` exported; new players start with $5,000 and an
  older save below it is topped up once (flag `dd_cash_start`).

## Checks
`npm run check:ammo` (`scripts/check-ammo.mjs`): starting ammo, drop rate (some, not all), pickup on foot and in a
car, expiry, friends' officers, the lot is free of other colliders, a real walk from the pavement to the ring,
prompt, open/close rules, buying with and without cash, ammo cap, the one/two-handed tags, save/restore, GPS,
cost per frame, a ray from the counter out through the door (nothing drawn across the doorway), starting cash.
`check:interiors` covers the room (budget, nothing through the walls, doorway and ring clear; doorway zones now
count wall cladding too).

## Fixed
- Dec 14: the room's inside front wall face was one full-width panel, so it drew a wall across the open door
  that you could walk through. It is now two pieces either side of the door.

## Not done / ideas
- Cash still only comes from DD Arena matches (plus the $5,000 start). If the owner wants other ways to earn (races, missions), that's
  separate work.
- The FEEL BLONDE rename waits for the owner's pick of name.

## R52 gun shop flicker on c/city-signs
Both locations use the same shell. The street sign previously sat exactly on the lintel at z0 minus 3 cm and behind the roof lip at the top. Moved it forward on the existing awning, 8 cm ahead of the roof. Upper sign clears the two supports by 5 cm. No extra draw calls. check:ammo checks 225 sightlines per shop across both signs. Both passed. Finish build, changed checks, CI and release. Next R53.
- R52 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-19 03:04Z R52 live 129c747. Both gun shop signs now clear the lintel, roof lip and posts. check:ammo casts 225 rays at each store from three distances and three angles. Deploy, stable and seed 7 simulation confirmed. Next R53.
