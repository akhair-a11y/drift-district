# Online 37.7 · Mission invites and joining (stub)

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
