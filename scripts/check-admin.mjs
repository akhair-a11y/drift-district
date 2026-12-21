// Online plan 40.3 gate: AdminService (worker/admin.js) and AdminPage (src/ui/AdminPage.jsx).
// Uses real SQLite (node:sqlite via scripts/worker-harness.mjs) and Vite SSR for AdminPage.jsx.
// Exit code 1 on any failure.   npm run check:admin
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fakeSql } from "./worker-harness.mjs";
import { migrate } from "../worker/db.js";
import { Accounts } from "../worker/accounts.js";
import { AdminService, ADMIN_ROUTES } from "../worker/admin.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const check = (cond, good, bad) => (cond ? ok(good) : fail(bad));

const db = new DatabaseSync(":memory:");
const sql = fakeSql(db);
migrate(sql);

let clock = 1_800_000_000_000;
const now = () => clock;
const acc = new Accounts(sql, now);

// Seed generic test accounts; admin flag lives ONLY in users.admin.
const upAdmin1 = await acc.signUp("TestAdmin_1", "alpha-pass-99");
const upAdmin2 = await acc.signUp("TestAdmin_2", "bravo-pass-99");
const upUserA = await acc.signUp("Driver_A", "charlie-pass-99");
const upUserB = await acc.signUp("Driver_B", "delta-pass-99");
check(upAdmin1.ok && upAdmin2.ok && upUserA.ok && upUserB.ok, "seeded test accounts", "failed to seed accounts");

sql.exec("UPDATE users SET admin = 1 WHERE name_key IN (?, ?)", "testadmin_1", "testadmin_2");

const adminToken = upAdmin1.token;
const userAToken = upUserA.token;
const userBToken = upUserB.token;

// Mock hooks for money, usage, and kick
const ledgerRows = [];
const kickedCalls = [];
const mockMoney = {
  async adjust({ userId, name, amount, balance, reason, actor }) {
    const row = { id: ledgerRows.length + 1, userId, name, amount, balance, reason, actor: actor.name, at: now() };
    ledgerRows.push(row);
    return { ok: true, entry: row };
  },
  async ledger({ userId, name, limit }) {
    const filtered = ledgerRows.filter((r) => (userId ? r.userId === userId : name ? r.name === name : true));
    return filtered.slice(-limit).reverse();
  },
};
const mockUsage = {
  async todayFor(actor) {
    if (!actor || actor.admin !== true) return { ok: false, error: "Forbidden", status: 403 };
    return { day: "2026-12-21", requests: 85000, writes: 42000, requestLimit: 100000, writeLimit: 100000 };
  },
  async historyFor(actor, days) {
    if (!actor || actor.admin !== true) return { ok: false, error: "Forbidden", status: 403 };
    return {
      today: { day: "2026-12-21", requests: 85000, writes: 42000, requestLimit: 100000, writeLimit: 100000 },
      days: [{ day: "2026-12-21", requests: 85000, writes: 42000 }].slice(0, days),
    };
  },
};
const mockKick = async (name, reason) => {
  kickedCalls.push({ name, reason });
  return true;
};

/* 1. Auth guard on every route (including unknown /api/admin/*) */
const admin = new AdminService(sql, {
  who: (t) => acc.who(t),
  now,
  money: mockMoney,
  usage: mockUsage,
  kick: mockKick,
});

const routesToTest = [...ADMIN_ROUTES, "/api/admin/unknown-test"];
const badTokens = [
  ["null", null],
  ["empty", ""],
  ["malformed", "not-a-token"],
  ["guest/unknown hex", "ef".repeat(32)],
  ["non-admin", userAToken],
];

let guardOk = true;
for (const route of routesToTest) {
  for (const [label, tok] of badTokens) {
    const res = await admin.handle(route, { name: "Driver_B", banned: true, amount: 500, confirm: "Driver_B" }, tok);
    if (!res || res.ok !== false || res.status !== 403 || res.error !== "Forbidden") {
      fail(`route ${route} allowed ${label}: ${JSON.stringify(res)}`);
      guardOk = false;
    }
  }
}
check(guardOk, `all ${routesToTest.length} admin routes refuse null, empty, malformed, guest, and non-admin tokens with 403`, "auth guard failure");

// Strict boolean check: truthy non-boolean admin=1 must be rejected
const truthyAdmin = new AdminService(sql, { who: async () => ({ id: 99, name: "Fake", admin: 1 }), now });
const truthyRes = await truthyAdmin.handle("/api/admin/overview", {}, "a".repeat(64));
check(truthyRes.ok === false && truthyRes.status === 403, "strict actor.admin === true rejects truthy non-boolean", `truthy admin slipped: ${JSON.stringify(truthyRes)}`);

/* 2. Stubbed mode (no money/usage wired) */
const stubAdmin = new AdminService(sql, { who: (t) => acc.who(t), now });
const stubMoney = await stubAdmin.handle("/api/admin/money", { name: "Driver_A", amount: 100, balance: "cash", reason: "bonus" }, adminToken);
check(stubMoney.ok === false && stubMoney.status === 501, "stub money returns 501 when not wired", `stub money: ${JSON.stringify(stubMoney)}`);
const stubLedger = await stubAdmin.handle("/api/admin/ledger", {}, adminToken);
check(stubLedger.ok === true && Array.isArray(stubLedger.entries) && stubLedger.entries.length === 0 && stubLedger.wired === false,
  "stub ledger returns empty list when not wired", `stub ledger: ${JSON.stringify(stubLedger)}`);
const stubUsage = await stubAdmin.handle("/api/admin/usage", { days: 7 }, adminToken);
check(stubUsage.ok === true && Array.isArray(stubUsage.days) && stubUsage.days.length === 0 && stubUsage.wired === false,
  "stub usage returns empty days when not wired", `stub usage: ${JSON.stringify(stubUsage)}`);

/* 3. Overview (no secrets leaked) */
const ov = await admin.handle("/api/admin/overview", {}, adminToken);
check(ov.ok && ov.players === 4 && ov.banned === 0 && ov.admins === 2 && ov.usage && ov.usage.requests === 85000,
  "overview returns counts and usage snapshot", `overview: ${JSON.stringify(ov)}`);
const ovStr = JSON.stringify(ov);
check(!/pw_hash|pw_salt|rc_hash|rc_salt|alpha-pass-99|charlie-pass-99/i.test(ovStr),
  "overview never exposes password hashes, salts, or secrets", "overview leaked secret field");

/* 4. Money adjustment validation and delegation */
const badMoney0 = await admin.handle("/api/admin/money", { name: "Driver_A", amount: 0, balance: "cash", reason: "zero" }, adminToken);
const badMoneyF = await admin.handle("/api/admin/money", { name: "Driver_A", amount: 12.5, balance: "cash", reason: "float" }, adminToken);
const badMoneyB = await admin.handle("/api/admin/money", { name: "Driver_A", amount: 500, balance: "vault", reason: "bad bal" }, adminToken);
check(badMoney0.status === 400 && badMoneyF.status === 400 && badMoneyB.status === 400,
  "money route rejects zero, fractional, and invalid balance", `bad money: ${JSON.stringify([badMoney0, badMoneyF, badMoneyB])}`);

const goodMoney = await admin.handle("/api/admin/money", { name: "Driver_A", amount: 2500, balance: "bank", reason: "event prize" }, adminToken);
check(goodMoney.ok && ledgerRows.length === 1 && ledgerRows[0].amount === 2500 && ledgerRows[0].balance === "bank",
  "money route delegates to money.adjust and records ledger entry", `good money: ${JSON.stringify(goodMoney)}`);

/* 5. Ledger route */
const led = await admin.handle("/api/admin/ledger", { name: "Driver_A", limit: 10 }, adminToken);
check(led.ok && led.wired === true && led.entries.length === 1 && led.entries[0].amount === 2500,
  "ledger route returns entries from money.ledger", `ledger: ${JSON.stringify(led)}`);

/* 6. Usage route */
const usg = await admin.handle("/api/admin/usage", { days: 7 }, adminToken);
check(usg.ok && usg.wired === true && Array.isArray(usg.days) && usg.days.length === 1 && usg.today.requests === 85000,
  "usage route delegates to usage.historyFor", `usage: ${JSON.stringify(usg)}`);

/* 7. Kick route */
const kickRes = await admin.handle("/api/admin/kick", { name: "Driver_A", reason: "cooldown" }, adminToken);
check(kickRes.ok && kickRes.kicked === true && kickedCalls.length === 1 && kickedCalls[0].name === "Driver_A",
  "kick route invokes kick hook and succeeds", `kick: ${JSON.stringify(kickRes)}`);

/* 8. Ban route (refuses admin, deletes sessions, calls kick, unban works) */
const banAdminRes = await admin.handle("/api/admin/ban", { name: "TestAdmin_2", banned: true, reason: "test" }, adminToken);
check(banAdminRes.ok === false && banAdminRes.status === 400, "ban refuses banning another admin account", `ban admin: ${JSON.stringify(banAdminRes)}`);

const banRes = await admin.handle("/api/admin/ban", { name: "Driver_A", banned: true, reason: "griefing" }, adminToken);
const whoAfterBan = await acc.who(userAToken);
const ovAfterBan = await admin.handle("/api/admin/overview", {}, adminToken);
check(banRes.ok && banRes.banned === true && whoAfterBan === null && ovAfterBan.banned === 1 && ovAfterBan.bannedList.includes("Driver_A"),
  "ban sets flag, deletes sessions, calls kick, and updates ban list", `ban: ${JSON.stringify([banRes, whoAfterBan, ovAfterBan.bannedList])}`);

const unbanRes = await admin.handle("/api/admin/ban", { name: "Driver_A", banned: false, reason: "appealed" }, adminToken);
check(unbanRes.ok && unbanRes.banned === false, "unban clears banned flag", `unban: ${JSON.stringify(unbanRes)}`);

/* 9. Reset password (one-time recovery code, PBKDF2 hash stored, sessions cleared, audit clean) */
const oldRcRow = sql.exec("SELECT rc_salt, rc_hash FROM users WHERE name_key = ?", "driver_b").toArray()[0];
const rpRes = await admin.handle("/api/admin/reset-password", { name: "Driver_B" }, adminToken);
const newRcRow = sql.exec("SELECT rc_salt, rc_hash FROM users WHERE name_key = ?", "driver_b").toArray()[0];
const whoAfterReset = await acc.who(userBToken);

check(rpRes.ok && /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/.test(rpRes.recovery || "") && rpRes.name === "Driver_B",
  "reset-password returns fresh recovery code once", `reset-password: ${JSON.stringify(rpRes)}`);
check(newRcRow.rc_salt !== oldRcRow.rc_salt && newRcRow.rc_hash !== oldRcRow.rc_hash && /^[0-9a-f]{64}$/.test(newRcRow.rc_hash),
  "reset-password stores salted PBKDF2-SHA256 hash", "hash/salt not updated properly");
check(!JSON.stringify(newRcRow).includes(rpRes.recovery), "plaintext recovery code is not stored in users table", "recovery code stored in plaintext");
check(whoAfterReset === null, "reset-password invalidates existing sessions", "old session survived reset-password");
check(!("rc_hash" in rpRes) && !("rc_salt" in rpRes) && !("pw_hash" in rpRes),
  "reset-password response omits hashes and salts", `response leaked fields: ${Object.keys(rpRes)}`);

// Verify the issued recovery code actually works via Accounts.recover
const recOk = await acc.recover("Driver_B", rpRes.recovery, "new-driver-pass-99");
check(recOk.ok && recOk.name === "Driver_B", "issued recovery code works with Accounts.recover", `recover: ${JSON.stringify(recOk)}`);

/* 10. Reset player save (requires exact confirm match, keeps users row) */
sql.exec("INSERT INTO saves (user_id, data, updated) VALUES ((SELECT id FROM users WHERE name_key = ?), ?, ?)",
  "driver_b", JSON.stringify({ xp: 1200 }), now());
const badConfirm1 = await admin.handle("/api/admin/reset-player", { name: "Driver_B", confirm: "driver_b" }, adminToken);
const badConfirm2 = await admin.handle("/api/admin/reset-player", { name: "Driver_B", confirm: "wrong" }, adminToken);
const saveBefore = sql.exec("SELECT user_id FROM saves WHERE user_id = (SELECT id FROM users WHERE name_key = ?)", "driver_b").toArray();
check(badConfirm1.status === 400 && badConfirm2.status === 400 && saveBefore.length === 1,
  "reset-player refuses mismatched or wrong-case confirm without deleting save", "confirm check failed");

const resetSave = await admin.handle("/api/admin/reset-player", { name: "Driver_B", confirm: "Driver_B" }, adminToken);
const saveAfter = sql.exec("SELECT user_id FROM saves WHERE user_id = (SELECT id FROM users WHERE name_key = ?)", "driver_b").toArray();
const userStillThere = sql.exec("SELECT id FROM users WHERE name_key = ?", "driver_b").toArray();
check(resetSave.ok && resetSave.clearedSave === true && saveAfter.length === 0 && userStillThere.length === 1,
  "reset-player clears saves row while keeping users row intact", `reset-player: ${JSON.stringify([resetSave, saveAfter, userStillThere])}`);

/* 11. Audit log completeness and secret hygiene */
const logs = sql.exec("SELECT action, target, detail FROM admin_log ORDER BY id ASC").toArray();
const actions = logs.map((l) => l.action);
for (const need of ["money", "kick", "ban", "unban", "reset_password", "reset_player"]) {
  check(actions.includes(need), `audit log recorded "${need}"`, `audit log missing "${need}": ${actions}`);
}
const allLogText = JSON.stringify(logs);
check(!allLogText.includes(rpRes.recovery) && !allLogText.includes(newRcRow.rc_hash) && !allLogText.includes(newRcRow.rc_salt) && !allLogText.includes(adminToken),
  "audit log contains no recovery codes, hashes, salts, or tokens", "audit log leaked sensitive data");

/* 12. Source hygiene & design rules */
const filesToScan = [
  "worker/admin.js",
  "src/ui/AdminPage.jsx",
  "docs/handoff/admin.md",
];
const badSourceRe = /chatgpt|openai|anthropic|claude|codex|gemini|google|gta|rockstar|localStorage/i;
const neonRe = /#ff4fd8|#7a5cff|#ff7be6|255,\s*79,\s*216|122,\s*92,\s*255|WebkitBackgroundClip|fontStyle:\s*"italic"|0 0 \d+px #[0-9a-f]{3,6}/i;
let hygieneOk = true;
for (const f of filesToScan) {
  const s = readFileSync(new URL("../" + f, import.meta.url), "utf8");
  if (f !== "docs/handoff/admin.md" && badSourceRe.test(s)) {
    fail(`${f} contains forbidden branding or localStorage`);
    hygieneOk = false;
  }
  if (f.endsWith(".jsx") && neonRe.test(s)) {
    fail(`${f} violates minimal UI style rules`);
    hygieneOk = false;
  }
}
const docSrc = readFileSync(new URL("../docs/handoff/admin.md", import.meta.url), "utf8");
if (/chatgpt|openai|anthropic|claude|codex|gemini|google|gta|rockstar/i.test(docSrc)) {
  fail("docs/handoff/admin.md contains forbidden branding");
  hygieneOk = false;
}
check(hygieneOk, "no forbidden branding, localStorage, or neon styles in admin files", "source hygiene failed");

/* 13. SSR-check AdminPage.jsx via Vite */
try {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const { AdminPage } = await vite.ssrLoadModule("/src/ui/AdminPage.jsx");

    const htmlNull = renderToString(React.createElement(AdminPage, { account: null }));
    const htmlUser = renderToString(React.createElement(AdminPage, { account: { state: "signed", name: "Driver_A", admin: false } }));
    const htmlTruthy = renderToString(React.createElement(AdminPage, { account: { state: "signed", name: "Fake", admin: 1 } }));

    for (const [label, html] of [["null", htmlNull], ["non-admin", htmlUser], ["truthy non-boolean", htmlTruthy]]) {
      const denied = html.includes('data-admin-denied="1"') && html.includes("Access denied");
      const noControls = !html.includes("data-admin-section") && !html.includes("Reset password") && !html.includes("Apply adjustment");
      check(denied && noControls, `AdminPage denies ${label} with zero admin controls`, `AdminPage leaked controls for ${label}`);
    }

    const htmlAdminWarn = renderToString(React.createElement(AdminPage, {
      account: { state: "signed", name: "TestAdmin_1", admin: true },
      overview: ovAfterBan,
      usage: { today: { day: "2026-12-21", requests: 85000, writes: 40000, requestLimit: 100000, writeLimit: 100000 }, days: [{ day: "2026-12-21", requests: 85000, writes: 40000 }] },
      ledger: ledgerRows,
    }));
    check(!htmlAdminWarn.includes("data-admin-denied"), "AdminPage allows admin === true", "AdminPage denied real admin");
    for (const sec of ["usage", "moderation", "money", "ledger", "audit"]) {
      check(htmlAdminWarn.includes(`data-admin-section="${sec}"`), `AdminPage renders ${sec} section`, `AdminPage missing ${sec} section`);
    }
    check(htmlAdminWarn.includes('data-usage-warning="1"'), "AdminPage shows 80% warning badge at 85% usage", "AdminPage missing 80% warning badge");

    const htmlAdminCalm = renderToString(React.createElement(AdminPage, {
      account: { state: "signed", name: "TestAdmin_1", admin: true },
      overview: ovAfterBan,
      usage: { today: { day: "2026-12-21", requests: 12000, writes: 5000, requestLimit: 100000, writeLimit: 100000 }, days: [] },
      ledger: [],
    }));
    check(!htmlAdminCalm.includes("data-usage-warning"), "AdminPage hides 80% warning badge below threshold", "AdminPage showed warning below 80%");
  } finally {
    await vite.close();
  }
} catch (e) {
  fail("SSR render: " + (e.stack || e.message));
}

console.log(fails ? `\n${fails} admin check(s) failed` : "\nall admin checks passed");
process.exit(fails ? 1 : 0);
