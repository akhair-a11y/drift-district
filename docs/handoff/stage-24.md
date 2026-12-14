# Stage 24: Multiplayer minigames, batch 3 (police and heist)

Owner: the original thread. Spec: his "Multiplayer Minigames Expansion" message (Dec 13), roadmap stage 24.
Status: 24.1, 24.2 and 24.3 built and checked (see HANDOFF row 24 for live state). Batch 4 (stage 25, tanks) follows
without asking (his Dec 14 "make sure the mini games and city are fully done").
All three run on the stage 22 activity manager (`activity.js`, see `stage-22.md`).

## Manager additions (activity.js)
- `actKey("use")` (E, called first in 33-input-handlers KeyE): in an open lobby of a def with `roles`, cycles my pick
  (sent as `ac[4]` while in the lobby); while running, calls `def.onUse(ctx)` (return true if it used the key).
- `def.lobbyAssign(picks, members, params)`: the host turns `{ id: pick }` into params (merged into `cur.params`)
  just before the countdown; members read params from `ao[6]` as before. The lobby card shows everyone's pick.
- `look-override.js`: `setLookOverride(o)` / `effLook(base)` put a look on top of yours without touching the saved
  one (React resets `ui.lookRef` every render). 21-graphics and 23-online (the `lk` send) use `effLook`.
- `v.playerCar` on a police car: the law loop (14) doesn't dispose or count it, `clearPolice` keeps it, entering it is
  no crime (05 startEnter), and 23-online doesn't broadcast it as an NPC unit.

## 24.1 Police vs Robbers (`mg-pvr.js`, place "pvr" PRECINCT STREET, east of the precinct)
- Split (`assignRoles`): 2 players 1v1, 3 players 1v2, 4 players 2v2 by default or 1v3 when three pick robber;
  cop picks first, then no-picks, rotated by `params.round`.
- Cops: uniform (COP_LOOK + cap via look-override), `buildPolice()` with `playerCar`, lights flashing (siren follows the
  lights in 37-audio), pistol + shotgun, held at the start for `PVR.head` (10 s).
- Robbers: getaway car, pistol; seeded objective (package / store loot "QUIK-STOP MART" / marked car, each robber's own
  marked car) then the escape point; both on everyone's minimap and map, beacons in the world.
- Each client checks itself: a robber is arrested after `catchT` 2 s with a cop within 3.5 m while slower than 2.5 m/s;
  E surrenders with a cop within 8 m; wasted is out. Robbers win if any robber escapes (`result` is by team);
  cops win by arresting all or at time up (6:00). Solo: robber vs NPC police (2 stars once you have the goods).
- `check:pvr`.

## 24.2 The bank (`bank.js`, MERIDIAN TRUST)
- Block 5,7 is `special` "bank" (01-city-layout); 02-city-build fills it muted as downtown so the city's random fill
  is unchanged elsewhere. Anchor is the shared place "bank" (block centre); the building is built from it.
  **City redesign:** the bank needs one block-sized lot (about 28 x 30 m: the 22 x 18 building plus the 11 m lot in
  front); move `place("bank")` and the special block together.
- Outside: stone front, four columns, dark windows, sign, a lot with four bays (`BANK.parking`).
- Inside (interior-kit room "bank", 11 meshes, about 1.2k triangles): lobby, reception (left), security desk with
  monitors (right), teller counter with glass screens and an open east end, partition wall, round vault door
  (`setVault(open, instant)`, `stepBank(dt)` eases it; collider off once open), vault room with deposit boxes and
  cash racks; six loot spots `BANK.loot`. `inBank`, `inVault`. check:interiors covers the room; check:heist the rest.

## 24.3 The Meridian Job (`mg-heist.js`, place "heist" in the bank's lot)
- Solo or crew of 4, `noPvp`, police off until the alarm (`noPolice` reads `ctx.data.alarmOn`), weapons on
  (pistol + SMG added), 8:00.
- The host decides everything from positions (`hostTick`, an `onActivityTick` so it runs while the host is out):
  drill runs while anyone is within 2.6 m of the vault door (15 s), then vault open + alarm (3 stars each);
  bags: walk over one, 2 each; carriers who go down or leave lose theirs; a carrier inside the safe spot ring hands in.
  Done when all bags are in or the whole crew waits at the safe spot with none carried for 5 s.
  Fails: everyone out, the loot gone, time up. `hostNet` = `[stage, drill, alarm, bags, delivered, end]`
  (bags: -1 vault, slot carrying, 100 delivered, 101 lost).
- Pay: $750 a bag to each member's wallet (38-wrestling `addMoney`) on a win.
- `check:heist` (bank, solo, crew host, member).
