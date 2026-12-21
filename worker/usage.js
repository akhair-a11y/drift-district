/*
  Online plan stage 32.5: UTC-day usage meter for staying within Cloudflare free-plan limits.

  Tracks aggregate incoming request/message counts and database row writes per UTC day in SQLite.
  Never stores usernames, session tokens, passwords, recovery codes, or any other personal data.
  All read methods (`statusFor`, `historyFor`) are strictly admin-only.

  Additive migration only: `USAGE_MIGRATION` can be appended to `MIGRATIONS` in `worker/db.js`,
  and `ensureTable()` safely creates the table idempotently for standalone use or tests.
*/

export const USAGE_LIMITS = Object.freeze({
  requestsPerDay: 100000,
  dbWritesPerDay: 100000,
  warnRatio: 0.8,
});

export const USAGE_MIGRATION = `CREATE TABLE IF NOT EXISTS daily_usage (
  day TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  db_writes INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL
);`;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function utcDayKey(ms = Date.now()) {
  const t = typeof ms === "number" && Number.isFinite(ms) ? ms : Date.now();
  return new Date(t).toISOString().slice(0, 10);
}

function cleanCount(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

function isAdmin(actor) {
  return Boolean(actor && actor.admin === true);
}

function buildSummary(day, requests, dbWrites, updated) {
  const limits = {
    requests: USAGE_LIMITS.requestsPerDay,
    dbWrites: USAGE_LIMITS.dbWritesPerDay,
  };
  const warnRatio = USAGE_LIMITS.warnRatio;
  const ratios = {
    requests: requests / limits.requests,
    dbWrites: dbWrites / limits.dbWrites,
  };

  const warnings = [];
  const reqWarnAt = Math.ceil(limits.requests * warnRatio);
  const writeWarnAt = Math.ceil(limits.dbWrites * warnRatio);

  if (requests >= reqWarnAt) {
    const overLimit = requests > limits.requests;
    warnings.push({
      metric: "requests",
      count: requests,
      limit: limits.requests,
      ratio: ratios.requests,
      overLimit,
      message: overLimit
        ? `Daily requests exceeded the free limit (${requests}/${limits.requests}).`
        : `Daily requests reached ${Math.floor(ratios.requests * 100)}% of the free limit (${requests}/${limits.requests}).`,
    });
  }

  if (dbWrites >= writeWarnAt) {
    const overLimit = dbWrites > limits.dbWrites;
    warnings.push({
      metric: "dbWrites",
      count: dbWrites,
      limit: limits.dbWrites,
      ratio: ratios.dbWrites,
      overLimit,
      message: overLimit
        ? `Daily database writes exceeded the free limit (${dbWrites}/${limits.dbWrites}).`
        : `Daily database writes reached ${Math.floor(ratios.dbWrites * 100)}% of the free limit (${dbWrites}/${limits.dbWrites}).`,
    });
  }

  return {
    day,
    requests,
    dbWrites,
    updated,
    limits,
    warnRatio,
    ratios,
    warnings,
    overLimit: requests > limits.requests || dbWrites > limits.dbWrites,
  };
}

export class UsageMeter {
  constructor(sql, now = () => Date.now()) {
    this.sql = sql;
    this.now = now;
    this.ensureTable();
  }

  ensureTable() {
    this.sql.exec(USAGE_MIGRATION);
  }

  record({ requests = 0, dbWrites = 0 } = {}) {
    const reqAdd = cleanCount(requests);
    const writeAdd = cleanCount(dbWrites);
    if (reqAdd === 0 && writeAdd === 0) return { recorded: false, day: utcDayKey(this.now()), requests: 0, dbWrites: 0 };

    const nowMs = this.now();
    const day = utcDayKey(nowMs);
    this.sql.exec(
      `INSERT INTO daily_usage (day, requests, db_writes, updated)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(day) DO UPDATE SET
         requests = requests + excluded.requests,
         db_writes = db_writes + excluded.db_writes,
         updated = excluded.updated`,
      day,
      reqAdd,
      writeAdd,
      Math.floor(nowMs)
    );
    return { recorded: true, day, requests: reqAdd, dbWrites: writeAdd };
  }

  statusFor(actor, day = utcDayKey(this.now())) {
    if (!isAdmin(actor)) return { ok: false, error: "Forbidden", status: 403 };
    if (typeof day !== "string" || !DAY_RE.test(day)) return { ok: false, error: "Invalid day", status: 400 };

    const row = this.sql.exec(
      "SELECT day, requests, db_writes, updated FROM daily_usage WHERE day = ?",
      day
    ).toArray()[0];

    const requests = row ? Number(row.requests) : 0;
    const dbWrites = row ? Number(row.db_writes) : 0;
    const updated = row ? Number(row.updated) : null;
    return { ok: true, ...buildSummary(day, requests, dbWrites, updated) };
  }

  historyFor(actor, days = 7) {
    if (!isAdmin(actor)) return { ok: false, error: "Forbidden", status: 403 };

    const parsed = typeof days === "number" && Number.isFinite(days) ? Math.floor(days) : 7;
    const clamped = Math.max(1, Math.min(31, parsed));
    const rows = this.sql.exec(
      "SELECT day, requests, db_writes, updated FROM daily_usage ORDER BY day DESC LIMIT ?",
      clamped
    ).toArray();

    return {
      ok: true,
      days: clamped,
      limits: {
        requests: USAGE_LIMITS.requestsPerDay,
        dbWrites: USAGE_LIMITS.dbWritesPerDay,
      },
      warnRatio: USAGE_LIMITS.warnRatio,
      entries: rows.map((r) => buildSummary(r.day, Number(r.requests), Number(r.db_writes), Number(r.updated))),
    };
  }
}
