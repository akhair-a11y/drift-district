# Island guard AI (online plan 41.6; lane A-isleguards)

Owner's words (PLAN.md "Sea heists and islands"): "Island guards use the stage 39 house-guard AI, adapted for open
ground: patrol routes, towers with searchlight cones, a detection meter (dim light and crouching slow it), radios (a
guard who sees a body or a cut fence calls it in), and an alarm that brings patrol boats and, on Kingfisher Island, a
helicopter. Killing the guard at the radio desk or cutting the radio mast delays the alarm." And: "guards and boats on
them only exist during a heist or when a player lands".

Branch `a/online-41-6`. Gate `npm run check:isleguards` (in `check:all`): the pure model (Node), then the live part
(`scripts/isle-guards-live.mjs`, the real game headless).

## What players see

- **Kingfisher Island in free roam** (private, guarded). Come within ~285 m of its centre (by boat, swimming, by air)
  and its guards are there; past ~345 m they're gone. Ten of them: two walking round the mansion on the plateau, one on
  the west docks' beach, one round the helipad, one on the generator/radio ridge, one on the south terrace, one at the
  radio shack's door (the radio desk), and three up the north-west, north-east and south-east towers working the
  searchlights. The south-west tower's light sweeps unmanned. The beams now point down at the ground (~30 m out) and
  sweep side to side.
- **The meter.** A guard who can see you (in front of them, in range, a clear line: walls, the terraces and the vault
  block it) fills their meter; at night it's slower, crouched (or swimming) slower again, further away slower, right
  up close faster; a searchlight on you makes it much faster (a manned light spots for its guard only, and not once
  that guard's dead). Measured live: 1.7 s seen by day at 6 m, 3.0 s at night, 3.4 s crouched, 6.1 s crouched at night;
  1.4 s at 3 m, 2.6 s at 12 m.
- **Spotted in free roam: a warning first.** "PRIVATE ISLAND · LEAVE NOW (5)": off the island (200 m from its centre) in
  5 s and they let you go ("THEY LET YOU GO"), with an 8 s grace before the next warning. Stay and they open fire and
  radio it in. Shoot a guard who lives (they shout), or let one find a body (a guard down in another's view), and the
  radio call starts straight away.
- **The radio call** becomes the alarm after 5 s; 11 s with the radio mast's cable cut (stand at the mast's foot, just
  south of its base, for 3 s: "RADIO MAST CUT"); +4 s more with the radio-desk guard dead (15 s with both).
- **The alarm**: every guard fights (tower guards from their platforms, the rest close in on open ground, never into
  the sea); two of the compound's dark speedboats come out of the docks after you (they shoot from 46 m with a clear
  line) and the island's helicopter lifts off the helipad, circles you and its door gunner fires. No police stars: it's
  the island's own security. Get 470 m out for 12 s and they give up and go.
- **Gull Rock and Coral Key** are public: no guards.
- **The sea jobs (41.9-41.11)**: before the alarm the target is watched. The yacht (two deck patrols), the freighter
  (bow, stern and midships), the casino boat (aft and fore) and Kingfisher (the same ten posts, the searchlights, the
  radio desk and mast) put their guards out once the crew is near (160 m for a ship, 330 m for the island). The job's
  HUD shows "SEEN 40%" and then "RADIO CALL · ALARM IN 4 s"; at the alarm the job goes loud early with all it brings
  (guards fighting, more coming up, each member's 2 stars, and on Kingfisher each member's own boats and a helicopter in
  from the sea). The job carries on and can still be won. The waiter's uniform (the yacht) and the invitation (the
  casino boat) keep the deck guards off role A (alone: you). On Kingfisher the guards show on the map once the guard
  rotation's copied at the radio mast; the blackout puts every searchlight out. The rig and the Westwater Cut are loud by
  design (the download's waves, the barge crew's call): no watch.
- **Coral Key villa**: its landing (the dock off the island's north side) is a call point for an owned boat (35.6):
  on foot on the dock, "CALL YOUR BOAT HERE" and it comes to a berth in the deep water off the dock's end.

## How it works

| Part | What |
|---|---|
| `isles/isle-guards.js` (pure) | The model, immutable and deterministic. 41.6 added: `proximityMult` (closer is faster, x1.6 up close to x0.5 at the edge), manned towers (`guardId`), tower guards facing their light (`towerId`), `stepDetectionAll` (several targets; `canSee` for sight lines; `ignore` for a disguise; `autoCall` false records `spotted` without the call), `maxDetection`, `callIn`, `forceAlarm`, `killGuard` (the desk guard's death = `incapacitateRadioDesk`), `placeGuard`, `seeBodies` (once per body), `calmDown`. The old exports work as before. |
| `isles/guard-live.js` `createWatch(cfg)` | One guarded place on mg-npc gunmen: its posts (routes on one level, a fixed height for tower platforms and ship decks), towers (sweeping; Kingfisher's lamp pivots turned to match), the desk guard, the mast's cut point, a `hidden(t)` (Kingfisher's vault). Each step: deaths (a body; the desk), wounds (shout + call), patrol, detection, bodies, the mast hold, the radio countdown, the alarm (`onAlarm`). Gunmen not yet hostile stand where the model's patrol says (`pedStep`); hostile ones fight (`cfg.fight`, else `islandFight`: nearest target in range and in sight, ground-following, out of buildings, out of the sea; tower guards stay up). Bodies stay 40 s (mg-npc.js `S.deadFor`). |
| Sight lines | `clearSight` (height-aware): samples along the line every 3 m against the ground (`groundHeightAt`) and colliders whose top is above the line; cached per guard and target for 0.3 s. No `rayHit` (cheap, works headless). |
| Free roam | `stepIsleGuards(dt)` from 35-step.js after `stepIsles`: Kingfisher's watch (`kingfisherWatch()`, `autoCall: false`) only while the island is solid, no job holds it (`force` 0), no activity is running and you're within `GL.kfOn`. Online: group `kf` in guards-net.js (one player runs it for everyone near; `kfSnap` / `adoptKf` / `viewKf`). |
| The response | `startIsleResponse` / `stepIsleResponse` / `endIsleResponse`: two speedboats (`buildBoat("speed")`, `motorInput` driving: a fan of safe headings like coast-guard.js, `npcFire` from the hull) and a helicopter (`buildHeli`, `motorHold`: flown by hand like the police helicopter, rotors by `heliRotorFx`; shot down it falls and explodes). `noEnter`, tagged `isleResp`. Each game its own, for its own player. |
| The jobs | `missions/sea-jobs.js`: `watchCfg(J)` (ships: `SHIPS[kind].posts` in the ship's frame; Kingfisher: `kingfisherWatch()`), `watchStep` in `hostStep` (the leader's game; the watch's gunmen are in the job's squad, `ensureSq`; the squad's `rivalStep` hands them to the watch, the alarm's own guards to `guardStep`). `S.sn` (meter %), `S.call` (seconds), `S.early`, `S.disg` (the uniform / invitation steps' `disguise: true`), `S.rot` (the rotation step). The job's alarm step calls `forceAlarm`. Members see the guards as before (`squadNet`). |
| Coral Key's berth | `isle-world.js` `ISLE_BERTHS` (Coral Key's landing, off the dock's north end, bow out); `owned-craft.js` `callAnchors("boat")` includes it. |

Tuning: `GL` in guard-live.js (ranges, warning, mast, bodies, boats, helicopter), `ISLE_GUARD_TUNING` in isle-guards.js
(rates, delays), `WATCH` in sea-jobs.js (ship ranges).

## Frame cost

- Nobody near: nothing (a distance test a frame); far away the step draws no random numbers (checked).
- Kingfisher's 10 out and patrolling: `stepIsleGuards` 13.6 µs a frame, the watch's step 14.4 µs (check:isleguards).
  The gunmen are the city's own pooled people (no new meshes); the boats and the helicopter exist only during an alarm.

## Checks (`check:isleguards`)

Pure: everything it checked before, plus proximity, several targets, `autoCall`, sight lines, manned lights, bodies,
the desk, `forceAlarm`. Live: nothing at load; nothing drawn far away; the ten out near Kingfisher (on open ground, the
tower guards on their platforms), the lights sweeping, the patrols walking, all gone 600 m out; none on Coral Key; the
meter in the live world (dark, crouched, both, close, far); the warning and letting you go; staying: fire, the call,
the alarm, no stars, the boats and the helicopter (lifts off, the guards shoot, the boats chase), and all gone once
you're far; a body found; the mast cut and the desk guard delaying the alarm; frame cost; Iron Tide spotted on deck
(SEEN, the call, the alarm before the manifest's, the guards and the stars) and still won; the yacht's uniform; the
Kingfisher job's own watch (free roam's off), the map after the rotation, the blackout, nothing left after; Coral Key's
berth. The sea jobs' own checks (`check:anchorage`, `check:offshore`, `check:kingfisherjob`) pass unchanged.

## Not done / next

- Free-roam guards are shared online now (Dec 22, `docs/handoff/guards-net.md`): one player near runs them, the others
  see the same guards, warnings, alarm, boats and helicopter, and their hits count; hand-over when that player leaves.
  (The jobs' guards are the leader's, as before.)
- No "cut fence": Kingfisher has walls, not a fence (the pure `reportSuspicious("cut_fence")` is there for one).
- No gunshot hearing (there is no hook for "the player fired" yet): a shot that misses alerts nobody; one that wounds
  does.
- Coral Key's resort security during a heist (PLAN: "Resort security during heists only") waits for a Coral Key heist.
- The response boats and helicopter are shared with the guards (guards-net.md); during a sea job each member's game still
  brings its own (as before).
