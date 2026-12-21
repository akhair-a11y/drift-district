/*
  Online plan stage 40.4: database backups (daily JSON export, 7-day retention, restore check).

  - `exportDatabase(sql, opts)` is async (uses WebCrypto SHA-256) and returns a self-contained JSON-serializable dump:
    { formatVersion: 1, createdAt, schemaVersion, tables: { [name]: { columns, rows } }, checksum }
  - `restoreDatabase(sql, dump, opts)` is async; it verifies formatVersion, checksum (when present or expected),
    and every table/column identifier BEFORE touching the target database.
  - `pruneOldBackups(keys, nowMs, keepDays)` is a pure helper that keeps the newest `keepDays` UTC days.
  - `runScheduledBackup(sql, bucket, opts)` writes today's backup to an R2-compatible bucket and prunes expired keys.
  - No secrets, tokens, passwords, or row contents are ever logged or hardcoded here.
*/

export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_RETENTION_DAYS = 7;

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_PREFIX_RE = /^(sqlite_|_cf_)/i;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const BACKUP_KEY_RE = /^backup\/(\d{4})-(\d{2})-(\d{2})\.json$/;
const DAY_MS = 86_400_000;

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function sha256Hex(text) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

function sameHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function isValidIdent(name) {
  return typeof name === "string" && IDENT_RE.test(name) && !FORBIDDEN_KEYS.has(name);
}

function isSafeTableName(name) {
  return isValidIdent(name) && !RESERVED_PREFIX_RE.test(name);
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function utcDayStart(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function parseBackupKeyDay(key) {
  if (typeof key !== "string") return null;
  const m = BACKUP_KEY_RE.exec(key);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return ms;
}

/**
 * Returns the R2 object key for a UTC calendar day: "backup/YYYY-MM-DD.json".
 */
export function backupKey(ms = Date.now()) {
  if (!Number.isFinite(ms)) throw new TypeError("backupKey expects a finite timestamp in ms");
  const d = new Date(ms);
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `backup/${y}-${m}-${day}.json`;
}

/**
 * Exports all user tables from a Durable Object / node:sqlite `sql` handle into a checksummed JSON dump.
 * Async because the SHA-256 digest uses WebCrypto (`crypto.subtle.digest`).
 */
export async function exportDatabase(sql, { now = () => Date.now(), excludeTables = [] } = {}) {
  const excluded = new Set(excludeTables);
  const rawTables = sql
    .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")
    .toArray()
    .map((r) => r.name);

  let schemaVersion = 0;
  if (rawTables.includes("meta")) {
    const row = sql.exec("SELECT v FROM meta WHERE k = 'schema_version'").toArray()[0];
    schemaVersion = row ? Number(row.v) : 0;
  }

  const tables = Object.create(null);
  for (const name of rawTables) {
    if (excluded.has(name)) continue;
    if (!isSafeTableName(name)) {
      throw new Error(`Refusing to export unsafe table name: ${String(name)}`);
    }
    const cols = sql.exec(`PRAGMA table_info("${name}")`).toArray().map((c) => c.name);
    if (!cols.length) continue;
    for (const col of cols) {
      if (!isValidIdent(col)) {
        throw new Error(`Refusing to export unsafe column name in ${name}: ${String(col)}`);
      }
    }
    const colList = cols.map((c) => `"${c}"`).join(", ");
    const records = sql.exec(`SELECT ${colList} FROM "${name}"`).toArray();
    const rows = records.map((rec) => cols.map((c) => rec[c] ?? null));
    tables[name] = { columns: cols, rows };
  }

  const createdAt = new Date(now()).toISOString();
  const checksum = await sha256Hex(JSON.stringify(tables));

  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt,
    schemaVersion,
    tables,
    checksum,
  };
}

/**
 * Validates and restores a backup dump into `sql`.
 * Checks formatVersion, checksum (dump.checksum and/or expectedChecksum), and all identifiers
 * BEFORE invoking migrateFn or clearing any target rows.
 */
export async function restoreDatabase(sql, dump, { migrateFn, expectedChecksum } = {}) {
  try {
    if (!isPlainObject(dump)) {
      return { ok: false, error: "Invalid backup dump: expected an object." };
    }
    if (dump.formatVersion !== BACKUP_FORMAT_VERSION) {
      return { ok: false, error: `Unsupported backup format version: ${String(dump.formatVersion)}.` };
    }
    if (!isPlainObject(dump.tables)) {
      return { ok: false, error: "Invalid backup dump: missing tables object." };
    }

    const computed = await sha256Hex(JSON.stringify(dump.tables));
    if (expectedChecksum !== undefined && expectedChecksum !== null) {
      if (typeof expectedChecksum !== "string" || !sameHex(computed, expectedChecksum.toLowerCase())) {
        return { ok: false, error: "Backup checksum mismatch (expectedChecksum)." };
      }
    }
    if (dump.checksum !== undefined && dump.checksum !== null) {
      if (typeof dump.checksum !== "string" || !sameHex(computed, dump.checksum.toLowerCase())) {
        return { ok: false, error: "Backup checksum mismatch." };
      }
    }

    const tableNames = Object.keys(dump.tables);
    const validated = [];
    for (const tableName of tableNames) {
      if (!isSafeTableName(tableName)) {
        return { ok: false, error: `Invalid table identifier: ${tableName}.` };
      }
      const entry = dump.tables[tableName];
      if (!isPlainObject(entry) || !Array.isArray(entry.columns) || !Array.isArray(entry.rows)) {
        return { ok: false, error: `Invalid table entry for ${tableName}.` };
      }
      if (entry.columns.length === 0 && entry.rows.length > 0) {
        return { ok: false, error: `Table ${tableName} has rows without column definitions.` };
      }
      const seenCols = new Set();
      for (const col of entry.columns) {
        if (!isValidIdent(col)) {
          return { ok: false, error: `Invalid column identifier in ${tableName}: ${String(col)}.` };
        }
        if (seenCols.has(col)) {
          return { ok: false, error: `Duplicate column identifier in ${tableName}: ${col}.` };
        }
        seenCols.add(col);
      }
      for (let i = 0; i < entry.rows.length; i++) {
        const row = entry.rows[i];
        if (!Array.isArray(row) || row.length !== entry.columns.length) {
          return { ok: false, error: `Invalid row ${i} in ${tableName}: expected ${entry.columns.length} values.` };
        }
      }
      validated.push({ tableName, columns: entry.columns, rows: entry.rows });
    }

    if (typeof migrateFn === "function") {
      migrateFn(sql);
    }

    // Verify target tables and columns exist before clearing any existing rows.
    const existingTables = new Set(
      sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")
        .toArray()
        .map((r) => r.name)
    );
    for (const { tableName, columns } of validated) {
      if (!existingTables.has(tableName)) {
        return { ok: false, error: `Target database is missing table: ${tableName}.` };
      }
      const targetCols = new Set(sql.exec(`PRAGMA table_info("${tableName}")`).toArray().map((c) => c.name));
      for (const col of columns) {
        if (!targetCols.has(col)) {
          return { ok: false, error: `Target table ${tableName} is missing column: ${col}.` };
        }
      }
    }

    // Foreign keys (33.1 wallets/ledger, 33.3 bank_fees): parents go in first and come out last.
    // (A-merge3: the alphabetical order failed once wallets referenced users.)
    const parentsOf = (t) => sql.exec(`PRAGMA foreign_key_list("${t}")`).toArray().map((r) => r.table);
    const byName = new Map(validated.map((v) => [v.tableName, v]));
    const ordered = [];
    const seen = new Set();
    const visit = (t, depth = 0) => {
      if (seen.has(t) || !byName.has(t) || depth > 64) return;
      seen.add(t);
      for (const p of parentsOf(t)) if (p !== t) visit(p, depth + 1);
      ordered.push(byName.get(t));
    };
    for (const { tableName } of validated) visit(tableName);
    for (const { tableName } of [...ordered].reverse()) sql.exec(`DELETE FROM "${tableName}"`);

    let tablesRestored = 0;
    let rowsRestored = 0;
    for (const { tableName, columns, rows } of ordered) {
      if (columns.length > 0 && rows.length > 0) {
        const colList = columns.map((c) => `"${c}"`).join(", ");
        const placeholders = columns.map(() => "?").join(", ");
        const stmt = `INSERT INTO "${tableName}" (${colList}) VALUES (${placeholders})`;
        for (const row of rows) {
          sql.exec(stmt, ...row);
          rowsRestored++;
        }
      }
      tablesRestored++;
    }

    return { ok: true, tablesRestored, rowsRestored };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Pure helper returning `{ keep, remove }` for keys matching `backup/YYYY-MM-DD.json`.
 * Keeps the newest `keepDays` UTC calendar days ending at `nowMs`.
 */
export function pruneOldBackups(keys, nowMs = Date.now(), keepDays = BACKUP_RETENTION_DAYS) {
  const todayMs = utcDayStart(nowMs);
  const days = Math.max(0, Math.floor(keepDays));
  const keep = [];
  const remove = [];

  for (const key of keys) {
    const keyMs = parseBackupKeyDay(key);
    if (keyMs === null) continue;
    const ageDays = Math.floor((todayMs - keyMs) / DAY_MS);
    if (ageDays < days) keep.push(key);
    else remove.push(key);
  }

  keep.sort();
  remove.sort();
  return { keep, remove };
}

/**
 * Exports the database to `bucket` under today's UTC key and deletes backups older than `keepDays`.
 */
export async function runScheduledBackup(
  sql,
  bucket,
  { now = () => Date.now(), excludeTables = [], keepDays = BACKUP_RETENTION_DAYS } = {}
) {
  const ts = now();
  const dump = await exportDatabase(sql, { now: () => ts, excludeTables });
  const key = backupKey(ts);
  const body = JSON.stringify(dump);

  await bucket.put(key, body, { httpMetadata: { contentType: "application/json" } });

  const keys = [];
  let cursor;
  do {
    const page = await bucket.list(cursor ? { prefix: "backup/", cursor } : { prefix: "backup/" });
    for (const obj of page?.objects || []) keys.push(obj.key);
    cursor = page?.truncated ? page.cursor : undefined;
  } while (cursor);

  const { keep, remove } = pruneOldBackups(keys, ts, keepDays);
  for (const oldKey of remove) {
    await bucket.delete(oldKey);
  }

  return {
    ok: true,
    key,
    bytes: enc.encode(body).byteLength,
    checksum: dump.checksum,
    schemaVersion: dump.schemaVersion,
    tables: Object.keys(dump.tables).length,
    kept: keep.length,
    removed: remove,
  };
}
