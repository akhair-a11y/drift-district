# Missions: engine, server reservation, tokens and payouts (online plan 37.1)

Branch `a/online-37-1` (A-missions). Gate `check:missions` (in `check:all` after `check:money`).

## Files
- `src/game/missions/catalogue.js`: the mission list, shared by the game and the Worker (pure: no DOM, no three.js).
  `registerMissions`, `checkMission`, `missionById`, `allMissions`, `crewOnlyOf`, `MISSION_LIMITS`, and the built-in
  test mission `courier-test` (`test: true`).
- `src/game/missions/format.md`: the data format, with an example.
- `src/game/missions/engine.js`: `createMissionEngine(deps)` and the game's instance `missions` (+ `missionList()`).
  Ticks inside the activity manager's frame (`onActivityTick`); won't start while a minigame runs (`actBusy`).
  Nothing imports it yet, so nothing changes in the live game until 37.6 mounts the job menu.
- `worker/missions.js`: `Missions` (routes below) and `MISSIONS_SCHEMA` (migration 7 in `worker/db.js`: tables
  `missions`, `mission_members`, `mission_cooldowns`, `mission_xp`, `mission_log`).
- `worker/world.js`: one `case` block for `/api/mission/*`; `this.missions` built after the wallets.

## Routes (POST, signed in; 401 otherwise)
| Route | Body | Answer |
| --- | --- | --- |
| `/api/mission/start` | `{ token, id, crew?: [names], split?: { name: pct } }` | `{ ok, mtoken, ref, id, started, expires, crew }` |
| `/api/mission/accept` | `{ token, ref, accept }` | `{ ok, ref, ... }` or `{ ok, declined }` |
| `/api/mission/finish` | `{ token, mtoken, result: { loot, flags, cheats, time } }` | `{ ok, total, shares: { name: $ }, xp, cooldownUntil, cheats }` |
| `/api/mission/fail` | `{ token, mtoken? }` | leader: `{ ok, failed }`; member: `{ ok, left }` |
| `/api/mission/status` | `{ token }` | `{ ok, now, active, invites, cooldowns, xp, jobs, missions: [{ id, status, until? }] }` |

## Token rules
- `mtoken`: 32 random bytes (hex), returned once to the leader; only its SHA-256 is stored. Finish needs it, from the
  leader's own session. A second finish, a finish after fail or expiry, or another player's finish is refused
  (logged as `replay`, `expired`, `not_leader`).
- `ref`: a public 12-hex id for invites and the ledger (`mission:<ref>:<uid>`), so no live token is ever in the
  ledger, the log or a backup.
- The reservation holds the crew: the leader plus invited names. Invited players must accept (`/accept`); an invite
  alone doesn't lock anyone in (no griefing by naming someone). Only accepted players are "on the job", get a share,
  the crew bonus, the cooldown and XP. A member can leave with `/fail` (no share).
- Expiry: `started + maxTime + 2 minutes` (the disconnect hold). In the overtime the job is `held` (status) and the
  leader can still finish; after it, the job expires: no pay, no cooldown. Swept on every mission call.
- The engine stores `{ ref, mtoken, id, step }` in localStorage `dd_mission` while running, so a reload inside the hold
  picks the job back up (`resume()` after `refresh()`).

## Payouts (the server decides; crew-rules.js does the maths)
- Refused and logged: finish sooner than `limits.minTime` (server clock), loot over `limits.maxLoot`, loot that isn't a
  whole non-negative number. A refusal leaves the job running (a fair retry still works).
- `base = min(payout.max, payout.min + loot)`, `x (1 + rates of reported flags listed in the data)`, then
  `scaleForCrew` (+25% per extra accepted player, capped at 4), then `computeEligiblePayoutSplit` (even, or the
  leader's split checked at the start: at least 15% each, sums to 100; members who never accepted or left get 0 and
  the rest renormalise). Each share: `wallets().change(uid, share, "mission", "mission:<ref>:<uid>")`.
- Cheats: the browser sends `cheats: true` if the cheat was on at any point of the job; the job ends with $0 and no
  XP. Stage 33.5 adds the server's own cheat rule.
- Fail pays nothing and sets no cooldown. Finish sets a cooldown (5-60 real minutes from the data) for every accepted
  member and adds XP (`mission_xp`: xp, jobs).
- Test missions (`test: true`) only start when `allowTest` is on (`env.DEV_MISSIONS === "1"`; the checks set
  `world.missions.allowTest`). The live world has no `DEV_MISSIONS`, so 37.1 opens no way to make money.

## Guests
Guests can run missions for fun: no server call, no money ("No pay as a guest"), solo only (crew-only jobs say
"Sign in to play crew jobs"). `missionList()` shows guests real jobs only (`{ includeTest: true }` adds test jobs).

## How the next parts plug in
- 37.2 contacts and reputation: built (a/online-37-2), see `docs/handoff/contacts.md`. No rep table: reputation is
  summed from the `rep` each finished job wrote into its `result`; `minRep` gate in `Missions.start`; `status().rep`.
- 37.3: built (A-robbery, a/online-37-3): six robbery houses as real jobs, see `docs/handoff/robbery.md` (data fields
  `respawn` and `flagEvery`, the bridge's `missionFlags`, status `taken`).
- 37.4: built (A-pack1, a/online-37-4): store holdups, assassination contracts and car export orders as real jobs, see
  `docs/handoff/pack1.md` (data `data/pack1.js`; no new fields or server code).
- 38.1: built (A-rob2, a/online-38-1): armored trucks (crew 2-4), the jewelry shop and the bank branch as real jobs,
  see `docs/handoff/robberies-2.md` (data `data/robberies-2.js`; no new fields or server code; gate `check:missions2`).
- 38.2: built (A-delivery, a/online-38-2): two courier runs (solo, Rep 1), two boat smuggling runs (the smuggler's,
  Rep 2 / 3, crew 1-4) and two helicopter cargo drops (Rep 2, crew 1-4) as real jobs (data `data/delivery.js`,
  activities in `courier.js`, `smuggle.js`, `cargo-drop.js`; no server code; gate `check:delivery`), see
  `docs/handoff/delivery.md`.
- 38.5: built (A-sidejobs, a/online-38-5): two getaway driver jobs from the fixer as real jobs (data `data/jobs.js`,
  activities in `side-jobs.js`, through the 37.5 bridge); side jobs and AI races pay as prizes and player races from
  buy-in pots (`worker/race-pots.js`), see `docs/handoff/side-jobs.md`.
- 38.3: built (A-gangs, a/online-38-3): two lab raids and three turf corners from the gang boss as real jobs (data
  `data/gangs.js`, activities in `lab-raid.js` and `turf.js`, LAST STAND's hold helpers exported from `mg-holdout.js`;
  no server code; gate `check:gangs`), see `docs/handoff/gangs.md`.
- 38.4: built (A-rescues, a/online-38-4): the convoy ambush and the prison break (crew 2-4), two hostage rescues (crew
  1-4) and the military base raid (crew 2-4) as real jobs (data `data/rescues.js`; activities in `convoy.js`, `rescue.js`,
  `hostage.js`, `base-raid.js`; no server code; gate `check:rescues`), see `docs/handoff/rescues.md`.
- 38.6: built (A-daily, a/online-38-6): eighteen more robbery houses from the fixer and the broker (data
  `data/houses-2.js`, 24 houses in all, built by `robbery.js`), daily challenges (three a day, counted from the server's
  own records, paid once on `/api/mission/daily`; `status().daily`; the board's "Today" list) and random street events
  (`street-events.js`, prize kinds `ev-<kind>`); gate `check:daily`, see `docs/handoff/daily.md`.
- 37.3 / 37.4 / 38: data files under `src/game/missions/data/`, imported at the bottom of `catalogue.js`; new step
  kinds with `registerStepKind`; loot with `missions.addLoot`, bonus flags (`scouted`, `night`) with `setFlag`.
  Night pay should be checked on the server's world clock before it's trusted.
- 37.5: built (A-mghook, a/online-37-5): the three minigames are real jobs, see "Minigames as jobs (37.5)" below.
- 37.6 job menu: `missionList()` rows match `JobMenu.jsx` (`id name description crew tab group risk tags payout xp
  status until`, plus `cooldownSec`); `reserve(id)` = `missions.start(id)`; `refresh()` = `missions.refresh()`;
  `serverNow` = `missions.serverNow()`. XP comes from `status().xp`; levels are 37.6's.
- 37.7 join.js: when `canLaunch`, the leader calls `missions.start(lobby.missionId, { crew: <accepted account names>,
  split: <pct by name> })`; each crew member's card answers with `missions.acceptInvite(ref, accept)` (invites are in
  `missions.status().invites` with leader, players and their share %). `current().firstObjectiveDone` feeds
  `lateJoinCheck`. Stubs left unchanged: they take plain string ids and tokens, which this engine gives.
- 37.8 crew-rules.js: already used on the server (validateMissionStart, scaleForCrew, computePayoutSplit,
  computeEligiblePayoutSplit). The browser's revive/disconnect state goes on `current().crew`.
- 41.7 sea-chain.js: `createSeaHeistChain({ token: current().mtoken, crewIds: current().crew, ... })`; its
  `computeFinalPayout` is for display only: report `addLoot(extraLootValue)` and `setFlag("scouted")`, the server pays.
- 32.3 resume.js `missionHold`: not used; the engine's own localStorage stash + server hold cover a reload.

## Not done in 37.1
- No UI: the job menu (37.6) and invite card (37.7) mount it.
- Missions don't yet switch off police or weapons the way an activity can (`activity.js` `actBlocks`); a mission
  kind that needs it should ask the activity owner for a `missions` hook in `cantStart` / `actBlocks`.

## Minigames as jobs (37.5)
Branch `a/online-37-5` (A-mghook). Gate `check:mghook` (in `check:all` after `check:contacts`).

The three finished co-op minigames are real jobs on the live world (not `test`), data in
`src/game/missions/data/existing.js` (no imports; `catalogue.js` imports `EXISTING_MISSIONS` at the top and registers
it at the bottom). Gameplay is as built; only who pays changed.

| Job (id) | Minigame | Contact | Pay (crew, before +25%/player) | Loot the game measures | Min / max time | Cooldown | XP |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bounty Board (`bounty-board`) | `bounty` | bail bondsman (Walt Pruitt) | $3,000-$10,000 | marks: alive $1,000 / $2,500 / $3,500, dead half, got away $0 (step $250) | 120 s / 30 min | 15 min | 300 |
| Last Stand (`last-stand`) | `holdout` | gang boss (Dez Holloway) | $2,000-$4,000 | $250 a wave held (a win holds all 8) | 180 s / 40 min | 10 min | 250 |
| The Meridian Job (`meridian-job`) | `heist` | fixer (Nadia Voss) | $2,000-$5,000 | $500 a bag delivered (6 in the vault) | 90 s / 20 min | 20 min | 400 |

All Rep 1, solo or crew of up to 4 (the Meridian Job isn't flagged `heist`, so it stays playable solo; the crew-only
heist with prep is 38.7). `limits.maxLoot` is exactly the most each minigame can measure; new optional field
`lootStep`: the server refuses loot that isn't a whole number of marks, waves or bags (`bad_result`).
LAST STAND ENDLESS stays a free-roam minigame (no job, no prize: it never wins).

**Data fields (new).** `minigame`: the activity id the job runs (`missionByMinigame(actId)` in catalogue.js);
`lootStep`; step kind `minigame` (`{ kind: "minigame", name: <activity id>, place }`): taken on the board it sets the
GPS to the minigame's start (engine dep `guide`); it's done when the bridge calls `signal(<activity id>)`.

**The bridge** (`createMinigameBridge` / `minigameJobs` at the bottom of `engine.js`; `activity.js` calls it through
`setMissionBridge`, which engine.js sets when it loads; if it isn't loaded yet a signed-in run loads it):
- `go` (the run starts, `activity.js go()`): a signed-in run owner is the leader. A job of this minigame taken on the
  board is picked up (no second reservation); otherwise `start(id, { fromActivity: true, crew, cheated })` reserves it
  now (`fromActivity` skips the "Finish your activity first" block). The crew = the other players in the run, by
  their account names (`net.peers` names); a name the server refuses (no such player, busy, on cooldown) is dropped
  and the rest tried again. A solo board job is swapped for one with the crew (quiet `fail`, which sets no cooldown).
  On cooldown or on another job: the minigame plays for no pay (a HUD note).
- A signed-in crew member's game looks for the leader's invite (status every 2 s, up to 12 times) and accepts it.
- `end` (`activity.js toResults` / `wrapUp`): a won run reports `def.missionLoot(ctx)` (each minigame's own measure,
  read before its `onEnd` tidies up) with `addLoot` and signals the step; the engine waits out `minTime` and sends
  the finish; the server pays every accepted member their share once. A lost or left run fails the job (no pay, no
  cooldown); a member whose own run is lost or left leaves it (`leaveJob`, no share), as the old prize was per player.
- The cheat on when the minigame started (`snap.god`; activities switch it off while they run): the job is marked
  cheated and pays $0.
- Guests: nothing (their minigames, local pay and wallet as before, no API call), unless they took the job on the board,
  which then plays out locally ("no pay as a guest").
- `worker/prizes.js` no longer lists `bounty`, `holdout`, `holdout-endless`, `heist`; `activity.js runPrize` also skips
  any activity that runs as a mission.

**Not done.** The member flow is the bridge's own invite poll (the 37.7 invite card / `join.js` isn't mounted yet);
when 37.7 mounts, its card can answer these invites the same way (`acceptInvite`). The crew split is even (no leader
split from the activity lobby).

**38.7 heists** (`docs/handoff/heists.md`): a finale job can carry `requires: { jobs, within }` (data/heists.js); `start`
refuses it until the leader finished each of those jobs in the window and since their last finished finale of it
(`Missions.preps`, `prepStatus`), and `status` adds `prep` to its row.

**41.9-41.10 sea heists** (`docs/handoff/anchorage.md`): five crew-only jobs of the smuggler and the broker (data
`data/sea-jobs.js`, runs `sea-jobs.js`), through the 37.5 bridge with `missionFlags` `["scouted"]` (`bonuses.scouted`
0.1); no new fields or server code. Gates `check:anchorage`, `check:offshore`.
