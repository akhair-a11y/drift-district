# Stage 23: Multiplayer minigames, batch 2 (survival and combat)

Owner: the original thread. Spec: his "Multiplayer Minigames Expansion" message (Dec 13), roadmap stage 23.
Order: 23.1 shared enemy / wave system + Zombie survival, then 23.2 Protect the VIP, then 23.3 mini Battle Royale.
Status: all three LIVE since 5717dc4 (Dec 14). Batch 3 (stage 24) waits for his go-ahead.
All three run on the stage 22 activity manager (`activity.js`, see `stage-22.md`). Stop after batch 2 and ask before batch 3.

## 23.1 Shared enemy system (`src/game/mg-npc.js`)
- Enemies are **city peds borrowed from the pool** (08-peds.js): `spawnEnemy(squad, kind, x, z, { hpMul, goal, home })`
  takes the free ped farthest from the camera, sets `p.mg = squad`, `p.state = "mg"`, repaints it (instance colours)
  and its stats. The ped loop calls `squad.step(p, dt)` for state `"mg"`. Police (`deployOfficers`), ambulances and
  crews (15), carjacks (09), `scarePed` and the far respawn all skip `p.mg`. A dead one is released 4 s later
  (`p.state = "init"` so the pool respawns it out of sight in normal clothes); `endSquad` releases them all.
- Kinds (`KINDS`): walker, runner, brute (zombies: arms out, hunch, groans), thug (fists, brawl pose), gunman and rival
  (pistol, keep distance, need a clear line via `rayHit`), vip (to protect: stays at `home`, ducks when enemies near).
- Pathing: `makeArena(cx, cz, half, extraColliders)` builds a 0.5 m grid (blocked by colliders over 0.6 m tall,
  grown by the body radius); `tickSquad` redoes a breadth-first flow field from the living players (and the VIP) about
  3x a second. Without an arena they follow the street grid (`streetStep`).
- Targets: `playerTargets(ctx, meAlive)` = me plus the members still playing. Hits: me -> `mgHurt` (block, dodge,
  knockback; in a car the car takes it), a friend -> direct message `{ k: "mg", a: 1 claw / 2 bullet, d, x, z }`
  (their `actDirect` -> the activity's `onDirect`), the VIP -> `squad.vipHurt(dmg)`.
- Kill credit: a friend's hit arrives as `cophit` (23-online) and sets `p.mgBy`; `squad.byKills[id]`.
- Online: the **host** runs every enemy (in an `onActivityTick` world tick, so it carries on while the host is out).
  `def.hostNet(ctx)` goes out as `ao[7]` (activity.js); `squadNet` packs each enemy as
  `[ped, x, z, heading, speed, kind, flags]` (flags 1 down, 2 windup, 4 strike, 8 aim, 16+ shot counter, 128 ducking).
  Members read it with `ctx.host()` and draw rigs with `showHostEnemies` / `stepHostEnemies` (from
  `onActivityNetTick`, called by 31 netTick right after `remoteTargets` is cleared): each rig's stand-in goes into
  `remoteTargets`, so their bullets, punches and auto-aim work and the hit goes to the host.
- Co-op: `noPvp: true` on the def makes `actFriendly(id)` true, and a teammate's `pvp` hit is ignored (23-online).
- Limits: `NPC.maxActive` (12) enemies; nothing runs with no squad alive.

## 23.1 Zombie survival (`src/game/mg-zombies.js`)
- Places: `zombies` (5 waves) and `zombies-endless`, two start zones on the freight yard's open south strip
  (block 12,1). The yard's middle is (8, -14) local to `zombies`, so moving that place moves the yard and both starts.
- While it runs (players only): barricades with gaps, 3 burnt-out cars, 5 flickering work-light masts (emissive only,
  no real lights), 6 pickups (health +40, ammo), colliders switched on (`c.off` false), fog via `ACT_FOG` (act-fog.js,
  blended in 03-time-weather). All off and hidden otherwise.
- Flow: 5 s countdown, 8 s prep, waves `ZB.waves` = 6, 9, 12, 16, 20 (x1.35 per extra player), runners from wave 2,
  brutes from wave 3 (up to 4), spawned at the yard's edges out of view as room frees up. 10 s breather: +25 health,
  ammo top-up, pickups back. Wave 5 cleared = win; ENDLESS keeps going (+4 a wave, tougher). Wasted, or out of the
  yard for 10 s = out; it ends when everyone is out. Score = waves survived x 500 + your kills x 100.
- Loadout pistol, SMG, shotgun, bat (everything else put away; the manager's snapshot gives it all back). Police
  and the cheat off.
- Check: `npm run check:zombies` (idle state, spawn reachability, a real wave reaching and clawing you, 5 waves to
  a win with the score, breathers, the cap, leaving the yard, wasted, ENDLESS, host with a friend: claws reach
  them, their kills count, co-op no friendly fire; member: the host's zombies drawn and shootable, claws hurt,
  breather, win, host leaving).

## 23.2 Protect the VIP (`src/game/mg-vip.js`)
- Place `vip`: THE COURTS, block (8,9), the open park block in Midtown. The block's middle is (0, -12) local to it.
- While it runs (players only): sandbag ring with gaps round the VIP, concrete barriers, an armoured van, 4 pickups,
  colliders on; a health bar (two camera-facing planes, no canvas) over the VIP's head for everyone playing.
- The VIP is a borrowed ped of kind `vip` (white suit, ducks when enemies are near, stays at its spot). Its hit
  points are the squad's `D.vipHp` (400), hurt only through `squad.vipHurt` by enemies: players' stray shots do
  nothing (the ped's own hp is pinned in `tickSquad`). Members draw it but can't shoot it (not hostile, not in
  `remoteTargets`).
- 4 waves (`VP.waves` 5, 7, 9, 11, x1.35 per extra player) of thugs (fists) and gunmen (more gunmen each wave);
  45% go for the VIP (flow field `"vip"`), the rest for the players. 8 s breather with health, ammo, pickups.
- Win: every wave held with the VIP alive; lose: VIP down (host state `v: -1`), or everyone out; out of the area
  for 10 s = out. Score = waves x 400 + kills x 100 + VIP health left. Loadout pistol, SMG, rifle, bat.
- Escort mode (optional in the spec) left out.
- Check: `npm run check:vip`.

## 23.3 mini Battle Royale (`src/game/mg-royale.js`)
- Place `royale`: GAS STATION (activity-places.js). The circle is planned from the round's seed (`zonePlan(seed)`),
  so every screen gets the same circle without sending it: start r 150 m inside the map, then `BR.steps`
  (hold s, shrink s, next radius, damage a second), each new circle inside the last, down to 0 in about 6 minutes.
  `zoneAt(plan, t)` gives the live circle; a cylinder wall (one mesh) shows it.
- Drop: each player gets their own spot (`dropSpots`, 25 m+ apart, on road centre lines via `roadSpot`), out of any
  car, with fists, pistol, SMG and 50 armour. 16 crates (`cratesFor(seed)`, same on every screen): rifle, shotgun,
  sniper, armour, health. One life: wasted = out.
- AI rivals: the host fills the field up to 6 (`aiTotal`), at most 5 (`aiMax`), as `rival` kind enemies with a
  gun. `S.roam` (mg-npc pedStep hook) walks them toward the circle and crates when no one is in sight.
  The circle hurts them too (hostTick, credit "zone").
- Kill credit: friends' hits as before (`cophit` -> `p.mgBy`); PvP kills arrive as `kill` messages, which 23-online
  now also hands to `actDirect`. Traffic running a rival over sets `p.mgBy = "world"` (08-peds), and "zone" and
  "world" kills count for nobody.
- End: last one standing (players and AI) wins, once the round is over 1 s old. Score = your kills. Results list the
  AI as "(AI)" rows. Friendly fire on (no `noPvp`), police off.
- Check: `npm run check:royale` (idle, the circle plan, drop and crates, rivals moving, outside damage, a zone kill not
  yours, win, wasted, host with a friend, member).
