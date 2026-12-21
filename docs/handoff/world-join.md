# Online 32.1: Join `world:main` with no room code (G-32-1)

## What this built
- **`worker/live-copy.js`**: live copy router for `world:main`. Deterministic room codes `WORLD1`, `WORLD2`, ... (up to 50 copies, 8 players each). `joinWorldCopy(req, env)` forwards `/ws/WORLD` to `WORLD1`, retrying the next copy whenever `Room.fetch` returns HTTP `409` (`x-dd-world-overflow: 1`).
- **`worker/index.js`**:
  - Routes `/ws/WORLD` (case-insensitive) through `joinWorldCopy(req, env)`.
  - `Room.fetch` checks the cap synchronously before accepting a WebSocket when `x-dd-world-overflow` is set and returns `409`, so concurrent 8th/9th joins never overfill a copy or rely on a stale lobby count.
  - World copies (`WORLD1`..`WORLD999`) stay unlisted in `/lobby`, ignore `{ t: "pub" }`, skip lobby updates, and skip the 5-minute heartbeat alarm.
  - `hello` includes `world: "world:main"`, `copy`, and `room` for world copies. Existing private/public room codes are untouched.
- **`src/game/23-online.js` & `src/game/22-game-api.js`**:
  - Shared `openNetSocket()` helper plus `netJoinWorld(name)` (exposed on `ui.gameApi.current.netJoinWorld`). Connects to `/ws/WORLD?name=<name>` without mutating `?room=` in the URL.
  - Tracks `net.world` and `net.copy`, sends them in `netUI()`, clears them on `netLeave()`, ignores `netSetPub()` inside `world:main`, and flashes `WORLD · COPY N`.
- **`src/ui/OnlinePanel.jsx`**:
  - Adds a **SHARED WORLD** section with a primary **JOIN WORLD** button (`data-join-world="1"`). Keeps private/public rooms and open rooms list below for testing.
  - When inside `world:main`, shows `WORLD · COPY N` (`data-world-copy`), hides invite link/public toggle, and labels the exit button **LEAVE WORLD**.
- **Gate**: `scripts/check-worldjoin.mjs` (`npm run check:worldjoin`, added to `check:all`).

## Design notes / follow-ups
- Auto-joining `world:main` on pressing Play from the title screen (`src/DriftDistrict.jsx`) was intentionally kept behind the explicit `JOIN WORLD` button for now, because static previews, `npm run dev` without a Worker, and headless checks don't run a WebSocket server (opening a WS automatically would flash `DISCONNECTED` on start). When 32.3 / 32.4 wire up world persistence and graceful offline handling, `DriftDistrict.jsx` can call `gameApi.current.netJoinWorld(playerName)` when `acct.state === "signed"` (or `"guest"` with server present).
- What's left after merge: mark 32.1 done in `docs/ROADMAP.md`, `BOARD.md`, `docs/online/stage-32.md`, `ARCHITECTURE.md`; note that 32.2, 32.4, 32.5 become **startable now**!
