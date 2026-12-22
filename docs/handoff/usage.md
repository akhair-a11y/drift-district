# Usage Meter (Stage 32.5)

Tracks daily incoming requests/messages and database row writes per UTC day inside the World Durable Object SQLite database so admins can spot approaching Cloudflare free-plan limits (`100,000` requests/day, `100,000` rows written/day) at **80%**.

## Files
- `worker/usage.js`: `USAGE_LIMITS`, `USAGE_MIGRATION`, `utcDayKey`, `UsageMeter`
- `scripts/check-usage.mjs`: headless SQLite verification (`npm run check:usage`)

## Schema (`daily_usage`)
Additive-only table:
```sql
CREATE TABLE IF NOT EXISTS daily_usage (
  day TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  db_writes INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL
);
```
No usernames, session tokens, passwords, hashes, or secrets are ever stored.

## Hooking into `worker/world.js`
1. Append `USAGE_MIGRATION` (from `./usage.js`) to `MIGRATIONS` in `worker/db.js` when ready (until then `UsageMeter` also calls `ensureTable()` idempotently on construction).
2. Construct once in `World`:
   ```js
   import { UsageMeter } from "./usage.js";
   // inside World constructor:
   this.usage = new UsageMeter(this.sql, now);
   ```
3. Increment counters as requests arrive and writes occur:
   ```js
   this.usage.record({ requests: 1 });
   // after SQLite write queries:
   this.usage.record({ dbWrites: rowsWritten });
   ```
   Invalid, negative, non-finite, zero, and sub-1 values are safely ignored without performing a write.
4. Keep `usage.record` lightweight: batch per-request writes into a single `record({ requests: 1, dbWrites })` call when convenient so the meter itself writes at most one row per request.

## Hooking into `worker/admin.js` (Stage 40.3)
Both read methods enforce strict admin access (`actor && actor.admin === true`), returning `{ ok: false, error: "Forbidden", status: 403 }` for non-admins, guests, and `null`.

```js
// e.g. POST /api/admin/usage  { token, day?, days? }
const actor = await this.acc.who(token);
if (!actor || !actor.admin) return json({ ok: false, error: "Forbidden" }, 403);

const status = this.usage.statusFor(actor, b.day);       // default: today (UTC)
if (!status.ok) return json(status, status.status);

const history = this.usage.historyFor(actor, b.days);    // clamped 1..31, default 7
return json({ ok: true, status, history });
```

### Status payload shape
- `ok`: `true`
- `day`: `"YYYY-MM-DD"` (UTC)
- `requests`, `dbWrites`: integer counters
- `updated`: epoch ms of last write, or `null` if no activity that day
- `limits`: `{ requests: 100000, dbWrites: 100000 }`
- `warnRatio`: `0.8`
- `ratios`: `{ requests, dbWrites }`
- `warnings`: array of `{ metric, count, limit, ratio, overLimit, message }` for each metric at `>= 80%` (`>= 80,000`)
- `overLimit`: `true` when either counter exceeds `100,000`

## Mounted in the game (A-mountaudit, Dec 22)

Visible to admins on the admin page (MENU > ONLINE > ADMIN): today's meter (`/api/admin/overview` `usage`) and the last 7 days (`/api/admin/usage` `entries`), mapped by `admin-mount.jsx usageFor`. Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.
