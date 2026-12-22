# World clock & weather from the wall clock (Online plan 32.2)

Status: client helpers and headless check implemented on branch `g/32-2`. `worker/world.js` and `worker/db.js` were left untouched (shared files).

## Formula (`src/game/03-time-weather.js`)

Exports added (all existing exports and offline/host/guest clock logic remain unchanged):

- `WORLD_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0)`
- `WORLD_DAY_SECONDS = 24 * 40` (`960` real seconds per 24-hour game day, matching normal time flow: 1 game hour every 40 real seconds)
- `worldClockAt(ms = Date.now(), epochMs = WORLD_EPOCH_MS, daySeconds = WORLD_DAY_SECONDS)` -> `{ tod, rain, dayIndex, phase }`
  - `totalDays = (ms - epochMs) / 1000 / daySeconds`
  - `dayIndex = Math.floor(totalDays)`
  - `phase = totalDays - dayIndex` (clamped strictly to `[0, 1)` if IEEE-754 subtraction rounds up to `1`)
  - `tod = phase * 24` (strictly in `[0, 24)`)
  - `rain`: two deterministic, non-overlapping smooth showers per game day (one per half-day, `halfTotal = totalDays * 2`). Each half-day hashes `halfIndex` with a pure 32-bit integer mixer (`weatherHash`) to choose:
    - `dur = 0.12 + h2 * 0.06` (12%-18% of the half-day, averaging **15%** rain overall; ~58-86 real seconds per shower at normal flow)
    - `start = 0.04 + h1 * (0.92 - dur)` (always leaves clear margin around half-day boundaries so every half-day and every 24-hour window contains both clear and rain periods)
    - `rain = halfPhase >= start && halfPhase < start + dur`
- `syncFromWallClock(ms = Date.now(), epochMs = WORLD_EPOCH_MS, daySeconds = WORLD_DAY_SECONDS)`
  - Calls `worldClockAt`, sets `tod`, `rainOn`, `wet` (`1` if raining, `0` otherwise), and resets `envBakeT = 0` so reflections update immediately on next frame.
  - Returns the `{ tod, rain, dayIndex, phase }` snapshot.

Works in plain Node with zero browser globals.

## Optional `world_state` row hook for `worker/world.js`

Nothing needs to simulate while no players are online. When `world:main` wants server-authoritative clock overrides later (e.g., changing day speed or re-anchoring the epoch for events), add a single-row `world_state` table via `worker/db.js`:

```sql
CREATE TABLE IF NOT EXISTS world_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  epoch_ms INTEGER NOT NULL,
  day_seconds INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
```

- Seed row `id = 1` with `epoch_ms = WORLD_EPOCH_MS` and `day_seconds = WORLD_DAY_SECONDS` (960).
- Return `{ epochMs, daySeconds, serverNowMs }` from a `/api/world-clock` (or session-join) response in `worker/world.js`.
- On join, clients pass those values directly into `syncFromWallClock(serverNowMs, epochMs, daySeconds)` so everyone and every rejoin sees the exact same sky.

## Verification

- `npm run check:worldclock` — tests determinism across two clients, `40 s` / `1 min` / `1 h` progression and midnight wrap, custom `daySeconds`, per-day clear + rain coverage (~15% avg), `syncFromWallClock`, and zero browser globals.
- `npm run check:nettime` — confirms existing host/guest/offline clock synchronization is unaffected.

## Mounted in the game (A-mountaudit, Dec 22)

`src/game/23-online.js`: on the world hello, the first player into a `world:main` copy (no peers) calls `worldSkyFromClock()` (`syncFromWallClock` + `bumpTodEpoch`), so the copy starts at the wall-clock hour and rain; guests follow the host as before. Rooms with a code are unchanged. Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.
