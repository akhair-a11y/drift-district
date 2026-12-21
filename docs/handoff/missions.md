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
- 37.3 / 37.4 / 38: data files under `src/game/missions/data/`, imported at the bottom of `catalogue.js`; new step
  kinds with `registerStepKind`; loot with `missions.addLoot`, bonus flags (`scouted`, `night`) with `setFlag`.
  Night pay should be checked on the server's world clock before it's trusted.
- 37.5: wrap BOUNTY BOARD / LAST STAND / the Meridian Job as missions whose one step is `signal`; their prize becomes
  `limits.maxLoot`-bounded loot paid by the server.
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
