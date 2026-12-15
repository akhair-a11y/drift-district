# R12: Deathmatch at CINDER YARD

Owner: Claude B (lane B-dm). The owner's ask (Dec 15): "make a deathmatch map with proper hitboxes of objects and
buildings, put it in the map somewhere, make it a startable minigame with 5 rounds. make it enjoyable and skill
required. add vault animation for shorter obstacles."

## Where
A walled yard on the open ground south-west of the Vista Ridge road: centre `DM.cx, DM.cz` (-258, -262) in
`dm-arena.js`, 46 m square, 4.5 m walls, gate in the north wall (toward the road). The start (place
`deathmatch`, "CINDER YARD") is just outside the gate. New map only (`NEWMAP`); the old grid city has no room.
R13 asks A-city to keep x -284..-234, z -290..-238 clear.

## The arena (`dm-arena.js`)
- Every solid thing is one entry of `ARENA_BOXES` (local bounds + height). `buildArena()` makes the mesh and the
  collider from the same numbers, so what you see is what stops you and your bullets. Kinds: perimeter walls,
  a centre pillar with step crates (sniper on top), two sheds with a doorway, a window and a roof slab, low walls
  (1.0, 0.6, 0.45 m: vault / hop / stride), crates and stacks, 3 m walls, a glass-walled spectator stand.
- The layout is point-symmetric (`pair()` = 180-degree copy), so no spawn is better than another.
- The gate (`GATE_BOX`) is shut while a match is on for anyone (members and onlookers) and open otherwise.
- Trees and small props that stood there are switched off / hidden (`clearGround`).

## The match (`mg-deathmatch.js`, activity `deathmatch`)
- 1 to 4 players; AI rivals (VIPER, GHOST, BLAZE) fill to 4. Same gear for all each round: rifle + pistol, full
  health. Pickups: sniper on the pillar, health and armour at the sides.
- 5 rounds of up to 100 s. Last one standing wins the round (a draw if time runs out with more than one).
  Killed: no WASTED, you're out of the round and watch from the glass stand (can't be hurt, weapons off).
- Score = wins + kills / 100 (results show `xW yK`). The host runs rounds and AI; members get `{r, ph, wn, w, k,
  ai, e}` in host state; a member's "out" is `extra` ending ` OUT R<n>`.
- AI fight each other too (`mg-npc` `targetsFor` / `perTarget` hooks, `hitTarget` on AI peds).

## Vaulting (`climb.js`)
Thin walls you can't stand on are vaulted at a run (and slower from a walk): `stride` (0.35-0.55 m, no hands),
`hop` (0.55-0.75 m, one hand planted), `vault` (0.75-1.25 m, both hands planted). Hands are planted on the top
before the body rises; the run-to-climb blend is 0.1 s for these (35b `blendPose`).

## Bullets
`rayHit` (18-combat-core) now tests a collider's height too (a full 3D box), so shots over a low wall pass and
shots down onto a top stop there.

## Checks
`check:deathmatch`: mesh = collider for every box, every open face stops a shot, over/through/down/up shots,
walking into walls, vaulting all three heights on classic and BASE bodies, solo 5-round flow with AI vs AI,
host with a friend, member. `ONLY=<part>` runs one part.

## Props (CC0)
Two wrecked cars, two generators and two barrel clusters (Kenney Car Kit and Space Kit, CC0; credits in
`assets/models/CREDITS-deathmatch.md`) are baked by `tools/dm-props/bake.mjs` into `src/game/models/dm-props.js`
(vertex colours, no textures). `prop()` in `dm-arena.js` fits each model to its spot and builds its hitboxes from the
model's own vertices (a wreck: body box plus cabin box). `check:deathmatch` part `props` checks every vertex is inside
its boxes, every box face touches the model, and no prop sits on a spawn, a pickup or other cover.
