// check:usage (online plan 32.5): daily request and DB write usage meter.
//  - counts add up across multiple record() calls and roll over cleanly across UTC midnight;
//  - negative, NaN, Infinity, non-numeric, and zero inputs are ignored;
//  - warnings trip at exactly 80% (79,999 = none; 80,000 = warning) for requests and dbWrites independently,
//    and > 100% reports overLimit: true;
//  - non-admin, guest, and null actors are refused with ok: false, status: 403 on statusFor and historyFor;
//  - admin receives exact counts, ratios, warnings, and clamped multi-day history (1..31);
//  - table migration is additive only and stores no personal data or secrets.
// Exit code 1 on any failure.   npm run check:usage
import { DatabaseSync } from "node:sqlite";
import { fakeSql } from "./worker-harness.mjs";
import { USAGE_LIMITS, USAGE_MIGRATION, utcDayKey, UsageMeter } from "../worker/usage.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const assert = (cond, m) => (cond ? ok(m) : fail(m));

// constants and additive migration
assert(
  USAGE_LIMITS.requestsPerDay === 100000 &&
  USAGE_LIMITS.dbWritesPerDay === 100000 &&
  USAGE_LIMITS.warnRatio === 0.8,
  "USAGE_LIMITS matches free-plan thresholds (100k / 100k / 0.8)"
);
assert(
  !/\b(DROP|DELETE|REPLACE\s+INTO|ALTER\s+TABLE\s+\w+\s+RENAME)\b/i.test(USAGE_MIGRATION),
  "USAGE_MIGRATION only adds"
);

// utcDayKey formatting and boundary
const day1End = Date.parse("2026-12-21T23:59:59.999Z");
const day2Start = Date.parse("2026-12-22T00:00:00.000Z");
assert(utcDayKey(day1End) === "2026-12-21", "utcDayKey formats end of UTC day");
assert(utcDayKey(day2Start) === "2026-12-22", "utcDayKey rolls over at UTC midnight");

// real SQLite setup
const db = new DatabaseSync(":memory:");
const sql = fakeSql(db);
let now = day1End;
const meter = new UsageMeter(sql, () => now);
meter.ensureTable(); // safe idempotent second call
meter.ensureTable();

const cols = db.prepare("PRAGMA table_info(daily_usage)").all().map((c) => c.name);
assert(
  cols.includes("day") && cols.includes("requests") && cols.includes("db_writes") && cols.includes("updated"),
  "daily_usage table has expected columns"
);
assert(
  !cols.some((c) => /user|name|token|pass|secret|hash|salt/i.test(c)),
  "daily_usage stores no usernames, tokens, passwords, or secrets"
);

const admin = { id: 1, name: "Owner", admin: true };
const player = { id: 2, name: "Alex", admin: false };
const fakeAdmin = { id: 3, name: "Spoof", admin: 1 };
const guest = { guest: true };

// empty day status for admin
const empty = meter.statusFor(admin);
assert(
  empty.ok === true &&
  empty.day === "2026-12-21" &&
  empty.requests === 0 &&
  empty.dbWrites === 0 &&
  empty.updated === null &&
  empty.ratios.requests === 0 &&
  empty.ratios.dbWrites === 0 &&
  empty.warnings.length === 0 &&
  empty.overLimit === false,
  "empty day returns zeroed admin status"
);

// invalid / negative / non-finite / string inputs ignored
for (const bad of [
  { requests: -1, dbWrites: -5 },
  { requests: NaN, dbWrites: NaN },
  { requests: Infinity, dbWrites: -Infinity },
  { requests: "100", dbWrites: "50" },
  { requests: null, dbWrites: undefined },
  { requests: true, dbWrites: {} },
  { requests: 0, dbWrites: 0 },
  { requests: 0.9, dbWrites: 0.1 },
  {},
  undefined,
]) {
  const r = meter.record(bad);
  if (r.recorded !== false) fail(`invalid input should be ignored: ${JSON.stringify(bad)}`);
}
const afterBad = meter.statusFor(admin);
const rowCountAfterBad = db.prepare("SELECT COUNT(*) AS n FROM daily_usage").get().n;
assert(afterBad.requests === 0 && afterBad.dbWrites === 0 && rowCountAfterBad === 0, "invalid inputs do not write or alter counters");

// accumulation + exact 80% warning threshold for requests
meter.record({ requests: 50000, dbWrites: 100 });
meter.record({ requests: 29999, dbWrites: 50 });
const r79999 = meter.statusFor(admin);
assert(
  r79999.requests === 79999 &&
  r79999.dbWrites === 150 &&
  r79999.warnings.length === 0 &&
  r79999.overLimit === false,
  "79,999 requests produces no warning"
);

meter.record({ requests: 1 });
const r80000 = meter.statusFor(admin);
assert(
  r80000.requests === 80000 &&
  r80000.ratios.requests === 0.8 &&
  r80000.warnings.length === 1 &&
  r80000.warnings[0].metric === "requests" &&
  r80000.warnings[0].overLimit === false &&
  r80000.overLimit === false,
  "80,000 requests triggers exactly one requests warning"
);

// independent dbWrites 80% warning on same day
meter.record({ dbWrites: 79849 });
const w79999 = meter.statusFor(admin);
assert(
  w79999.dbWrites === 79999 && w79999.warnings.length === 1,
  "79,999 dbWrites does not trigger a dbWrites warning"
);

meter.record({ dbWrites: 1 });
const w80000 = meter.statusFor(admin);
assert(
  w80000.dbWrites === 80000 &&
  w80000.ratios.dbWrites === 0.8 &&
  w80000.warnings.length === 2 &&
  w80000.warnings.some((w) => w.metric === "dbWrites" && !w.overLimit) &&
  w80000.overLimit === false,
  "80,000 dbWrites adds dbWrites warning independently"
);

// exactly 100% vs > 100%
meter.record({ requests: 20000 });
const at100 = meter.statusFor(admin);
assert(
  at100.requests === 100000 && at100.ratios.requests === 1 && at100.overLimit === false,
  "100,000 requests is at limit (overLimit false)"
);

meter.record({ requests: 1 });
const over100 = meter.statusFor(admin);
assert(
  over100.requests === 100001 &&
  over100.ratios.requests > 1 &&
  over100.overLimit === true &&
  over100.warnings.find((w) => w.metric === "requests")?.overLimit === true,
  "100,001 requests flags overLimit true"
);

// UTC midnight rollover + independent dbWrites-only warning on day 2
now = day2Start;
meter.record({ requests: 10, dbWrites: 79999 });
const d2Pre = meter.statusFor(admin);
assert(
  d2Pre.day === "2026-12-22" && d2Pre.requests === 10 && d2Pre.dbWrites === 79999 && d2Pre.warnings.length === 0,
  "UTC midnight rollover starts fresh counters on day 2"
);
meter.record({ dbWrites: 1 });
const d2Warn = meter.statusFor(admin);
assert(
  d2Warn.warnings.length === 1 && d2Warn.warnings[0].metric === "dbWrites" && d2Warn.overLimit === false,
  "dbWrites warning triggers independently on day 2 at 80,000"
);

// previous day remains intact
const d1Check = meter.statusFor(admin, "2026-12-21");
assert(d1Check.requests === 100001 && d1Check.dbWrites === 80000, "previous day counts remain intact");

// invalid day string rejected for admin
const badDay = meter.statusFor(admin, "not-a-day");
assert(badDay.ok === false && badDay.status === 400, "malformed day returns 400");

// positive float is floored cleanly
meter.record({ requests: 2.9 });
assert(meter.statusFor(admin).requests === 12, "fractional positive input is floored to integer");

// strict admin-only enforcement on both statusFor and historyFor
for (const [label, actor] of [
  ["non-admin", player],
  ["guest", guest],
  ["null", null],
  ["undefined", undefined],
  ["truthy non-boolean admin", fakeAdmin],
]) {
  const s = meter.statusFor(actor);
  const h = meter.historyFor(actor);
  assert(s.ok === false && s.status === 403 && s.error === "Forbidden", `statusFor refuses ${label} with 403`);
  assert(h.ok === false && h.status === 403 && h.error === "Forbidden", `historyFor refuses ${label} with 403`);
}

// multi-day history ordering & clamping (1..31)
now = Date.parse("2026-12-23T12:00:00Z");
meter.record({ requests: 5, dbWrites: 120000 });

const hist7 = meter.historyFor(admin, 7);
assert(
  hist7.ok === true &&
  hist7.days === 7 &&
  hist7.entries.length === 3 &&
  hist7.entries[0].day === "2026-12-23" &&
  hist7.entries[0].overLimit === true &&
  hist7.entries[1].day === "2026-12-22" &&
  hist7.entries[2].day === "2026-12-21",
  "historyFor returns newest days first with summaries"
);

const hist1 = meter.historyFor(admin, 0);
assert(hist1.days === 1 && hist1.entries.length === 1 && hist1.entries[0].day === "2026-12-23", "historyFor clamps days < 1 to 1");

const hist31 = meter.historyFor(admin, 99);
assert(hist31.days === 31 && hist31.entries.length === 3, "historyFor clamps days > 31 to 31");

const histNaN = meter.historyFor(admin, NaN);
assert(histNaN.days === 7, "historyFor defaults non-finite days to 7");

// verify default SQLite rows contain no extra fields
const rawRows = db.prepare("SELECT * FROM daily_usage").all();
assert(rawRows.length === 3 && rawRows.every((r) => Object.keys(r).length === 4), "daily_usage rows contain only day, requests, db_writes, updated");

console.log(fails ? `${fails} failure(s)` : "usage meter checks passed");
process.exit(fails ? 1 : 0);
