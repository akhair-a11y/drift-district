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
| `/api/me` | `{ token }` or `Authorization: Bearer` | `{ ok, name, admin }` or `{ ok: false }` |

Rules: usernames 3-16 `[A-Za-z0-9_]`, not case-sensitive, blocklist (`worker/blocklist.js`); passwords 8-128;
PBKDF2-SHA256 100,000 rounds with a 128-bit salt; 5 wrong in 10 minutes lock the name 10 minutes; tokens are 32 random
bytes (hex), only SHA-256 stored, idle sessions expire after 180 days. Admin and banned flags exist in `users` and are
only ever set by hand in the database.

## Where it stands
- 31.1 and 31.2 built on `a/online-31-1`. Next: 31.3 client sign-in screen (`src/game/account.js`,
  `src/ui/AccountPanel.jsx`), 31.4 saves (`worker/saves.js`, `src/game/save.js`), 31.5 secrets sweep.
