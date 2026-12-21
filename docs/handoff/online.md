# Drift District Online: server side (A-online, from Dec 21 2026)

The plan: `docs/online/PLAN.md`; parts: `docs/online/stage-3X.md`. This note is how the server works now and where
the work stands. Update it with every merge.

## How it fits
- `worker/index.js` routes `/api/*` to one Durable Object, `World` named `world:main` (`worker/world.js`). Rooms
  (`/ws/<code>`) and the lobby are unchanged.
- `World` owns the SQLite database. `worker/db.js` holds the numbered migrations (add-only; `meta.schema_version`).
  Append a migration to change the schema; never edit a shipped one.
- One module per system, one `case` block per route in `world.js`: `accounts.js` (31.2). Next: `saves.js` (31.4),
  `money.js` (33.1), and so on.
- Headless: `scripts/worker-harness.mjs` runs the real worker and `World` in Node with `node:sqlite` standing in for
  the Durable Object's `ctx.storage.sql`, and a movable clock. Gates: `check:worlddb`, `check:accounts`.
- `wrangler.toml`: binding `WORLD` (class `World`), migration `v3` (`new_sqlite_classes = ["World"]`).

## API (POST, JSON)
| Route | Body | Answer |
| --- | --- | --- |
| `/api/signup` | `{ name, password }` | `{ ok, token, name, recovery }` (recovery code shown once) |
| `/api/signin` | `{ name, password }` | `{ ok, token, name }` or `{ ok: false, error, locked? }` (`locked` = seconds) |
| `/api/signout` | `{ token }` | `{ ok }` |
| `/api/recover` | `{ name, code, password }` | `{ ok, token, name, recovery }` (new password, new code, old sessions out) |
| `/api/save` | `{ token, data, final? }` | `{ ok, at }`, `{ ok: false, wait }` within 5 s (a final save always goes), 401 signed out |
| `/api/load` | `{ token }` | `{ ok, save }` (`null` for a new account) |
| `/api/me` | `{ token }` or `Authorization: Bearer` | `{ ok, name, admin }` or `{ ok: false }` |
| `/api/wallet` | `{ token }` | `{ ok, cash, bank }` (33.3; the bank fee is settled first) |
| `/api/bank` | `{ token, type: "deposit" \| "withdraw", amount }` | `{ ok, cash, bank }` or `{ ok: false, error }` (own money only) |
| `/api/admin/overview`, `ban`, `kick`, `reset-password`, `ledger`, `usage`, `reset-player` | `{ token, ... }` | admins only (`users.admin`), else 403 (40.3, `worker/admin.js`) |
| `/api/admin/money` | | 501: not wired on purpose (no money from a browser) |
| `/api/admin/backup` | `{ token }` | admins only: the database as checksummed JSON, a download (40.4; no sessions) |

Rules: usernames 3-16 `[A-Za-z0-9_]`, not case-sensitive, blocklist (`worker/blocklist.js`); passwords 8-128;
PBKDF2-SHA256 100,000 rounds with a 128-bit salt; 5 wrong in 10 minutes lock the name 10 minutes; tokens are 32 random
bytes (hex), only SHA-256 stored, idle sessions expire after 180 days. Admin and banned flags exist in `users` and are
only ever set by hand in the database.

## Where it stands
- 31.1 and 31.2 built on `a/online-31-1`.
- 31.3 built on `a/online-31-3` (client side):
  - `src/game/account.js`: `account` (`state` loading/none/signed/guest/offline, `name`, `guest`, `admin`),
    `loadSession()`, `signUp`, `signIn`, `recover`, `signOut`, `playAsGuest`, `showSignIn`, `onAccount(fn)`,
    `sessionToken()` (for 31.4), `nameFor()`, `configure({ fetch, storage })` (the check injects the in-Node World).
    localStorage `dd_session` = `{ token, name }` only; passwords are never stored or logged.
  - On load `loadSession()` posts `/api/me` (with the saved token, or empty to see if the API is there). Valid token:
    signed in, no sign-in screen. Dead token: cleared, sign-in screen. API unreachable (fetch error, non-JSON answer
    such as the Vite dev page, 6 s timeout): state `offline`, the panel says "Sign-in is offline, play as guest." and
    the saved token is kept. Picking guest makes no more API calls.
  - `src/ui/AccountPanel.jsx`: the sign-in screen (z 35, above touch controls, after the loading screen) and the
    account chip (top centre, before play and while paused: name + Sign out, or Guest + Sign in). Keys typed in the
    panel stop there (the game listens on `window`).
  - Name: `DriftDistrict.jsx` subscribes with `onAccount` and sets `playerName` to the username (`nameFor`), which the
    Online tab and invite box already pass to `netJoin`; while signed in the name can't be edited. Sign out gives a
    fresh `PlayerNN`.
- Next: 31.4 saves (`worker/saves.js`, `src/game/save.js`; use `sessionToken()` and `onAccount`), 31.5 secrets sweep.
- 31.4 saves (A-online): `worker/saves.js` cleans every save (clamps numbers, drops unknown keys such as money, checks
  weapon ids, drops a look or cfg over 4 KB) and keeps one row per account. `src/game/save.js` loads on sign-in and
  applies health, armour, weapons, settings (merged) and look (through `ui.setLook`, exposed by the shell); saves every
  30 s when something changed, on page hide/close (sendBeacon, final) and before sign-out (`beforeSignOut` hook in
  `account.js`). Position, mode, wanted level and `out` are stored for 32.3 (where you spawn); they aren't applied yet.
  Guests make no save call. Gate `check:save`.
- 32.3 rejoin rules (A-online): `src/game/resume.js`. `resumeHooks` (homeSpawn, inSafePlace, missionHold, carHome) are
  where stages 34, 35 and 37 plug in. `/api/load` also returns `now` (server clock). Gate `check:resume`.
- 33.1 money (C-money's branch, taken over by A): `worker/money.js` `wallets(storage)`; migration 3 (wallets, ledger)
  after 34.1's migration 2. `world.js` builds `this.wallet` and passes `moneyFor(...)` to the homes code, so buying a
  home now pays from the wallet (reasons "home", "sale", "refund" in the ledger). A new account opens with $1,000 on
  first access. No money route faces the browser yet (33.2 adds the HUD and balances).
- 32.1 (Antigravity's branch, taken over by A): join `world:main` live copies with no room code (`worker/live-copy.js`),
  gate `check:worldjoin`; notes `docs/handoff/world-join.md`.
- Third batch (A-merge3, `a/batch-online-3`): migrations now 1 saves, 2 homes, 3 wallets, 4 `daily_usage`, 5
  `bank_fees`, 6 `admin_log`. `world.js` wraps `ctx.storage` once (`countingStorage`) so the usage meter sees every
  row written. Gate for the wiring: `check:worldwire`.
  - 32.2 world clock: helpers only (`syncFromWallClock`); not called yet, every sky unchanged.
  - 32.5 usage meter: live on the server (counts each `/api` request and its rows); admins read it.
  - 33.3 bank: `/api/wallet`, `/api/bank` and the daily fee live on the server; no ATM in the world or screen yet.
  - 33.6 menu and HUD, 34.3 laptop, 34.5 vault screen, 37.6 job menu, 37.7 invite card, 40.3 admin page: built,
    not mounted (hidden) until their server pieces (33.2, 34.3 server, 37.1) are live.
  - 34.2 private interiors, 35.1 car values, 37.8 crew rules, 41.6 guards, 41.7 sea chain: pure modules, not wired.
  - 40.3 admin routes live (admin flag only; money route 501; kick has no live hook yet). 40.4: admin JSON backup
    live; daily R2 copy waits for the owner's yes on an R2 binding in `wrangler.toml`.
  - 41.2-41.5 islands: placed at sea.md's spots in their files, not built into the world yet (no import, no
    `SEA_BED`); build them lazily when a player comes near.

## 32.4 message diet (A-diet, Dec 21 2026)
The owner's free-plan answer: "Send player state at 10 Hz instead of 12 and skip messages when nothing moved (parked, in
menus, inside interiors). This alone saves roughly a third." All in `src/game/31-online-sync.js` (`DIET`, `dietGate`,
`dietStats`, `resetDiet`); `sendState(gate)` in `23-online.js` builds the state as before and asks the gate whether to
send it (called with no gate, as tests and `driver-swap.js` do, it always sends).
- Rate: my state (`"s"`) goes out at `DIET.hz` = 10 Hz (was 12). The look refresh in it stays every 2 s.
- Skip rule: a tick is skipped only when the new state is the same as the last one sent (every field, numbers to 0.015,
  the look left out) and both have no movement (on-foot speed, move vector, car velocity all under 0.05 m/s; not in the
  air, tumbling or mid-attack; treading water bobs, so it still sends). Shots, explosions, rockets, grenades in the air
  and the look are never held back; a new peer in the room (or a rejoin) gets my state at once.
- Keep-alive: `DIET.keep` = 1 s while idle. `DIET.close` = 0.5 s while anything checks a friend's state freshness:
  in a crew (`crew-rescue.js` wants < 1.2 s, `driver-swap.js` and `getaway.js` < 1.5 s), riding with someone or
  carrying a rider, in a race, a minigame or a wrestling match. Peers never time anyone out: leaving is the server's
  `"leave"` on the socket closing, unchanged.
- Receiver: unchanged. A friend's last state is extrapolated for `DIET.predict` = 0.2 s (two packets at 10 Hz); an
  idle friend's last state has no speed, so they stay put between keep-alives. 0.25 s measured no smoother.
- Unchanged: events (`"e"`), direct messages (`"d"`, crew health included), the race grid, and the host's world
  snapshot (`"w"`, 8 Hz, already skipped when the socket is backed up; traffic moves all the time, so idle-skipping
  it would save nothing).
- Measured (`check:netdiet`, headless, real game code, per player): standing still, a menu open, parked, inside an
  interior 720 -> 60 a minute (92% less); walking and driving 720 -> 600 (17% less); in a crew standing still 120;
  a third each of standing, walking and driving 720 -> 420 (42% less). Friends' cars and bodies at 10 Hz with idle gaps
  and 40-140 ms delay: worst frame jump past their real motion 0.08 m (12 Hz: 0.06-0.08), lag 2.18 m at 18 m/s
  (12 Hz: 2.21), no drift while parked.
- Gate `check:netdiet` (also replays the 12 Hz way for the "before" numbers: `DIET.on = false`, `DIET.hz = 12`).
- 37.1 missions (A-missions, `a/online-37-1`): `worker/missions.js`, migration 7, `/api/mission/start|accept|finish|
  fail|status` (signed in; the server reserves, checks and pays once per crew member through the wallets). Test jobs
  only on a dev world (`env.DEV_MISSIONS = "1"`). Client engine `src/game/missions/engine.js`, not mounted yet. Gate
  `check:missions`; notes `docs/handoff/missions.md`.
