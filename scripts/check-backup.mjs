// check:backup (online plan 40.4): daily database backups export, verify, restore, and prune cleanly.
//  - exportDatabase produces a versioned, SHA-256 checksummed JSON dump of all user tables;
//  - restoreDatabase restores every table and row identically into a fresh database;
//  - tampered dumps, wrong versions, mismatched expectedChecksum, and unsafe identifiers are refused without wiping data;
//  - pruneOldBackups keeps the newest 7 UTC days and flags days 8+ for removal;
//  - runScheduledBackup writes today's backup to an R2-compatible bucket and prunes expired keys.
// Exit code 1 on any failure.   npm run check:backup
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { fakeSql } from "./worker-harness.mjs";
import { migrate, schemaVersion } from "../worker/db.js";
import {
  BACKUP_FORMAT_VERSION,
  BACKUP_RETENTION_DAYS,
  backupKey,
  exportDatabase,
  restoreDatabase,
  pruneOldBackups,
  runScheduledBackup,
} from "../worker/backup.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const assert = (cond, msg) => (cond ? ok(msg) : fail(msg));

// 1. Constants & backupKey formatting
assert(BACKUP_FORMAT_VERSION === 1, "BACKUP_FORMAT_VERSION is 1");
assert(BACKUP_RETENTION_DAYS === 7, "BACKUP_RETENTION_DAYS is 7");

const nowMs = Date.UTC(2026, 11, 21, 23, 59, 59); // 2026-12-21T23:59:59.000Z
assert(backupKey(nowMs) === "backup/2026-12-21.json", "backupKey formats UTC date correctly");
assert(backupKey(Date.UTC(2026, 0, 5, 0, 0, 0)) === "backup/2026-01-05.json", "backupKey zero-pads month and day");

// 2. Populate source DB with runtime-generated sample rows (no hardcoded secrets)
const randHex = (bytes) => randomBytes(bytes).toString("hex");
const srcDb = new DatabaseSync(":memory:");
const srcSql = fakeSql(srcDb);
migrate(srcSql);

srcSql.exec(
  "INSERT INTO users (name, name_key, pw_salt, pw_hash, rc_salt, rc_hash, admin, banned, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  "Alex", "alex", randHex(8), randHex(16), randHex(8), randHex(16), 0, 0, nowMs - 86_400_000
);
srcSql.exec(
  "INSERT INTO users (name, name_key, pw_salt, pw_hash, rc_salt, rc_hash, admin, banned, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  "Sam", "sam", randHex(8), randHex(16), randHex(8), randHex(16), 1, 0, nowMs - 3_600_000
);
srcSql.exec(
  "INSERT INTO sessions (token_hash, user_id, created, seen) VALUES (?, ?, ?, ?)",
  randHex(16), 1, nowMs - 10_000, nowMs - 1_000
);
srcSql.exec(
  "INSERT INTO sessions (token_hash, user_id, created, seen) VALUES (?, ?, ?, ?)",
  randHex(16), 2, nowMs - 5_000, nowMs - 500
);
srcSql.exec(
  "INSERT INTO login_fails (name_key, at) VALUES (?, ?)",
  "alex", nowMs - 2_000
);
srcSql.exec(
  "INSERT INTO saves (user_id, data, updated) VALUES (?, ?, ?)",
  1, JSON.stringify({ cash: 12500, garage: ["coupe"] }), nowMs - 1_500
);
srcSql.exec(
  "INSERT INTO saves (user_id, data, updated) VALUES (?, ?, ?)",
  2, JSON.stringify({ cash: 48000, garage: ["sedan", "suv"] }), nowMs - 800
);
srcSql.exec(
  "INSERT INTO meta (k, v) VALUES (?, ?)",
  "motd", "welcome"
);

// 3. Export database
const dump = await exportDatabase(srcSql, { now: () => nowMs });
assert(dump.formatVersion === 1, "export has formatVersion 1");
assert(dump.createdAt === new Date(nowMs).toISOString(), "export records ISO createdAt");
assert(dump.schemaVersion === schemaVersion(srcSql), "export records schemaVersion");
assert(/^[0-9a-f]{64}$/.test(dump.checksum), "export produces 64-char hex SHA-256 checksum");
for (const t of ["users", "sessions", "login_fails", "saves", "meta"]) {
  assert(Boolean(dump.tables[t]), `export includes table ${t}`);
}

const serialized = JSON.stringify(dump);
const parsed = JSON.parse(serialized);

// Check excludeTables
const partial = await exportDatabase(srcSql, { now: () => nowMs, excludeTables: ["login_fails"] });
assert(!partial.tables.login_fails && Boolean(partial.tables.users), "excludeTables omits excluded table");

// 4. Restore into a brand-new fresh DB
const dstDb = new DatabaseSync(":memory:");
const dstSql = fakeSql(dstDb);
const res = await restoreDatabase(dstSql, parsed, { migrateFn: migrate });
assert(res.ok === true, `restore succeeds (${res.ok ? "" : res.error})`);
assert(res.tablesRestored === Object.keys(dump.tables).length, `restored all ${res.tablesRestored} tables`);
assert(res.rowsRestored === 2 + 2 + 1 + 2 + 2, `restored all ${res.rowsRestored} rows`);

const srcTables = srcDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
const dstTables = dstDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
assert(JSON.stringify(srcTables) === JSON.stringify(dstTables), "restored DB has identical table list");

let allMatch = true;
for (const t of srcTables) {
  const sRows = srcDb.prepare(`SELECT * FROM "${t}"`).all().map((r) => ({ ...r }));
  const dRows = dstDb.prepare(`SELECT * FROM "${t}"`).all().map((r) => ({ ...r }));
  if (JSON.stringify(sRows) !== JSON.stringify(dRows)) {
    allMatch = false;
    fail(`table ${t} rows differ after restore`);
  }
}
if (allMatch) ok("every single table and row matches identically after restore");

const reExport = await exportDatabase(dstSql, { now: () => nowMs });
assert(reExport.checksum === dump.checksum, "re-export of restored DB has identical checksum");

// 5. Refuse tampered dumps & invalid inputs without wiping target DB
const guardDb = new DatabaseSync(":memory:");
const guardSql = fakeSql(guardDb);
migrate(guardSql);
guardSql.exec("INSERT INTO meta (k, v) VALUES ('keep_me', 'yes')");

const tamperedRow = structuredClone(parsed);
tamperedRow.tables.saves.rows[0][1] = JSON.stringify({ cash: 9999999, garage: ["coupe"] });
const rTampered = await restoreDatabase(guardSql, tamperedRow);
assert(rTampered.ok === false, "tampered row dump is refused by checksum");

const tamperedWithNewChecksum = structuredClone(tamperedRow);
const reHashCheck = await restoreDatabase(guardSql, tamperedWithNewChecksum, { expectedChecksum: dump.checksum });
assert(reHashCheck.ok === false, "mismatched expectedChecksum is refused");

const wrongVer = { ...structuredClone(parsed), formatVersion: 99 };
assert((await restoreDatabase(guardSql, wrongVer)).ok === false, "unsupported formatVersion is refused");

const badTableDump = { formatVersion: 1, tables: { "users; DROP TABLE meta;--": { columns: ["id"], rows: [] } } };
assert((await restoreDatabase(guardSql, badTableDump)).ok === false, "unsafe table identifier is refused");

const badColDump = { formatVersion: 1, tables: { meta: { columns: ["k", "bad-col"], rows: [] } } };
assert((await restoreDatabase(guardSql, badColDump)).ok === false, "unsafe column identifier is refused");

const reservedDump = { formatVersion: 1, tables: { sqlite_master: { columns: ["name"], rows: [] } } };
assert((await restoreDatabase(guardSql, reservedDump)).ok === false, "reserved sqlite_ table name is refused");

const protoDump = JSON.parse('{"formatVersion":1,"tables":{"__proto__":{"columns":["a"],"rows":[]}}}');
assert((await restoreDatabase(guardSql, protoDump)).ok === false, "__proto__ table name is refused");

const missingTableDump = { formatVersion: 1, tables: { no_such_table: { columns: ["id"], rows: [] } } };
assert((await restoreDatabase(guardSql, missingTableDump)).ok === false, "missing target table is refused");

const keepRow = guardSql.exec("SELECT v FROM meta WHERE k = 'keep_me'").toArray()[0];
assert(keepRow && keepRow.v === "yes", "refused restores leave existing target DB rows untouched");

// 6. pruneOldBackups keeps newest 7 UTC days and flags days 8+
const tenDays = [];
for (let d = 12; d <= 21; d++) {
  tenDays.push(`backup/2026-12-${String(d).padStart(2, "0")}.json`);
}
const mixedKeys = [...tenDays, "backup/manual.json", "backup/2026-02-30.json", "other/2026-12-01.json"];
const pruned = pruneOldBackups(mixedKeys, nowMs, BACKUP_RETENTION_DAYS);
const expectedKeep = ["15", "16", "17", "18", "19", "20", "21"].map((d) => `backup/2026-12-${d}.json`);
const expectedRemove = ["12", "13", "14"].map((d) => `backup/2026-12-${d}.json`);
assert(JSON.stringify(pruned.keep) === JSON.stringify(expectedKeep), "pruneOldBackups keeps newest 7 UTC days");
assert(JSON.stringify(pruned.remove) === JSON.stringify(expectedRemove), "pruneOldBackups flags days 8+ for removal");

// 7. runScheduledBackup with in-memory mock R2 bucket (with pagination)
function makeMockBucket(initial = {}) {
  const store = new Map(Object.entries(initial));
  const deleted = [];
  return {
    store,
    deleted,
    async put(key, body) {
      store.set(key, body);
    },
    async list({ prefix = "", cursor } = {}) {
      const pageSize = 3;
      const start = cursor ? Number(cursor) : 0;
      const matching = [...store.keys()].filter((k) => k.startsWith(prefix)).sort();
      const slice = matching.slice(start, start + pageSize);
      const next = start + slice.length;
      return {
        objects: slice.map((key) => ({ key })),
        truncated: next < matching.length,
        cursor: next < matching.length ? String(next) : undefined,
      };
    },
    async delete(key) {
      store.delete(key);
      deleted.push(key);
    },
  };
}

const initialObjects = { "backup/manual.json": "{}" };
for (let d = 11; d <= 20; d++) {
  initialObjects[`backup/2026-12-${String(d).padStart(2, "0")}.json`] = "{}";
}
const bucket = makeMockBucket(initialObjects);
const sched = await runScheduledBackup(srcSql, bucket, { now: () => nowMs });

assert(sched.ok === true, "runScheduledBackup succeeds");
assert(sched.key === "backup/2026-12-21.json", "runScheduledBackup writes today's backup key");
assert(bucket.store.has("backup/2026-12-21.json"), "mock bucket stores today's backup");
assert(bucket.store.has("backup/manual.json"), "mock bucket leaves non-daily key untouched");
assert(
  JSON.stringify(bucket.deleted.sort()) ===
    JSON.stringify(["11", "12", "13", "14"].map((d) => `backup/2026-12-${d}.json`)),
  "runScheduledBackup prunes backups older than 7 days across paginated list()"
);
assert(sched.kept === 7, "runScheduledBackup reports 7 kept daily backups");

const writtenDump = JSON.parse(bucket.store.get(sched.key));
const schedDb = new DatabaseSync(":memory:");
const schedSql = fakeSql(schedDb);
const schedRestore = await restoreDatabase(schedSql, writtenDump, { migrateFn: migrate, expectedChecksum: sched.checksum });
assert(schedRestore.ok === true && schedRestore.rowsRestored === res.rowsRestored, "scheduled backup restores cleanly into fresh DB");

console.log(fails ? `${fails} failure(s)` : "backup checks passed");
process.exit(fails ? 1 : 0);
