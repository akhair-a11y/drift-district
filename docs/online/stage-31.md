# Stage 31: Accounts and saving (5 parts)

Goal (PLAN.md, "Accounts, sign-in and resuming"): username and password accounts, the save on the server, guest play
unchanged. Old localStorage saves are **not** imported (Decisions, PLAN.md). Stage gate: `check:accounts`.

## 31.1 Server database and modules
- Depends on: nothing. Beside: 31.3 can start once 31.2's API shape is written down here.
- Files: `worker/index.js` (routing only), `worker/world.js` (new `World` Durable Object, SQLite storage, name
  `world:main`), `worker/db.js` (schema and numbered migrations), `wrangler.toml` (binding `WORLD`, migration `v3`
  `new_sqlite_classes = ["World"]`), `scripts/worker-harness.mjs` (runs the worker code in Node with `node:sqlite`
  standing in for the Durable Object storage), `scripts/check-worlddb.mjs`.
- Build: a `World` object that owns the database; tables `users`, `sessions`, `saves`, `meta(schema_version)`;
  migrations that only ever add (never drop data); `/api/*` routes forwarded from `worker/index.js` to `World`.
  Existing `Room` and `Lobby` objects keep working untouched.
- Checks: `check:worlddb` (fresh database migrates to the latest version; running migrations twice changes nothing;
  an old version with rows migrates without losing them).

- Built (A-online, Dec 21): as planned. The API answers are listed in `docs/handoff/online.md`.

## 31.2 Accounts API
- Depends on: 31.1.
- Files: `worker/accounts.js`, `worker/blocklist.js`, `scripts/check-accounts.mjs`.
- Build: sign-up, sign-in, sign-out, recovery-code reset. Username 3-16 letters/digits/underscore, unique, not
  case-sensitive, short slur blocklist. Password 8+ characters. Store only a salted PBKDF2 hash (WebCrypto, 100,000
  rounds). 5 wrong passwords in 10 minutes lock that username for 10 minutes. Success returns a random session token;
  sign-up also returns a one-time recovery code (stored hashed). Responses never contain the password, hash or salt.
- Checks: `check:accounts` (create, duplicate name in other case refused, bad names refused, wrong password,
  lockout and unlock, token reuse after sign-out refused, recovery code works once, no hash in any response).

- Built (A-online, Dec 21): as planned, plus a 180-day idle expiry on sessions and the same answer for a missing
  user and a wrong password. API: `docs/handoff/online.md`.

## 31.3 Sign-in screen and session on the client
- Depends on: 31.2 (API). Beside: 31.4.
- Files: `src/game/account.js` (client calls, token in localStorage key `dd_session`), `src/ui/AccountPanel.jsx`
  (Sign in, Create account, Play as guest, recovery code shown once with "write this down", "Don't reuse a password
  from another site"), small hook in `src/DriftDistrict.jsx` (title screen) and a Sign out item in
  `src/ui/SettingsMenu.jsx`, `scripts/check-signin.mjs`.
- Build: next visit skips sign-in when the token is valid; Sign out clears it; the username becomes the in-game name;
  guest play starts the game exactly as today.
- Checks: `check:signin` (headless: create, reload signed in, sign out, guest path unchanged: free gunshop, cheats,
  nothing sent to the save API).

- Built (A-signin, Dec 21): `src/game/account.js` (client; `dd_session` holds `{ token, name }` only),
  `src/ui/AccountPanel.jsx` (Sign in / Create account / Forgot password / recovery code shown once / Play as guest,
  and the account chip), a small hook in `src/DriftDistrict.jsx`. Sign out sits on the account chip (top centre,
  shown before play and while paused) instead of `SettingsMenu.jsx`, which another worker had claimed. Create account
  and reset ask for the password twice. An unreachable API (no worker under `npm run dev`, an outage, a 6 s timeout)
  shows "Sign-in is offline, play as guest." and keeps a saved token for next time. No game module reads the account
  yet, so guest play is today's game unchanged. Gate `check:signin`.

## 31.4 Save and load the player
- Depends on: 31.2. Beside: 31.3.
- Files: `worker/saves.js`, `src/game/save.js`, `scripts/check-save.mjs`.
- Build: per account, save last position, health, armour, weapons carried and wanted level every 30 s and on
  disconnect; look (Style Studio), settings and controls when changed. Load on sign-in. Control settings from the old
  localStorage carry over once (nothing else). Guests save nothing to the server.
- Checks: `check:save` (save, new session loads the same values; a save from a stale token is refused; guest makes
  no save calls; payload size stays small).

- Built (A-online, Dec 21): as planned. Position and wanted level are stored and left for 32.3 to apply (where you
  spawn). Sign-out saves first. Details: `docs/handoff/online.md`.

## 31.5 Security sweep and stage gate
- Depends on: 31.2-31.4.
- Files: `scripts/check-secrets.mjs`, `scripts/check-accounts.mjs` (stage gate pulls the parts together),
  `docs/online/stage-31.md` notes.
- Build: a check that greps the repo for keys, tokens and hashes and fails on any; confirm no password or hash ever
  reaches the browser (scan every API response in the harness).
- Checks: `check:secrets`, `check:accounts` as the stage gate.
- Built (A-online, Dec 21): `check:secrets` scans every tracked file for private keys, cloud/API tokens, tracked env
  files and literal secrets; the no-hash/no-password checks on every API answer live in `check:accounts` and
  `check:save`. Stage 31 gate: `check:worlddb`, `check:accounts`, `check:signin`, `check:save`, `check:secrets`.
