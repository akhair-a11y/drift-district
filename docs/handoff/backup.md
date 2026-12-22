# Database Backups (Online plan 40.4)

`worker/backup.js` provides daily JSON database export, checksummed restore, 7-day UTC retention pruning, and an R2-compatible scheduled backup runner.

## Exports

- `BACKUP_FORMAT_VERSION` (`1`) and `BACKUP_RETENTION_DAYS` (`7`).
- `backupKey(ms = Date.now())`: returns `backup/YYYY-MM-DD.json` in UTC.
- `exportDatabase(sql, { now, excludeTables })` *(async)*: uses WebCrypto SHA-256 (`crypto.subtle.digest`) to export all non-system SQLite tables (`sqlite_%` and `_cf_%` excluded) with validated identifiers, `meta.schema_version`, ISO `createdAt`, and `checksum` over `JSON.stringify(tables)`.
- `restoreDatabase(sql, dump, { migrateFn, expectedChecksum })` *(async)*: validates `formatVersion`, `checksum` (both `dump.checksum` and `expectedChecksum` when provided), and every table/column identifier (`/^[A-Za-z_][A-Za-z0-9_]*$/`, rejecting reserved prefixes and prototype keys) **before** running `migrateFn(sql)` or clearing any target rows. Checks target schema presence before modifying rows, then restores every row intact and returns `{ ok, tablesRestored, rowsRestored }` or `{ ok: false, error }`.
- `pruneOldBackups(keys, nowMs = Date.now(), keepDays = BACKUP_RETENTION_DAYS)`: pure helper returning `{ keep, remove }` for keys matching `backup/YYYY-MM-DD.json`, keeping the newest `keepDays` UTC calendar days. Non-matching keys are left untouched.
- `runScheduledBackup(sql, bucket, { now, excludeTables, keepDays })` *(async)*: exports the DB, writes today's backup key via `bucket.put`, lists all `backup/` keys (handling R2 pagination via `truncated`/`cursor`), prunes expired keys via `bucket.delete`, and returns a summary without logging row data or secrets.

## Verification

- `npm run check:backup` (`scripts/check-backup.mjs`) runs against real SQLite (`node:sqlite` + `worker/db.js` `migrate`).
- Covers round-trip export/restore equality, re-export checksum equality, tampered row/checksum refusal, identifier/reserved-name guards, 7-day retention pruning, and paginated mock R2 scheduled runs.

## Remaining Wiring (Blocked on Approval)

- `wrangler.toml` R2 bucket binding and daily cron trigger are **not** added yet: wait for Abdallah's yes before creating the R2 bucket.
- Once approved and created, wire the cron `scheduled()` handler in `worker/index.js` (and an admin-only download/trigger route in `worker/admin.js` / `worker/world.js`) to call `runScheduledBackup` / `exportDatabase`.

## Mounted in the game (A-mountaudit, Dec 22)

Still not scheduled: the daily copy needs an R2 bucket binding and a `[triggers] crons` entry in wrangler.toml (the owner's yes). Admins can download the whole database now through `/api/admin/backup`. Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.
