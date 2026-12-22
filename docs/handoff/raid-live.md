# Stage 39 in the game: house guards live, raids, security and the vault (A-raidlive)

Branch `a/raids-live` (on the server branch `a/raids-server`, whose API contract is at the top of
`docs/handoff/raids.md`). Gate `npm run check:raidlive` (in `check:all`). The server decides everything (ownership,
money, the kit, the owner being online, the capture clock, the splits, the locks); the game asks and shows.

## What players see

- **Guards at an owned guarded home.** Within 70 m of one (on the ground) its guards are out; past 95 m they're gone.
  Two of the base guards stand at the front door; Level 2 Patrol and Level 3 Fortress add four walking the property
  line. Inside the home (see below) stand the rest of the base guards (house 4 / villa 6 / mansion 8 in all) and, at
  Level 3, a heavy gunner by the office. Friendly to the owner and the owner's friends (the server's `friend` flag on
  the home in `/api/homes`, or the owner in your crew right now): they stand on their posts and ignore you.
- **A stranger on the property** (inside the plot's line): "PRIVATE PROPERTY · LEAVE NOW (5)" counting down. Off the
  line before it ends: "THEY LET YOU GO". Stay: "THE GUARDS OPENED FIRE"; every guard the pure rules alert
  (`house-guards.js` call-for-help) shoots (2x a street gunman's damage, more accurate; the heavy gunner faster and
  harder). Shoot one and they all answer at once. Fortress: "A SECURITY CAMERA HAS YOU". 25 m clear of the line for
  12 s and they stand down. Explosives from outside the line do 25% to the outside guards (a rocket that would drop
  one leaves them standing on 75%).
- **The home's inside.** E at the front door ("E — GO INSIDE" for the owner and friends) takes you into a furnished
  room (the tier's `home-interior.js` layout: house 3 rooms, villa 4 with a study, mansion 5) built the first time,
  high above its own plot (700 m + 14 m per home, above every job's insides); "E — LEAVE" at the door inside takes you
  back out front. Wanted stars wait outside (as in the robbery houses).
- **Security menu** (owner): "E — SECURITY" at the laptop on the main desk. Your level and what it gives (guards
  outside, heavy gunner, cameras, alarm, armoured doors), the daily upkeep, a lapsed level, and Level 2 Patrol /
  Level 3 Fortress with their price and upkeep and a Buy button (`/api/security`, `/api/security/buy`). E or ESC closes.
  The guards change at once.
- **Vault screen** (owner): "E — VAULT" at the vault door at the far end. `VaultScreen.jsx` with the stored cash
  (`/api/vault`) and your cash; Take out / Put in through `/api/vault/move`. During a raid on that house a red line
  says the vault stays shut, and a take-out is refused with the same words.
- **Raiding.** E at someone else's guarded board: the game reads `/api/raid/state` and either says why not (the owner
  isn't online, the 24 h new-owner shield, the 1 h lock after a failed raid, your 2 h ban, cheats, not enough money,
  two guarded homes) or shows the prompt (breach kit $X = 2% or "ready", the full price in cash and bank, 60 s at the
  deed terminal) and "E again to start". E again within 5 s buys the kit (`/api/raid/kit`, skipped when you hold
  one) and starts it (`/api/raid/start`). The tracker: **Get inside (E at the front door)** / **Blow the armoured door**
  (Level 3) → **Reach the deed terminal in the office** → **Hold the deed terminal for 60 s** → **Get out of the
  house**. Every guard is hostile to you, the patrol rushes you. At the door: 1.5 s to break the lock, 4 s for a
  breach charge on an armoured door (stay at the door; it goes off). Inside, walk up to the terminal (the study's
  desk in a villa or mansion, the main desk in a house) or press E: the hold starts. The HUD shows "Hold the office ·
  n / 60 s" with a bar; it pauses while the owner is in the office ("Paused: a defender is in the room") or you're out
  of it. The server counts (`/api/raid/capture { inRoom }` once a second). Captured: the card "HOUSE TAKEN" (what you
  paid, +10% of the vault, the guns you took from the locker, the old owner's cars to the impound lot, your 24 h
  shield), then out of the door: the tracker's pass card. The guards are yours (Level 1).
- **Failing.** Killed: "RAID FAILED · YOU WERE KILLED" (2 h ban on that house, 1 h lock for everyone). Off the
  property: a countdown every 15 s, then "RAID FAILED · YOU LEFT THE PROPERTY" (1 h lock). BACKSPACE twice calls it off
  (as leaving). `/api/raid/end { why }`; the server also ends it on its own 2-minute rule or the raider's death.
- **The owner.** "YOUR HOUSE IS BEING RAIDED · <home>" and a card with **Defend · ENTER** (or click), once
  (`/api/raid/alerts` every 5 s while you own a guarded home; `/api/raid/defend`): you're put inside next to the office
  (out of a car first). In the office your game tells the server (`/api/raid/activity { inRoom }`, on change and every
  2 s), which pauses the raider's capture. When it ends: "RAID OVER · YOU KEPT <home>" or "YOU LOST <home>" (80% of the
  price in your bank, 90% of the vault back at your next spawn, the cars at the impound lot, the locker guns in your
  motel locker).
- **Spawn cash.** On every sign-in and every respawn the game asks `/api/raid/spawn-cash` once; anything owed shows
  "CASH FROM YOUR OLD VAULT · +$X".
- **Boards.** "UNDER RAID" (from `/api/homes` `raid`), "PROTECTED n H" (a new owner), "NO RAIDS FOR n MIN" (a failed
  raid's lock) and "YOU CAN'T RAID IT FOR n MIN" (your own 2 h ban), all from `/api/homes` (follow-ups; the game reads
  `/api/raid/state` for a board only on E, or every 30 s within 45 m from a server that doesn't send the times).
- **Follow-ups** (`docs/handoff/raid-follow.md`): the server's `friend` flag; a friend can still raid (the guards turn
  on them during their own raid); the Fortress alarm ("SOMEONE IS AT YOUR HOUSE" for the owner); Sell at the laptop
  with a confirm (refused during a raid); raid-impounded cars free at the station.

## How it's built

| File | What |
|---|---|
| `src/game/house-guards-live.js` | `HG` tuning; `houseOf(id)` (the plot, the door, the inside's origin and points: office, terminal, laptop, vault, exit); `build` (lazy: `buildHome`, wall and partition colliders, floor and ceiling decks; toggled off when unused); `enterHouse` / `leaveHouse`; `LV` (the current home, its pure `createHouseGuardSystem`, two mg-npc squads: outside and inside); `stepHouseGuardsLive(dt)`; `guardStep` (posts, the patrol loop, the fight: sight lines from `isles/guard-live.js` `clearSight`, `npcFire` with the guard's own damage and accuracy); `blast()` (the 25% rule: a blast this frame, near a guard, from outside the line); `setHouseRaid(id)` (raids.js `createRaidFightState`); `houseGuardState()` for the checks and the HUD. |
| `src/game/raid-live.js` | `RAID_API` paths, `RL` state, `onRaid` for the HUD; the board hook (`signHooks.owned`), `loadState`, `startRaid`, the raid step (breach, office, hold with capture pings, activity pings, death, the off-property countdown), `endRaid`, the capture card; the owner's `pollAlerts`, `defend`, `stepDefence`, the kept/lost card; `claimSpawnCash`; the security menu (`loadSecurity`, `buySecurity`) and the vault (`openVault`, `vaultView`, `vaultMove`); `homeKey()` (E) and `raidKey()` (ENTER Defend, BACKSPACE call off); `mountRaidHud()` (browser only, a dynamic import). Rights inside go through `home-actions.js` `createHomeActions`. |
| `src/ui/RaidHud.jsx` | Its own React root over the game: hint, prompt, raid status, alerts with Defend, cards, `SecurityMenu`, `VaultScreen` (with its new `notice` prop for the raid lock). ESC closes its menus before the game's menu opens. |
| `src/game/property-signs.js` | `signRows()`, `signHooks`, `refreshSigns()`, `refreshSignBoards()`, `boardNote(row)`; rows carry `friend`, `level` (`/api/homes` `security`), `raided`, `shieldUntil`, `lockUntil`. |
| `src/game/35c-step-world.js`, `src/game/33-input-handlers.js` | The step (after the signs) and the keys (E before the board's E; ENTER/BACKSPACE before the race keys). |

Each game runs the guards for its own player: two raiders each fight their own copies (the server still has one raid,
one capture clock). Nothing is built at import; no random numbers are drawn away from guarded homes.

## Frame cost

Away from guarded homes: ~3 µs a frame (the home check runs 4 times a second). Beside one with its door guards out
and shooting (their own step included): ~12 µs. The guards are the city's pooled people (no new meshes); the inside is
about a dozen merged meshes per home, built once and hidden when not in use.

## Checks (`check:raidlive`)

Nothing at load; no guards far away (and no random numbers there); the door pair near an owned house; a stranger warned,
let go, attacked after 5 s, standing down; the owner's friend ignored; a 25% outside blast; the owner ignored, inside
(the room, the 2 inside guards friendly), the security menu (read, Level 2, Level 3: 9 guards, the heavy gunner,
cameras, armoured doors), the vault (in and out); a raid start to finish against the real World (prompt, kit and
start, the tracker's steps, the hostile guards, the breach charge, the office, 20 s counted, the owner's report
pausing it, the capture and its card with the server's numbers, out: the pass card, the deed changed hands, the guards
the new owner's); the old owner's spawn cash once; the alert, Defend once (into the house), the server refusing a second,
the vault locked, the owner's office report contesting the raider; kept-house card; killed (card, the server's ban and
lock); leaving (card, the lock); frame cost; the HUD's parts and the vault notice rendered with React.

## Not done / next

- The friend flag is live (`/api/homes` `friend`, from `car_friends`); the owner's crew (online) still counts too.
- Guards are shared online now (Dec 22, `docs/handoff/guards-net.md`): the home's owner (when there) or the first player
  near runs them for everyone near; each player still gets their own warning and standing (friendly, stranger,
  raider); hand-over when that player leaves. `LV.rowsOf` (tests) overrides the directory's rows.
- Only guarded homes have an inside here; apartments and the motel (34.2/34.3) still have none, so their vault and
  laptop aren't reachable in the game yet. The laptop's Jobs/Garage tabs (`LaptopMenu.jsx`) aren't mounted; the
  security menu is RaidHud's own.
- Selling from inside and the Level 3 trespass alarm: done in the follow-ups (`docs/handoff/raid-follow.md`).
