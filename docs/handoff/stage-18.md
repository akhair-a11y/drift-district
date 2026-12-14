# Stage 18: audio and interface (Phase 3 of the "World, Entertainment, Performance and Stability" update)

Owner's doc items 10 to 13, done in four parts, each on its own branch, each merged only after `check:all` passes.

| Part | What | State |
| --- | --- | --- |
| 18.1 | Sound gaps (item 10) | live (see below) |
| 18.2 | Radio: Drift FM, District Beats, Overdrive Radio (item 11) | live (see below) |
| mix | Engine bass, vehicle sound 30% by default, softer footsteps (his ask, Dec 13) | live (see below) |
| 18.3 | HUD redesign (item 12) | live (see below) |
| 18.4 | GPS to named places (item 13) | live (see below) |
| minimap | Minimap about 16% bigger (his ask, Dec 14) | live (see below) |

## 18.1 sound gaps
Everything the existing sound system (stage 7, `37-audio.js` + `audio-synth.js` + `audio-music.js`) didn't cover yet:
- Horn: hold **H** in any car (new bind `horn` in `config.js`, changeable in Controls). One looping voice, two notes a third
  apart, pitched by vehicle kind (`HORN` table in `audio-synth.js`: bus/truck deep, bikes high). Stops on release, when
  you get out, on focus loss. Not sent online (other players don't hear your horn yet: that needs the net sync code,
  a shared core file, so it was left out).
- Traffic honks: an AI car held up for 1.6 s (`t.waitT` from `07-traffic.js`) within 45 m honks with a 55% chance,
  once per hold-up, at most one honk every 2.5 s overall. Scanned every 0.25 s.
- Bullet impacts: `sfxImpact(h.kind, h.point)` (wall chips with an occasional ricochet whine, ground thud, metal ping
  for cars and helicopters). Called from `19-melee-npc.js` (one line each in `playerFire`, first pellet only, and `npcFire`).
- Dry fire: `sfxDryFire()` clicks when you pull the trigger with no ammo left at all (rate limited). Also one line in `playerFire`.
- Jump: a whoosh when you jump (`player.air.jump` with upward speed), not when you step off a ledge.
- Thunder: every 20 to 60 s while it rains, at a random side and distance (crack only when close).
- Air brakes: a bus or truck (engine kind `diesel`) hisses when you brake it to a stop.
- Race: beeps on 3, 2, 1, a higher one on GO, a fanfare at the finish, a short low sting if the race closes before you finish.
  Read from `race.phase` / `race.goAt` (`26-race-core.js`); the race code itself is untouched.
- Message chime: a soft chime when a new on-screen message appears (reads `ui.msgRef`), skipped for the radio's own
  station name and during races (lap times would chime every lap).

Shared files touched (small): `19-melee-npc.js` (3 calls, import), `config.js` (horn bind, Controls row, and
`buildRemap` now treats binds added after you saved yours as their defaults; before, a new key was disabled for
anyone with saved custom keys), `ui/ControlsPanel.jsx` (shows the default for such keys).

Merge note for lane 14.3 (shooting): its branch changes the `pl.hitMark` line right under the new
`if (k === 0) sfxImpact(h.kind, h.point);` line in `playerFire`, so git reports a conflict there. Keep both: the
`sfxImpact` line, then 14.3's two lines.

Test: `npm run check:sounds` (`scripts/check-sounds.mjs`): horn on/off/blur/get out, bus horn pitch, air brakes, honks
(only the stuck car, once per hold-up, none from far), impacts, dry fire, jump vs ledge, thunder only in rain, race
countdown 3-2-1-GO and finish, message chime vs radio, no leftover sounds or loops. The Web Audio stand-in both sound
checks use is `scripts/fake-audio.mjs`. Audio cost measured headless while driving in rain: about 0.03 ms per frame,
same as before.

Listen for (can't be heard in the cloud sessions): horn tone per car, honk volume in traffic jams, thunder loudness.

## 18.2 radio
- Stations (`STATIONS` in `audio-music.js`): DRIFT FM (electronic / synthwave, was NEON AVENUE FM), DISTRICT BEATS
  (hip-hop instrumentals, was BLOCK 808), OVERDRIVE RADIO (rock, new), then LOW TIDE RADIO, PULSE 124, AFTERHOURS,
  REDLINE. The owner said yes to these names and this order on Dec 13. No presenters.
- Rock composer `rock(seed)`: 128 to 152 BPM, distorted guitar (`I.guitar`: two detuned saws through a tanh wave
  shaper and a cab filter; palm-muted chugs), power chords, a guitar lead, picked bass, crash cymbals. All generated.
- `cfg.station` is an index; `migrateCfg` (config.js, cfg `ver` 3) moves a saved index from the old order so you
  keep the station you had.
- Radio off: `cfg.radioOff`. N cycles the stations, then RADIO OFF, then back to the first (SHIFT+N backwards).
  Settings → Audio has a RADIO OFF tile; picking a station turns the radio back on. Chase music still plays when
  the radio is off (it has its own switch). Music volume is the existing Music slider.
- HUD: `ui/RadioHud.jsx` shows the station (or RADIO OFF) and song while you drive. Setting: Camera & HUD → Radio on HUD.
- Music is local to each player: `check:radio` fails if the online code ever mentions the station or radio settings.

Test: `npm run check:radio`: station names, order and genres, guitars in every rock song, the N cycle with RADIO OFF,
chase music with the radio off, Settings turning it back on, music volume levels, saved stations keeping their
station after the reorder, nothing radio-related in the online code.

## Sound mix fixes (his ask after 18.2)
- Engines have more bass, every class: your engine goes through a low-shelf boost (+8 dB at 190 Hz) and has a
  clean sine on the firing note under the engine tone (`voices.engine.bass`, `.sub` in `37-audio.js`); passing cars
  get +6 dB. Same smooth tone otherwise, no distortion.
- Vehicle sound starts at 30% (`DEFAULT_CFG.volVeh` 0.3, cfg `ver` 4). An old save still on the old default (85%)
  moves to 30%; a volume someone chose is kept (`migrateCfg` in `config.js`).
- Footsteps are soft (`footstep` in `audio-synth.js`): a low heel thud with a gentle attack and two muffled scuffs,
  about half as loud; the old bright 900-1500 Hz click is gone. `thump` takes an optional `atk`.

Test: `npm run check:mix` (`scripts/check-mix.mjs`).


## 18.3 HUD redesign
One look for every HUD piece: `src/ui/hudTheme.js` (glass panel, fonts, colours, small-caps label, key-cap CSS) and
`src/ui/HudParts.jsx` (icons, labelled meter rows). The menus use the same glass (`glassStyle` in `DriftDistrict.jsx`
is now `glass` from the theme). Game-side pieces are built in `src/game/hud-dom.js`; `35e-step-hud.js` calls
`stepHudDom(dt, view)` once at the end of each frame and uses its HTML builders for the stars and the weapon card.
- Top right is one stack (camera chip, clock, wanted stars, weapon card) instead of fixed offsets.
- Wanted stars are drawn SVG stars in a pill (filled = your level), hidden while you're clean, blinking while unseen as before.
- Weapon card: icon, name, magazine / reserve (amber at a quarter mag or less, red when empty), a magazine bar that
  turns into a reload bar. Shows on foot, or in a car with a gun up (drive-bys); fists in a car hide it. Helicopter guns show ∞.
- Bottom right is one stack: radio (stage 18.2), race dash, speed cluster. The speed cluster shows while driving and
  while falling or parachuting, and hides on foot. It has the gear (R when rolling backwards, ALT in a helicopter), a
  rev bar, vehicle health and nitro rows (rows take no room when hidden).
- Gear: `src/game/gearbox.js` is the automatic gearbox that used to live inside the engine sound. The HUD steps it
  every frame and the engine sound reads it, so the gear you see is the gear you hear. Race cars keep their own
  gearbox (race dash).
- Bottom left: minimap with an N on the rim that turns with the map, then a vitals panel: health with its number,
  armour row only when you have armour, stamina row only on foot while it's spent.
- Prompts: the game still writes plain text to `promptRef` (35b, the wrestling arena and `check:wrestle` read it);
  `promptViewRef` shows it as key caps and labels ("E — GET IN" becomes a key cap E and GET IN). Text is escaped.
- Centre messages get a soft dark backing so they read on bright skies.
- The radio label (18.2) now shows for 6 s when you get in, change station or a new song starts, then fades.
- The wasted / busted screen hides the speed cluster and the weapon card.
- Every existing HUD setting still works (minimap, clock, camera chip, hints, units, speed effects, radio on HUD).
  `weapRef` stays as a hidden element for old code.

Shared files touched: `37-audio.js` (engine reads the shared gearbox; same maths as before), `35e-step-hud.js`
(import, stars, weapon card HTML and display rule, one `stepHudDom` call; lane 14.4 also edits this file at the
hint list and the hit marker, which merge cleanly).

Test: `npm run check:hud` (`scripts/check-hud.mjs`): on foot vs driving, stars, vitals rows, weapon card ammo / low /
empty / reload, key-cap prompts (and escaping), gear climbing and R, HUD gear equals the engine sound's gear every
frame, weapon card rules in a car, wasted screen, helicopter altitude, minimap N on the rim and turning, and a server
render of the React HUD through Vite. Step time measured headless while driving in rain: 0.83 to 0.98 ms per frame,
the same as before (0.87 to 0.89); the browser's own drawing cost can't be measured here.

## 18.4 GPS
Built on the stage 8 waypoint (`waypoint.js`: road routes, purple route on the minimap and full map, light column,
cleared on arrival). New `src/game/gps.js` and `src/ui/GpsPanel.jsx`; small edits to `waypoint.js` (a destination
name), `hud-dom.js` (one `stepGps` call) and `DriftDistrict.jsx` (the strip element, the panel, map header text).
- Full map (M): a GPS list on the right. Pick a named place (My car, Race HQ, Ayan Autos, Feel Blonde, Respray,
  DD Arena, Police HQ, Precinct, helipads and heliports, the parking garage, the street door of every rooftop lift,
  and the city's named landmarks) and the GPS routes you there
  and centres the map on it. Clicking anywhere on the map still drops a plain waypoint. CLEAR ROUTE in the list,
  clicking the pin or right-clicking clears it.
- Strip over the minimap: an arrow and "Left in 120 m" / "Right in 80 m" / "Turn back" / "Straight on to the end",
  then the place and the distance left by road. In a helicopter or for very close spots the route is a straight line,
  so the arrow points at the spot instead. Hidden with no route or with the minimap off.
- Arriving says "ARRIVED · <place>" and clears it. Routes are planned only when you set one or leave the route by
  more than 14 m (the stage 8 rule), never every frame.
- Local to each player: nothing about the GPS is sent online.

Test: `npm run check:gps` (`scripts/check-gps.mjs`): every place resolves inside the city and gets a route with its
name, left and right match the game's own right vector on synthetic and real routes, the strip's text and distance,
driving the route with no re-plans and the turn distance falling, arrival named, clear / map click / minimap setting,
the straight-line arrow, cost (about 1 µs a frame), nothing online, and a server render of the map list.
Step time headless while driving with a route: 0.54 to 0.61 ms a frame with the strip vs 0.59 to 0.76 before (noise).

## Bigger minimap (his ask, Dec 14)
"make the mini map slightly bigger too". The minimap box is now `min(214px, 34vh)` (was a fixed 184 px), so it is 214 px
on any window 630 px tall or more and shrinks on shorter ones so the left column (vitals, minimap, GPS strip) never
reaches the top-left panels. The canvas draws into a 210 px buffer scaled by CSS. Both sizes live in `ui/hudTheme.js`
(`MM_PX`, `MM_SIZE`); `DriftDistrict.jsx` uses them for the box, the canvas and the GPS strip (which sits 8 px above the box
and is at least 184 px wide). The minimap drawing (`35e-step-hud.js`, the N in `hud-dom.js`) already worked from
`canvas.width`, so it needed no change; the Minimap on/off setting still hides all three.
Test: `check:hud` checks the size (+12 to 22% of 184), that the buffer matches the box, that the column stays below 60%
of the window on 540 to 1440 px tall screens, the N on the new rim, and the server render with the new canvas size.

## Open rooms list (his ask, Dec 14; roadmap priority edit P8)
"when a player creates a room, any other player in the game if they go to online, they can see an available room ...
and just click that to join ... by default anyone can join but host also has the option to make it private".
- Online menu (`ui/OnlinePanel.jsx`): OPEN ROOMS lists public rooms ("Ben's room", 3/8, JOIN, or FULL), full ones last.
  Next to CREATE A ROOM a PUBLIC / PRIVATE · CODE ONLY toggle (public by default). In a room the host gets a switch
  (PUBLIC · LISTED / PRIVATE · CODE ONLY); guests see a label. Codes and invite links work for both kinds.
- The menu asks `GET /lobby` only while it is open and you're not in a room, every 5 s (`LOBBY_POLL_MS`); gameplay
  never touches it.
- Server (`worker/index.js`): a `Lobby` Durable Object ("lobby") keeps `r:<code>` entries. A `Room` reports to it when a
  player joins or leaves, when the host switches, and on a 5-minute alarm while anyone is in it; the lobby drops entries
  not heard from in 11 min. A room is public only if its creator asked (`/ws/CODE?pub=1`, read only when the room is
  empty); a room that empties and is re-entered later (old invite link) starts private. `{t:"pub",on}` from the host
  only; the server tells everyone. Privacy and code are in the room's storage so they survive hibernation.
  `wrangler.toml` migration `v2` adds the Lobby class.
- Game (`23-online.js`): `netJoin(room, name, pub)` sends pub only when creating; `net.pub` follows hello / pub
  messages; `netSetPub(on)` (also on `gameApi`) sends only for the host.
- Free-plan cost: one lobby request per join, leave, switch and 5-minute heartbeat per room, plus one per open menu
  every 5 s. Game messages never reach the lobby.
Test: `npm run check:lobby` (`scripts/check-lobby.mjs`) runs the real worker on a small fake of the Workers runtime with
several players: public listed with host and count, a second player joins from the list, private hidden but joins by
code, only the host switches (also after the room object sleeps), full rooms, host hand-over, last leave removes it,
re-entered empty room is private, heartbeat and 11-minute sweep, request budget, cleaned names; then the game side
(join addresses, flags, host-only switch) and a server render of the Online menu.

## Sound smooth while moving (his report, Dec 14: "sound glitch sometimes when moving, muffly or laggy or weird")
Found headless (`check:audioflow`), two causes, both worst when frames stall as the city streams in around you:
- Music was scheduled only 0.22 s ahead, from the game's frames. A frame longer than that left notes in the past, and
  the next frame played them all at once, 50 to 200 ms late and off the beat. Now `LOOK = 0.5` in `audio-music.js`
  and a step whose moment has passed is skipped (`musicStats.skipped`); stalls over ~0.75 s still resync as before.
- Every frame sent the sound engine every looping setting again (`set()` in `37-audio.js`), 1,200 to 1,800 automation
  events a second, mostly "keep this silent voice at 0". `set()` now skips a target the same as the last one
  (within 0.2%), via a WeakMap of the last target per param; `stats.sets` / `stats.skippedSets` count them. Only
  `set()` may change those params, or the cache goes stale (the few `.value =` writes are on params `set()` never touches).
- The audio context asks for `latencyHint: "balanced"` (was "interactive"), a slightly bigger buffer so a busy frame
  doesn't make it crackle. Can't be heard or measured headless; it's the standard setting for games.
Test: `npm run check:audioflow`: standing, walking, driving and flying, steady and with 0.3 / 0.45 s stalls, nothing
starts late; updates a second (now about 90 standing, 180 walking or flying, 660 driving); 0.65 and 1.4 s freezes skip
or resync without bunching and the music carries on; the engine and music volume still respond; the buffer setting.
The old code fails it 14 ways.
