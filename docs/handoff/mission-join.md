# Online 37.7 · Mission invites and joining (live)

Status: pure client state machine, UI components, and headless check landed on `g/37-7` ahead of `worker/missions.js` (37.1). Not yet wired into the live room relay, HUD mount, or `src/game/crew.js`.

## Files
- `src/game/missions/join.js` — pure immutable state machine and gating helpers (`INVITE_CONSTANTS`, `createMissionLobby`, `respond`, `canQuickTravel`, `quickTravelCheck`, `updateArrival`, `extendWait`, `startWithoutMissing`, `canLateJoin`, `lateJoinCheck`, `getAcceptedIds`, `getInviteCountdownMs`, `getGatherCountdownMs`, `formatTimer`).
- `src/ui/MissionInviteCard.jsx` — `MissionInviteCard` (invite prompt with mission name, crew count, payout share, 30 s countdown, `Accept` / `Decline`) and `MissionJoinBanner` (late-join phone card with `Join` gated by `firstObjectiveDone` and `Quick travel` gated by distance, wanted level, and active mission). Uses `src/ui/hudTheme.js` and Lucide icons.
- `scripts/check-missionjoin.mjs` — `npm run check:missionjoin` covers 2- and 3-player invites, 30 s auto-expiry as decline, start-circle readiness, 2-minute gather expiry (`extendWait` +1 min vs `startWithoutMissing`), Quick travel gating, late-join window, immutability, design-language/brand scan, and Vite SSR rendering.

## Integration points (when 37.1 lands)
- **Crew system (`src/game/crew.js`, R60):**
  - Do not rebuild invites, roster sync, or shared GPS. Read crew members from `crew.snapshot().members` to populate `invitedIds` (whole crew, chosen subset, or nearby non-crew players) and keep declined/expired players in the crew and free roam (`leavesCrew: false`).
  - Route the accepted players' GPS pin to `startPos` via the existing GPS helper once accepted.
- **Mission server (`worker/missions.js`, 37.1):**
  - Server owns the reservation token, accepted roster, payout split (`shareByPlayer`), gather deadline, and `firstObjectiveDone` flag.
  - Client actions (`respond`, `extendWait`, `startWithoutMissing`, late join, Quick travel) should be sent to the mission reservation endpoint / relay; the server validates against `INVITE_CONSTANTS` and broadcasts the updated lobby snapshot.
  - Quick travel stays client-executed (short fade + teleport to `startPos`) only after verifying `!wanted && !inMission && dist > 400`.
- **Crew rules (`src/game/missions/crew-rules.js`, 37.8):**
  - Feeds validated `shareByPlayer` (even split or custom >= 15% each) into `createMissionLobby` and `MissionInviteCard`.
- **UI mount:**
  - Show `MissionInviteCard` for incoming mission invites; show `MissionJoinBanner` on the phone / HUD when `canLateJoin` applies or while gathering.

## Next step
Wait for `worker/missions.js` (37.1) and a claimed slice on `src/game/crew.js` (or owner hook), then wire live relay messages and teleport fade onto these pure modules.

## Mounted in the game (A-mountaudit, Dec 22)

`src/game/mission-invites.js` + `src/ui/InviteHud.jsx`: a leader in a crew starts board jobs with the crew invited (`crewStart`, the board's start via `job-board.jsx setJobStart`); a member polls `/api/mission/status` every 4 s while in a crew and not on a job, and gets `MissionInviteCard` (Accept / ENTER, Decline / BACKSPACE; 30 s then declined, `INVITE_CONSTANTS.expireMs`). Not mounted yet: `MissionJoinBanner`, the gather circle, quick travel, late join (they need a gather deadline held by worker/missions.js). Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.

## Live: the whole crew flow (A-crewjoin, `a/crew-join`, Dec 22)

What a player sees:
1. **Leader, the board.** Taking a job (O, or the laptop's Jobs tab) with someone to ask (the crew, or players within
   80 m who aren't in it) opens the **crew picker**: tick who to invite (the crew ticked up to the job's size, nearby
   players not), set the split (+/- 5% per player, never under 15%, Even), then Invite and start (ENTER) or Cancel
   (BACKSPACE). Nobody to ask, or a guest: the job starts solo as before.
2. **Invitees** get the invite card (30 s; running out is a decline; they stay in the crew and free roam).
3. **Gather (2 min, held by the server).** Everyone accepted (leader too) gets the gather card (the start, the
   timer, who's at the start / on the way / deciding, each share; the leader's +/- and Even) and the objective
   tracker: "Meet the crew at <start>" with the yellow route, the 2:00 timer and an n/m count; the subtitle says
   "CREW · n/m AT THE START" and who is away or down.
4. **Launch.** The leader's game launches once every accepted player is in the 12 m circle and no invite card is still
   up. At time-up with someone missing: Start without them (ENTER: they become `missed`), Wait 1 more minute
   (BACKSPACE, 3 times), then Call it off. A crew-only job short of players can only wait or be called off. A leader who
   starts the job's run during the gather launches it with everyone accepted still in.
5. **Quick travel** (ENTER on the gather card): accepted, before the launch, over 400 m from the start, on foot, not
   wanted, not in a minigame: a short fade, then inside the circle (a spot per name).
6. **Late join.** A player who declined, let the card run out, missed the start, left or was dropped gets the **Join
   card** (ENTER join, BACKSPACE not now) until the first objective is done (the leader's game reports it when the
   job's run starts: `/api/mission/progress`).
7. **On the job**, the crew strip (right) lists each player: In, Away, Down, Dropped, Missed, with their share.

Server (`worker/missions.js`, migration 19): `start { gather: true }` (only then: `watch`, the gather deadline);
`launch { without }`, `wait`, `split`, `invite`, `progress` (leader, mission token), `ping` (members), `accept` (late
join), `status.joinable`, `status.active` (`crewFlow`, `gathering`, `gatherUntil`, `waits`, `firstDone`, `split`,
`shares`, crew with `presence`). Starts without `gather` (the minigame bridge, older clients) work as before: no
gather, no presence rule, no late join.

Code: `src/game/mission-invites.js` (all of the above; `configureInvites` for the checks), `src/ui/InviteHud.jsx`
(one card at a time + the fade), `src/ui/MissionInviteCard.jsx` (`MissionCrewPicker`, `MissionGatherCard`,
`MissionCrewStrip`, plus the original two), `src/game/missions/join.js` (`gatherRoster`, `quickTravelSpot`,
`INVITE_CONSTANTS.maxWaits`), engine calls in `src/game/missions/engine.js`.

Polling: a signed-in player online asks `/api/mission/ping` every 4 s while in a crew, on a job, with a Join card up,
or with another player within 80 m (2 s while gathering); the first ask is a full status. A tab in the background
pings every 30 s while on a crew job (frames stop there).

Not done / limits:
- ~~Players picked from nearby who aren't in the R60 crew can't be revived by the crew (revive signals are crew-only).~~
  Done (A-crewmg): job mates revive on `jobHp` messages (`crew-rescue.js`), see `crew-mg.md`.
- The members' own tracker during the job's run is the minigame's (A-objpolish); before the run it is "Join <leader> at
  <start>". (A-crewmg: during the run the tracker also shows a crew line under the title, `objCrew`.)
- `33-input-handlers.js` and `35c-step-world.js` weren't changed: the existing ENTER / BACKSPACE and frame hooks drive
  every card.

## Inside the run (A-crewmg, Dec 22)

The leader leaving a launched job the crew plays on hands the lead over instead of failing it (`fail { handover }`,
then a member's `/api/mission/lead`), and the run's host moves to the next member: `docs/handoff/crew-mg.md`.
