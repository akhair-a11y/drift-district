# R12: Deathmatch at CINDER YARD

Owner: Claude B (lane B-dm). The owner's ask (Dec 15): "make a deathmatch map with proper hitboxes of objects and
buildings, put it in the map somewhere, make it a startable minigame with 5 rounds. make it enjoyable and skill
required. add vault animation for shorter obstacles."

## Where
A walled yard on the open ground south-west of the Vista Ridge road: centre `DM.cx, DM.cz` (-256, -260) in
`dm-arena.js`, 76 x 56 m inside (`DM.hx` 38, `DM.hz` 28), 5 m walls, gate in the east wall (local z 14..20). The
start (place `deathmatch`, "CINDER YARD", ring radius 3) is a pad outside the gate at local (43, 17): its ring stays
outside the wall, so you start from outside the yard (the old north gate's ring reached in through the open gate,
right by the Route 9 highway). New map only (`NEWMAP`); the old grid city has no room. Centre (-258, -263); R13 asks
A-city to keep about x -297..-213, z -292..-230 clear (the pad is east of the wall). The ground has gentle rises (up to about 0.7 m) at
the west edge and two corners; no spawn is on them (`check:deathmatch` part `decks`).

## The arena (`dm-arena.js`)
- Made 2x bigger on Sir's ask (Dec 15: "make the deathmatch much bigger"). The layout follows the classic three-lane
  arena pattern (not any particular game's map): a middle lane (z -9..9) and two side lanes, split by rows of 3.5 m
  blocks (z 9..13 and -13..-9) with gaps to cut across. The blocks' roofs, two bridges per row over the gaps and a
  5 x 5 centre tower (with a bridge to each row) make an upper walkway (`DM.deck` 3.5 m) with parapets on the
  middle-lane edge. Ways up: four 10-step stairs (0.35 m rise), crates at block ends and beside the tower (mantle,
  then grab).
- Every solid thing is one entry of `ARENA_BOXES` (local bounds + height). `buildArena()` makes the mesh and the
  collider from the same numbers, so what you see is what stops you and your bullets. Kinds: perimeter walls,
  blocks, bridges, parapets, steps, the tower, two sheds (`SHEDS`) with a doorway, a window and a roof slab, low
  walls (1.0, 0.6, 0.45 m: vault / hop / stride), crates and stacks, shipping containers (2.4 m), 3 m walls, a
  glass-walled spectator stand.
- The layout is point-symmetric (`pair()` = 180-degree copy), so no spawn is better than another.
- Spawns (`SPAWNS`, `spawnFor`): the four corners at the two ends, each behind a 2.4 m crate stack. The first two
  fighters (the players first, then AI) start at opposite ends, corner to corner; the other two take the other
  diagonal, also split between the ends. Sides swap every round. `check:deathmatch` part `decks` fires a ray at
  0.9, 1.3 and 1.7 m between every two spawns of every round: none may see another.
- The gate (`GATE_BOX`) is shut while a match is on for anyone (members and onlookers) and open otherwise.
- Trees and small props that stood there are switched off / hidden (`clearGround`).
- Bots path on the ground only (`mg-npc` flow field ignores the walkway: it marks anything standing on the ground
  0.6 m or taller as blocked and leaves bridges overhead open).

## The match (`mg-deathmatch.js`, activity `deathmatch`)
- 1 to 4 players; AI rivals (VIPER, GHOST, BLAZE) fill to 4. Same gear for all each round: rifle + pistol, full
  health. Pickups: sniper on the centre tower, armour up on the walkways, health at the side-lane ends.
- 5 rounds of up to 120 s. Last one standing wins the round (a draw if time runs out with more than one).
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
walking into walls, up the stairs and along the walkway onto the tower, spawns open and level, vaulting all three heights on classic and BASE bodies, solo 5-round flow with AI vs AI,
host with a friend, member. `ONLY=<part>` (or `ONLY=a,b`) runs some parts.

## Props (CC0)
Four burnt-out wrecks, two generators and two barrel clusters (Kenney Car Kit and Space Kit, CC0; credits in
`assets/models/CREDITS-deathmatch.md`) are baked by `tools/dm-props/bake.mjs` into `src/game/models/dm-props.js`
(vertex colours, no textures). `prop()` in `dm-arena.js` fits each model to its spot and builds its hitboxes from the
model's own vertices (a wreck: body box plus cabin box). `check:deathmatch` part `props` checks every vertex is inside
its boxes, every box face touches the model, and no prop sits on a spawn, a pickup or other cover.

## Look (tactical family, docs/design-language.md section 3)
Cinder Yard shares the tactical look with 3 Inch Punisher (Sir, 09:20Z): the HUD card is an olive panel
(`rgba(30,33,25,0.94)`) with bone text, a coyote tan left rule and accent, stencil-style labels and mono numbers
(`TC`, `tacHud` in `mg-deathmatch.js`); the activity colour (map marker, start ring, names, results) is coyote tan
`#C8B48A`; the gate sign is bone on olive with a tan rule; arena colours come from `TAC` in `dm-arena.js` (olive
sheds and containers, coyote crates, olive-grey concrete). The yellow vault stripe stays (muted) because the rules
point at it. When `familyFor("deathmatch")` lands in `src/ui/hudTheme.js`, swap `TC` for it.


## C-dm • R28 / R21 • c/dm-ai (Dec 17, WIP, not live)
Owner put Stage 30 first, then R27 (Downtown seed 7 then Residential, see city.md). Either Claude may continue
at the latest pushed tip after handoff or three hours without a push or board update. Check BOARD and LOG first.
- First checkpoint: dm-nav.js builds a two-layer half-metre graph on demand. A headless probe after boot found
  routes from the southwest corner to all five pickups, eight stair-to-deck links and a route into the west shed.
  No gameplay integration yet. Next: hook the graph into an opt-in squad step in mg-npc, preserve elevation in
  08-peds and squadNet, implement muzzle checks, cover, roster and settings. Add check:dmai, run check:changed
  and build. Do not merge this intermediate checkpoint. Phase order and test list in docs/specs/stage-30-cinder-yard.md.

### Integrated phase 1 checkpoint (supersedes first checkpoint)
- Implemented graph, host decisions and exact shot checks, 8 profiles, synchronized height and clothing colors.
  At east pad before Enter use E for bot count (auto, 1–8, 0 online) and Backspace for difficulty.
  Defaults preserve the 4-fighter format. Four humans max until later phases.
- check:dmai passed seeds 1, 7, 21 including eight rivals in a restarted game. Build passed. Existing
  check:deathmatch passed during integration. Full local check:changed and GitHub branch Checks pending.
- Next: confirm those results and address failures, take lock, backup, rebase and verify before deploying.
  30.2 is next after verification. Never deploy directly from this WIP without the lock and green rebased run.
  Use docs/specs/stage-30-cinder-yard.md, docs/design-language.md. Test 16 combatants before enabling them.
- Final review: use remote crouch/prone height, take cover at low HP and scope vertical spacing to this arena.
  Recheck headless suite on the rebased commit. A miss traces to the first hit and never awards damage.
- Lock and backup taken (81aaa74), rebased. Verify this branch tip in GitHub Checks and Freshness before
  fast-forwarding, watch Deploy through completion, then free lock and record the merge per COLLAB rule 4.
