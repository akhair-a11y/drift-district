# Stage 32: One persistent world (5 parts)

Goal (PLAN.md, Key design decisions 1-2, "Can Cloudflare handle it", "Resuming when you join"): press Play and you
are in `world:main` with whoever is online; up to 8 per live copy, a 9th goes to copy 2 that shares the same save;
the world feels continuous without running all night; the message diet keeps us on the free plan.

## 32.1 Join world:main with no room code
- Depends on: 31.3.
- Files: `worker/index.js` (routing), the `Room` class in `worker/index.js` or a new `worker/live-copy.js`,
  `src/game/23-online.js`, `src/ui/OnlinePanel.jsx`, `scripts/check-worldjoin.mjs`.
- Build: Play (signed in) joins live copy 1 of `world:main`; 8 players per copy; the 9th opens copy 2 (same save,
  accounts, economy). Private rooms with codes stay available for testing. Guests join the same live copies.
- Checks: `check:worldjoin` (two clients join with no code and see each other; a 9th lands in copy 2; a private room
  still works); every existing online check still passes.

## 32.2 World clock and weather from the wall clock
- Depends on: 32.1. Beside: 32.3, 32.4.
- Files: `src/game/03-time-weather.js`, `worker/world.js` (a `world_state` row), `scripts/check-worldclock.mjs`.
- Build: time of day and weather worked out from real time when the first player arrives, so every player and every
  rejoin sees the same sky; nothing simulates while nobody is online.
- Checks: `check:worldclock` (two clients agree; leaving and rejoining an hour later moves the clock an hour).

- Built (folded in by A-merge3, a/batch-online-3): `worldClockAt` / `syncFromWallClock` in `src/game/03-time-weather.js` (960 s game day from 2026-01-01 UTC, two showers per day), gate `check:worldclock`. Not wired yet: nothing calls `syncFromWallClock`, so every sky (guest, host, room) is unchanged; the hook goes where a player joins `world:main` (32.1). Notes `docs/handoff/world-clock.md`.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): the world hello (`23-online.js` `worldSkyFromClock`) sets the time of day and rain from the wall clock when you are the first player in a copy; guests keep following the host.

## 32.3 Rejoin rules
- Depends on: 31.4, 32.1. Beside: 32.2.
- Files: `src/game/resume.js`, `worker/saves.js`, `scripts/check-resume.mjs`.
- Build: back within 30 minutes, outdoors, no stars, not mid-mission: spawn where you were, on foot. Otherwise spawn at
  home (the starter motel until stage 34 adds homes). Logging out with stars counts as an arrest unless inside your
  home. A mission in progress is held 2 minutes after a disconnect, then fails with no payout. A registered car you
  were driving goes home (hook for stage 35).
- Checks: `check:resume` (each rule above).

- Built (A-online, Dec 21): `src/game/resume.js` (`decideSpawn` pure, `applySpawn` moves you; hooks for homes 34,
  safe places, missions 37 and cars 35), called by `save.js` after a load with the server's clock from `/api/load`.
  An arrest on return runs the normal busted flow. Gate `check:resume`.

## 32.4 Message diet
- Depends on: 32.1. Beside: 32.2, 32.3.
- Files: `src/game/31-online-sync.js`, `src/game/23-online.js`, `scripts/check-netdiet.mjs`.
- Build: player state at 10 Hz instead of 12; skip sends when nothing moved (parked, in menus, inside interiors);
  keep the host's world state rate. Required by the owner's free-plan answer.
- Checks: `check:netdiet` (messages per minute standing still and driving, against limits); `check:nettime`,
  `check:mmpeers`, `check:peercar`, `check:copnet` still pass.

- Built (A-diet, Dec 21): `31-online-sync.js` `DIET` / `dietGate`: state at 10 Hz, a tick skipped when nothing moved
  and nothing changed since the last one sent, keep-alive every 1 s (0.5 s in a crew, a ride, a race, a minigame or a
  match); shots, booms, rockets, grenades and the look always go; the receiver and the host's 8 Hz world are unchanged.
  Measured: idle (standing, menus, parked, interiors) 720 -> 60 a minute, walking and driving 720 -> 600, a mixed
  third each 720 -> 420 (42% less). Gate `check:netdiet`; notes in `docs/handoff/online.md` ("32.4 message diet").

## 32.5 Usage meter
- Depends on: 32.1.
- Files: `worker/usage.js`, `worker/world.js` (counters table), a small admin view (the admin page itself is 40.3),
  `scripts/check-usage.mjs`.
- Build: the world server counts incoming messages and database writes per UTC day and warns at 80% of the free
  limits (100,000 requests, 100,000 rows written). Shown to admin accounts only.
- Checks: `check:usage` (counts add up; the warning trips at 80%; non-admins can't read it).

- Built (folded in by A-merge3, a/batch-online-3): `worker/usage.js` `UsageMeter`, migration 4 `daily_usage`; `worker/world.js` counts every `/api` request and the rows it writes (Cloudflare's `rowsWritten`, wrapped storage) and reads it to admins only through `/api/admin/usage` and `/api/admin/overview`. Gates `check:usage`, `check:worldwire`. Live server-side once merged; nothing new on screen (the admin page isn't mounted yet). Notes `docs/handoff/usage.md`.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): the meter shows on the admin page (40.3: MENU > ONLINE > ADMIN, database flag only): today and the last 7 days.
