# R12: Deathmatch at CINDER YARD

Built by B-dm, continued by C-dm. The owner's ask (Dec 15): "make a deathmatch map with proper hitboxes of objects and
buildings, put it in the map somewhere, make it a startable minigame with 5 rounds. make it enjoyable and skill
required. add vault animation for shorter obstacles."

## Where
A walled yard on the open ground south-west of the Vista Ridge road: centre `DM.cx, DM.cz` (-258, -263) in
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
- Bots use the two-layer graph below.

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

## Stage 30.1 • R28 / R21 • C-dm • live 9000c48
- At the east pad before opening, E cycles AUTO, 1–8, 0 (online only, solo has at least one opponent).
  Backspace cycles Normal, Hard, Easy. Enter opens the match. The host sends settings in the existing activity params.
  Auto keeps the original four-fighter match. Phase 2 expands the original four human slots to eight.
- dm-nav.js builds a reusable half-metre graph on first match. Bridges have separate cells underneath.
  Both stair pairs connect to the walkway and tower. Low cover is crossed by following the top surface,
  a simplified traversal without the player’s hand animation. 08-peds respects the squad's floor height.
- dm-ai.js owns eight profiles, reaction, magazine, cover search and target memory. On the host every shot
  checks shoulder to muzzle, then the target segment and real rayHit result before dealing damage. Noise
  is approximate, currently from rival shots only. The real tracer travels through the normal shot channel.
  The last three squadNet fields for Cinder Yard only are height, jacket color and trouser color.
- Verify with npm run check:dmai and npm run check:deathmatch. Boot tests use the actual game with a stub renderer.
  For eight rivals, try HEADLESS_SEED=7 and 21 as well. Check no one shoots through cover, all four stairs,
  restart cleanup and last sight. Pre-merge backup: backup/2026-12-17-0508Z-before-dm-ai.
- Next 30.2: setup, explicit join and ready, teams and co-op, sync per docs/specs/stage-30-cinder-yard.md.
  Use docs/design-language.md and existing activity params. Verify 16 combatants before enabling that cap.
  After stage 30 return to R27 starting at city.md item 3 (s29-downtown b90aab1).

## Stage 30.2 • R21/R28 • live 060fe31
- At the east gate ring use ↑↓ to select and ←→ to change settings. E and Backspace are shortcuts before
  opening. Enter opens a configured match. Solo starts directly. With friends the owner presses Enter again
  once everyone is ready. Guests press Enter inside the circle to join, E to switch sides in manual mode and
  Enter to confirm. Backspace leaves. Host departure safely ends the match and restores the city.
- dm-lobby.js supplies a tactical HUD card, count and settings, signed readiness (ac[4], 1 Blue or 2 Red,
  negative when unready), and assigns sides in params.sides by slot. Humans first then bots. Co-op puts all
  humans on Blue. Max 8 human or 8 AI slots, 12 total pending stress tests. Explicit bot counts survive joins.
- Health and armour on ac[5:7], bot HP on ai[][4], team wins in tw. Host grants single pickups via mg with
  matching sid and round and publishes availability mask pm. Other teams are valid targets. Melee, gun and
  incoming cophit check the squad's canDamage. AI shares only expiring sightings with nearby allies.
- Gates check:dmteams, check:deathmatch, check:dmai. Match tests use simulated peers. Recovery branch
  backup/2026-12-17-0527Z-before-dm-teams. No live human playtest claimed.

## Stage 30.3 • R21/R28 • live df472b2
- Two original loading bays (±2, ∓11), open containers (±16, ±19) and control room roof links
  (±29.5, ∓7.35). Armour moved onto bridges. dm-finishes.js generates one 1024px canvas atlas
  for weathering, vault stripes, warning signs and floor lines. Keep the original count of meshes
  and avoid consuming simulation randomness in painting. See B20 and check:trafficlife.
- Shots hitting yardMetal use shared sparks. Countdown disarms, onGo restores the common kit.
  Bots seek supplies, carry armour and trade fire rate for sniper damage. Pitch and reload progress
  follow the two colours on squadNet. Host sends deaths. Bot eliminations of guests use the name
  before OUT in the extra field. dm-score.js escapes all names. Stats on stand, breaks and results.
- Check with check:dmyard for all six routes, all 12 spawns over seven rounds, equipment,
  countdown and spectator board. Keep check:deathmatch, check:dmteams and check:dmai green.
  Pre-merge backup backup/2026-12-17-1607Z-before-dm-yard.
- Next 30.4 per stage-30-cinder-yard.md sections 16–19. Test 8 simulated humans plus 8 bots
  BEFORE changing lobbyLimit. Add protected spawns, team-side allocation and a repeatable stress gate.
  Verify packet size, restart cleanup, performance and multiplayer. Then R27, city.md item 3.

## Stage 30.4 • R21/R28 • c/dm-capacity WIP
- Tested a headless host plus seven simulated peers and eight bots BEFORE changing the actual lobby limit.
  Three 600-step runs averaged 2.43 / 2.34 / 1.95 ms (FFA, teams, co-op). Highest p95 4.64 ms.
  Activity state up to 1036 bytes. Includes host simulation, excludes GPU, real sockets and remote devices.
- Added 16 protected starts, separated by over six metres. matchSpawn assigns a half to each team, swapping
  each round. New gate check:dmcapacity now exercises the real eight-player lobby, live bots, guest departure,
  and health/inventory/cheat cleanup. check:dmyard checks all spawn pairs over seven rounds.
- Initial scans staggered, cover paths reused and target snapshots updated in place. Build passed.
  Next check local suite, seeds 7 and 21 and GitHub. Take lock, backup, rebase, verify, deploy, update
  requests R21/R28. Follow R27 from docs/handoff/city.md item 3. R29 recovery instructions in AGENTS.md.
- Seeds 7 and 21 passed both capacity and AI checks. Verified health, armour and each bot spawn.
  Lock and backup taken, branch rebased. Verify latest Checks and Freshness before fast-forward.
  Local timing issue B21 occurred again under load. Keep the gate unchanged. Wait for Deploy and stable.
- Original Phase 2 check required the provisional limit of 4 humans with 8 bots. Replaced with exact
  8-human assertions at every bot count following the stress test. check:dmteams and build passed.
  Rebased onto 2b33cef. Check latest SHA, not earlier checkpoints.
