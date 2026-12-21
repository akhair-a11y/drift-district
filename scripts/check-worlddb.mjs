// check:worlddb (online plan 31.1): the world database migrates forward and never loses data.
//  - a fresh database reaches the latest schema version; running the migrations again changes nothing;
//  - a database stopped at an older version, with rows in it, migrates without losing them;
//  - every migration only adds (no DROP, no DELETE, no table rebuild);
//  - /api/ requests reach the World object through the worker; other paths still serve the game.
// Exit code 1 on any failure.   npm run check:worlddb
import { DatabaseSync } from "node:sqlite";
import { makeWorld, fakeSql } from "./worker-harness.mjs";
import { MIGRATIONS, migrate, schemaVersion } from "../worker/db.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);

const db = new DatabaseSync(":memory:"), sql = fakeSql(db);
const v = migrate(sql);
v === MIGRATIONS.length ? ok(`fresh database at schema version ${v}`) : fail(`fresh database at ${v}, expected ${MIGRATIONS.length}`);
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
for (const t of ["users", "sessions", "login_fails", "saves", "meta"]) tables.includes(t) ? ok(`table ${t}`) : fail(`no table ${t}`);
const before = db.prepare("SELECT sql FROM sqlite_master ORDER BY name").all().map((r) => r.sql).join("\n");
migrate(sql); migrate(sql);
const after = db.prepare("SELECT sql FROM sqlite_master ORDER BY name").all().map((r) => r.sql).join("\n");
before === after && schemaVersion(sql) === MIGRATIONS.length ? ok("running the migrations again changes nothing") : fail("a second migrate changed the schema");

// an older database with data: stop at each version, add a row where we can, then migrate the rest
for (let stop = 1; stop < MIGRATIONS.length; stop++) {
  const d2 = new DatabaseSync(":memory:"), s2 = fakeSql(d2);
  schemaVersion(s2);
  for (let i = 0; i < stop; i++) s2.exec(MIGRATIONS[i]);
  s2.exec("INSERT INTO meta (k, v) VALUES ('schema_version', ?)", String(stop));
  s2.exec("INSERT INTO users (name, name_key, pw_salt, pw_hash, rc_salt, rc_hash, created) VALUES ('Old', 'old', 'aa', 'bb', 'cc', 'dd', 1)");
  migrate(s2);
  const u = s2.exec("SELECT name FROM users WHERE name_key = 'old'").toArray();
  u.length === 1 ? ok(`version ${stop} database migrates with its rows`) : fail(`version ${stop}: the old row is gone`);
}
MIGRATIONS.forEach((m, i) => /\b(DROP|DELETE|REPLACE\s+INTO|ALTER\s+TABLE\s+\w+\s+RENAME)\b/i.test(m) ? fail(`migration ${i + 1} removes or rewrites data`) : ok(`migration ${i + 1} only adds`));

const W = await makeWorld();
const r = await W.raw("/api/me", { token: "" });
r.status === 200 && r.json && r.json.ok === false ? ok("/api/me reaches the World object") : fail(`/api/me answered ${r.status} ${r.text}`);
(r.headers.get("cache-control") || "").includes("no-store") ? ok("API answers are not cached") : fail("API answer can be cached");
const bad = await W.raw("/api/signin", undefined);
bad.status === 200 || bad.status === 400 ? ok("an empty body doesn't crash the API") : fail(`empty body: ${bad.status}`);
const big = await W.raw("/api/signin", { name: "x".repeat(20000) });
big.status === 413 ? ok("an oversized body is refused") : fail(`oversized body: ${big.status}`);
const worker = (await import("../worker/index.js")).default;
const asset = await worker.fetch(new Request("https://dd.test/index.html"), { ASSETS: { fetch: () => new Response("asset") } });
(await asset.text()) === "asset" ? ok("other paths still serve the game") : fail("static files broke");

console.log(fails ? `${fails} failure(s)` : "world database checks passed");
process.exit(fails ? 1 : 0);
