/*
  Online plan stage 31.1: the world database (SQLite inside the World Durable Object).

  Migrations only ever ADD (new tables, new columns, new indexes): they never drop or rewrite player data.
  Each entry runs once, in order, inside the object's storage; `meta.schema_version` records how far it got.
  To change the schema, append a new entry at the end. Never edit or remove an entry that has shipped.

  `sql` is the Durable Object's `ctx.storage.sql` (or the Node stand-in in scripts/worker-harness.mjs):
  sql.exec(query, ...bindings) -> cursor with toArray() / one().
*/

import { walletSchema, bankFeeSchema } from "./money.js";
import { USAGE_MIGRATION } from "./usage.js";
import { ADMIN_LOG_SCHEMA } from "./admin.js";
import { MISSIONS_SCHEMA, MISSIONS_CREW_SCHEMA } from "./missions.js";
import { VEHICLES_SCHEMA, OWNED_SCHEMA } from "./vehicles.js";
import { LOSSES_SCHEMA, WEAPON_LOSSES_SCHEMA } from "./losses.js";
import { OWNED_WEAPONS_SCHEMA } from "./prices.js";
import { LOCKERS_SCHEMA } from "./lockers.js";
import { HOME_VAULTS_SCHEMA, SECURITY_SCHEMA } from "./property.js";
import { RACE_POTS_SCHEMA } from "./race-pots.js";
import { PASSIVE_SCHEMA } from "./passive.js";
import { RAIDS_SCHEMA } from "./raids.js";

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
  // 4: requests and rows written per UTC day (stage 32.5, worker/usage.js); counts only, no names
  USAGE_MIGRATION,
  // 5: when each wallet's bank fee was last worked out (stage 33.3, worker/money.js)
  bankFeeSchema,
  // 6: what admins did (stage 40.3, worker/admin.js); never passwords, hashes, tokens or codes
  ADMIN_LOG_SCHEMA,
  // 7: mission reservations, crews, cooldowns, XP and the log of impossible results (stage 37.1, worker/missions.js)
  MISSIONS_SCHEMA,
  // 8: registered, temporarily parked and chopped cars (stage 35.2, worker/vehicles.js)
  VEHICLES_SCHEMA,
  // 9: the cheat flag and dropped cash bags (stage 33.5, worker/losses.js)
  LOSSES_SCHEMA,
  // 10: where each registered car is (home, out, wrecked, impound), its trips, and who may drive your cars (35.3)
  OWNED_SCHEMA,
  // 11: guns each player owns (stage 36.1, worker/prices.js armory); melee is never recorded
  OWNED_WEAPONS_SCHEMA,
  // 12: guns kept in each home's weapon locker (stage 36.3, worker/lockers.js); one row per slot, each gun once
  LOCKERS_SCHEMA,
  // 13: each death or arrest whose weapons were dealt with, once per event (stage 36.4, worker/losses.js)
  WEAPON_LOSSES_SCHEMA,
  // 14: cash in each home's vault and when its daily income was last worked out (stage 39.2, worker/property.js)
  HOME_VAULTS_SCHEMA,
  // 15: street race buy-in pots and each racer's own finish report (stage 38.5, worker/race-pots.js)
  RACE_POTS_SCHEMA,
  // 16: passive mode (switches, raid lock) and player kills for the repeat-kill rule (stage 40.2, worker/passive.js)
  PASSIVE_SCHEMA,
  // 17: raids: breach kits, the raid on each house, the old owner's 90% of the vault waiting for their next spawn, and
  //     the 2 h / 1 h / 24 h cooldowns (stages 39.3-39.5, worker/raids.js)
  RAIDS_SCHEMA,
  // 18: each guarded home's security level and how far its daily upkeep is paid (stage 39.1, worker/property.js)
  SECURITY_SCHEMA,
  // 19: the crew flow on missions: gather deadline, launch, first objective, waits, presence (stages 37.7 / 37.8,
  //     worker/missions.js; new columns only)
  MISSIONS_CREW_SCHEMA,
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
