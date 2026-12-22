# Admin Account and Page (Online plan 40.3, stub)

Status: standalone `AdminService` (`worker/admin.js`), `AdminPage` (`src/ui/AdminPage.jsx`), and `scripts/check-admin.mjs` are ready. Wiring into `worker/world.js` waits for **32.5** (`worker/usage.js`) and **33.1** (`worker/money.js`) to merge.

## Security model
- The admin flag lives ONLY in `users.admin` in SQLite. Never hardcode any admin username, password, token, or personal detail in code, tests, docs, or wrangler config.
- Every route in `AdminService.handle(path, body, token)` checks `actor && actor.admin === true` via injected `who(token)` before touching any table or hook, returning `{ ok: false, error: "Forbidden", status: 403 }` for missing, malformed, guest, or non-admin tokens.
- `AdminPage` renders an `"Access denied"` card (`data-admin-denied="1"`) with zero admin controls when `!account || account.admin !== true`.
- `admin_log` records moderation, money, password-reset, and save-reset actions without ever storing plaintext passwords, salts, hashes, session tokens, or recovery codes.

## Wiring into `worker/world.js` (after 32.5 and 33.1)
1. Import `AdminService` from `./admin.js` (and `ADMIN_ROUTES` if helpful).
2. Construct once in `World`'s constructor (after `migrate(this.sql)` and `this.acc = new Accounts(this.sql, now)`):
   ```js
   this.admin = new AdminService(this.sql, {
     who: (token) => this.acc.who(token),
     now,
     money: {
       adjust: ({ userId, name, amount, balance, reason, actor }) =>
         this.money.adminAdjust({ userId, name, amount, balance, reason, actor }),
       ledger: ({ userId, name, limit }) =>
         this.money.listLedger({ userId, name, limit }),
     },
     usage: {
       todayFor: (actor) => this.usage.todayFor(actor),
       historyFor: (actor, days) => this.usage.historyFor(actor, days),
     },
     kick: (name, reason) => this.kickPlayer?.(name, reason) ?? false,
   });
   ```
   Until `32.5` or `33.1` is present, omit `money` or `usage`: `/api/admin/money` returns `501`, `/api/admin/ledger` returns an empty list with `wired: false`, and `/api/admin/usage` returns an empty `days` array with `wired: false`.
3. Route any `/api/admin/*` POST request in `World.fetch(req)`:
   ```js
   if (url.pathname.startsWith("/api/admin/")) {
     const res = await this.admin.handle(url.pathname, b, token);
     return json(res, res.status || (res.ok ? 200 : 400));
   }
   ```
4. Pass `onAction: (route, body) => apiPost(route, { token, ...body })` and loaded `overview`, `usage`, and `ledger` props into `<AdminPage />` when an admin opens the page.

## Routes
- `POST /api/admin/overview` — counts, player list (non-secret columns only), ban list, usage snapshot, recent `admin_log` rows.
- `POST /api/admin/money` — `{ name, amount, balance, reason }` -> validates non-zero integer amount, delegates to `money.adjust`, logs audit row.
- `POST /api/admin/ban` — `{ name, banned, reason }` -> refuses banning admins, updates `users.banned`, deletes sessions and calls `kick` on ban, logs audit row.
- `POST /api/admin/kick` — `{ name, reason }` -> calls `kick`, logs audit row.
- `POST /api/admin/reset-password` — `{ name }` -> replaces `rc_salt`/`rc_hash` with a fresh PBKDF2-SHA256 (100,000 rounds) hash, deletes sessions and `login_fails`, logs audit row, returns `{ ok: true, name, recovery }` ONCE.
- `POST /api/admin/ledger` — `{ name?, limit? }` -> delegates to `money.ledger` (or empty list when stubbed).
- `POST /api/admin/usage` — `{ days? }` -> delegates to `usage.historyFor(actor, days)`.
- `POST /api/admin/reset-player` — `{ name, confirm }` -> requires `confirm === target.name`, clears `saves` row for that user (keeps `users` row), logs audit row.

## Verification
- `npm run check:admin` (`scripts/check-admin.mjs`)
- `npm run check:uistyle`

## Mounted in the game (A-mountaudit, Dec 22)

MENU > ONLINE shows an ADMIN row (`OnlinePanel.jsx` `AdminRow`) only when `account.admin` (the database flag via `/api/me`). It lazy-loads `src/ui/admin-mount.jsx`, which mounts `AdminPage` with the overview, the 7-day usage history and the ledger, all through `/api/admin/*`; `money={false}` hides the money form (the World answers `/api/admin/money` with 501). An admin who signs in on the sign-in screen sees the row after the next page load. Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.
