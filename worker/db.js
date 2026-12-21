/*
  Online plan stage 31.1: the world database (SQLite inside the World Durable Object).

  Migrations only ever ADD (new tables, new columns, new indexes): they never drop or rewrite player data.
  Each entry runs once, in order, inside the object's storage; `meta.schema_version` records how far it got.
  To change the schema, append a new entry at the end. Never edit or remove an entry that has shipped.

  `sql` is the Durable Object's `ctx.storage.sql` (or the Node stand-in in scripts/worker-harness.mjs):
  sql.exec(query, ...bindings) -> cursor with toArray() / one().
*/

import { walletSchema } from "./money.js";

export const MIGRATIONS = [
  // 1: accounts, sessions, saves (stage 31)
  `CREATE TABLE IF NOT EXISTS users (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,              -- as typed (shown in game)
     name_key TEXT NOT NULL UNIQUE,   -- lower case (names are not case-sensitive)
     pw_salt TEXT NOT NULL,
     pw_hash TEXT NOT NULL,           -- PBKDF2-SHA256, 100,000 rounds, hex
     rc_salt TEXT NOT NULL,
     rc_hash TEXT NOT NULL,           -- the one-time recovery code, hashed the same way
     admin INTEGER NOT NULL DEFAULT 0, -- set by hand in the database, never from the repo
     banned INTEGER NOT NULL DEFAULT 0,
     created INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,     -- SHA-256 of the token; the token itself is never stored
     user_id INTEGER NOT NULL,
     created INTEGER NOT NULL,
     seen INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
   CREATE TABLE IF NOT EXISTS login_fails (
     name_key TEXT NOT NULL,
     at INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS login_fails_name ON login_fails(name_key, at);
   CREATE TABLE IF NOT EXISTS saves (
     user_id INTEGER PRIMARY KEY,
     data TEXT NOT NULL,              -- JSON, see worker/saves.js
     updated INTEGER NOT NULL
   );`,
  // 2: homes owned (stage 34.1). The catalogue is src/game/property-data.js; a guarded home has one owner (unique index)
  `CREATE TABLE IF NOT EXISTS owned_properties (
     user_id INTEGER NOT NULL,
     prop_id TEXT NOT NULL,
     guarded INTEGER NOT NULL DEFAULT 0,
     price INTEGER NOT NULL,          -- what was paid (selling refunds part of it)
     bought INTEGER NOT NULL,
     PRIMARY KEY (user_id, prop_id)
   );
   CREATE UNIQUE INDEX IF NOT EXISTS owned_guarded_one ON owned_properties(prop_id) WHERE guarded = 1;`,
  // 3: wallets and the ledger (stage 33.1, worker/money.js)
  walletSchema,
];

export function schemaVersion(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
  const row = sql.exec("SELECT v FROM meta WHERE k = 'schema_version'").toArray()[0];
  return row ? Number(row.v) : 0;
}

// bring the database up to the latest version; safe to call on every wake
export function migrate(sql) {
  let v = schemaVersion(sql);
  while (v < MIGRATIONS.length) {
    sql.exec(MIGRATIONS[v]);
    v++;
    sql.exec("INSERT INTO meta (k, v) VALUES ('schema_version', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(v));
  }
  return v;
}
