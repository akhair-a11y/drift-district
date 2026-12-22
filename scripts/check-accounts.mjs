// check:accounts (online plan 31.2; the stage 31 gate grows from here): accounts on the World object, headless.
//  - sign-up: good names in, bad names out (length, characters, blocklist), duplicate in another case refused,
//    short password refused; returns a token and a recovery code;
//  - sign-in: right password works, wrong password refused; 5 wrong in 10 minutes lock the name for 10 minutes,
//    then it works again; a missing user answers the same as a wrong password;
//  - sessions: /api/me knows the token (body or Authorization header); sign-out kills it; reuse refused;
//  - recovery: the code sets a new password once, signs out old sessions, gives a new code; the old code is dead;
//  - no answer ever holds a password, hash or salt; only hashes are stored (no plain token, password or code);
//  - PBKDF2 runs 100,000 rounds.
// Exit code 1 on any failure.   npm run check:accounts
import { makeWorld } from "./worker-harness.mjs";
import { ACC } from "../worker/accounts.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info = "") => (c ? ok(m) : fail(m + (info ? ": " + JSON.stringify(info) : "")));

const W = await makeWorld();
const answers = [];
const call = async (p, b, h) => { const r = await W.call(p, b, h); answers.push(JSON.stringify(r)); return r; };
const PW = "correct horse 9", PW2 = "battery staple 7";

ACC.rounds === 100000 ? ok("PBKDF2 at 100,000 rounds") : fail(`PBKDF2 rounds ${ACC.rounds}`);
for (const n of ["ab", "seventeen_letters", "has space", "dash-name", "émile", "", "n1gger_x"]) {
  const r = await call("/api/signup", { name: n, password: PW });
  expect(!r.ok, `name "${n}" refused`, r);
}
let r = await call("/api/signup", { name: "Rider_1", password: "short" });
expect(!r.ok && /8/.test(r.error), "a 7-character password refused", r);
const t0 = Date.now();
r = await call("/api/signup", { name: "Rider_1", password: PW });
expect(r.ok && /^[0-9a-f]{64}$/.test(r.token) && r.name === "Rider_1", "sign-up gives a session token", r);
expect(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(r.recovery || ""), "sign-up shows a recovery code", r);
console.log(`     sign-up took ${Date.now() - t0} ms (two PBKDF2 hashes)`);
const tok1 = r.token, code1 = r.recovery;
r = await call("/api/signup", { name: "rider_1", password: PW });
expect(!r.ok && /taken/.test(r.error), "the same name in other case refused", r);
r = await call("/api/me", { token: tok1 });
expect(r.ok && r.name === "Rider_1" && r.admin === false, "/api/me knows the token", r);
r = await call("/api/me", {}, { authorization: "Bearer " + tok1 });
expect(r.ok, "the token also works as a Bearer header", r);

r = await call("/api/signin", { name: "RIDER_1", password: PW });
expect(r.ok && r.token && r.token !== tok1, "sign-in with the right password (name in any case) gives a new token", r);
const tok2 = r.token;
r = await call("/api/signin", { name: "nobody_here", password: PW });
const r2 = await call("/api/signin", { name: "Rider_1", password: "wrong pass 1" });
expect(!r.ok && !r2.ok && r.error === r2.error, "a missing user answers the same as a wrong password", [r, r2]);
// lockout: 5 wrong in 10 minutes (one wrong already above)
for (let i = 0; i < 3; i++) { W.clock.t += 30000; await call("/api/signin", { name: "Rider_1", password: "wrong pass 1" }); }
W.clock.t += 30000;
r = await call("/api/signin", { name: "Rider_1", password: "wrong pass 1" });
expect(!r.ok && r.locked > 0, "the 5th wrong password in 10 minutes locks the name", r);
r = await call("/api/signin", { name: "Rider_1", password: PW });
expect(!r.ok && r.locked > 0, "while locked even the right password is refused", r);
W.clock.t += 9 * 60000;
r = await call("/api/signin", { name: "Rider_1", password: PW });
expect(!r.ok && r.locked > 0, "still locked after 9 minutes", r);
W.clock.t += 2 * 60000;
r = await call("/api/signin", { name: "Rider_1", password: PW });
expect(r.ok, "unlocked 10 minutes after the last wrong try", r);
const tok3 = r.token;
// 4 wrong spread over more than 10 minutes don't lock
for (let i = 0; i < 6; i++) { W.clock.t += 3 * 60000; await call("/api/signin", { name: "Rider_1", password: "nope nope 1" }); }
W.clock.t += 60000;
r = await call("/api/signin", { name: "Rider_1", password: PW });
expect(r.ok, "wrong tries spread out (one every 3 min) never lock", r);

r = await call("/api/signout", { token: tok2 });
r = await call("/api/me", { token: tok2 });
expect(!r.ok, "a signed-out token no longer works", r);
r = await call("/api/me", { token: tok1 });
expect(r.ok, "other sessions stay signed in", r);
r = await call("/api/me", { token: "z".repeat(64) });
expect(!r.ok, "a malformed token is refused", r);

r = await call("/api/recover", { name: "Rider_1", code: "AAAA-AAAA-AAAA-AAAA", password: PW2 });
expect(!r.ok, "a wrong recovery code is refused", r);
r = await call("/api/recover", { name: "Rider_1", code: code1.toLowerCase().replace(/-/g, " "), password: PW2 });
expect(r.ok && r.recovery && r.recovery !== code1, "the recovery code sets a new password and gives a new code", r);
const code2 = r.recovery;
r = await call("/api/me", { token: tok1 });
const r3 = await call("/api/me", { token: tok3 });
expect(!r.ok && !r3.ok, "recovery signs out every old session", [r, r3]);
r = await call("/api/signin", { name: "Rider_1", password: PW });
expect(!r.ok, "the old password no longer works", r);
r = await call("/api/signin", { name: "Rider_1", password: PW2 });
expect(r.ok, "the new password works", r);
r = await call("/api/recover", { name: "Rider_1", code: code1, password: "another one 5" });
expect(!r.ok, "the old recovery code is dead", r);

// R84: the same valid recovery form sent twice at once: exactly one wins, the other changes nothing
{
  const nm = "Rider_r" + Math.floor(Math.random() * 1e6), pwA = "race pw " + Math.random().toString(36).slice(2, 10) + " 7";
  const pwB = "race pw " + Math.random().toString(36).slice(2, 10) + " 8", pwC = "race pw " + Math.random().toString(36).slice(2, 10) + " 9";
  const su = await call("/api/signup", { name: nm, password: pwA });
  expect(su.ok && su.recovery, "a fresh account for the double-submit check", su);
  const [x, y] = await Promise.all([
    call("/api/recover", { name: nm, code: su.recovery, password: pwB }),
    call("/api/recover", { name: nm, code: su.recovery, password: pwC }),
  ]);
  expect([x, y].filter((a) => a.ok).length === 1, "two recovery submissions at once: exactly one succeeds", [x.ok, y.ok]);
  const win = x.ok ? x : y, winPw = x.ok ? pwB : pwC, losePw = x.ok ? pwC : pwB;
  expect(!(await call("/api/me", { token: su.token })).ok, "the old session is signed out after the race");
  expect((await call("/api/me", { token: win.token })).ok, "the winning session works");
  expect((await call("/api/signin", { name: nm, password: winPw })).ok, "the winner's password works");
  expect(!(await call("/api/signin", { name: nm, password: losePw })).ok, "the loser's password was never set");
}

// what leaves the server, and what is stored
const leaked = answers.filter((a) => /pw_|rc_|salt|hash|correct horse|battery staple/i.test(a));
expect(!leaked.length, "no answer holds a password, hash or salt", leaked.slice(0, 2));
const dump = JSON.stringify(W.db.prepare("SELECT * FROM users").all()) + JSON.stringify(W.db.prepare("SELECT * FROM sessions").all());
expect(!dump.includes(PW) && !dump.includes(PW2) && !dump.includes(code2.replace(/-/g, "")) && !dump.includes(tok1), "the database holds only hashes (no password, code or token)");
const sizes = W.db.prepare("SELECT length(pw_hash) a, length(pw_salt) b FROM users").all()[0];
expect(sizes.a === 64 && sizes.b === 32, "a 256-bit hash and a 128-bit salt per password", sizes);
r = await W.raw("/api/signin", {}, {});
expect(r.status === 200 && r.json && r.json.ok === false, "a sign-in with nothing in it is a plain refusal", r.text);
r = await W.raw("/api/signup", { name: "Rider_2", password: PW });
expect((r.headers.get("cache-control") || "").includes("no-store"), "account answers are never cached");

console.log(fails ? `${fails} failure(s)` : "account checks passed");
process.exit(fails ? 1 : 0);
